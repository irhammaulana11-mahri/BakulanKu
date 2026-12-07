-- Rule 15 (tobacco is sold face to face only, never per stick) and auto-accept.
-- No table changes: triggers, policies and functions only.

-- Same list as TOBACCO_UNITS in packages/shared. An allowlist, because "btg" or "ketengan" would slip past a blocklist.
CREATE FUNCTION satuan_tembakau_sah(p_satuan text) RETURNS boolean LANGUAGE sql IMMUTABLE AS
$$ SELECT p_satuan IN ('bungkus', 'slop', 'dus') $$;

------------------------------------------------------------ existing data
UPDATE produk p SET tembakau = true FROM kategori k WHERE k.id = p.kategori_id AND k.tembakau AND NOT p.tembakau;

-- A "pak" of cigarettes is a "bungkus". Other units (a "buah" may be one stick) need a person:
-- the product is switched off and reported.
UPDATE produk p SET satuan = 'bungkus'
WHERE p.tembakau AND p.satuan = 'pak'
  AND NOT EXISTS (SELECT 1 FROM produk_satuan u WHERE u.produk_id = p.id AND u.nama = 'bungkus');

UPDATE produk_satuan u SET aktif = false FROM produk p
WHERE p.id = u.produk_id AND p.tembakau AND u.aktif AND NOT u.dasar AND NOT satuan_tembakau_sah(u.nama);
--> statement-breakpoint
DO $$
DECLARE baris record;
BEGIN
  FOR baris IN
    UPDATE produk p SET aktif = false FROM toko t
    WHERE t.id = p.toko_id AND p.tembakau AND p.aktif AND NOT satuan_tembakau_sah(p.satuan)
    RETURNING p.id, p.toko_id, p.nama, p.satuan, t.slug
  LOOP
    RAISE WARNING 'Produk tembakau dinonaktifkan karena satuan "%": "%" di toko %', baris.satuan, baris.nama, baris.slug;
    INSERT INTO audit_log (peran_pelaku, aksi, kategori, toko_id, objek_tipe, objek_id, alasan)
    VALUES ('sistem', 'produk.dinonaktifkan_tembakau', 'pengaturan', baris.toko_id, 'produk', baris.id::text,
            'Migrasi CR-01: satuan tidak diizinkan untuk produk tembakau');
  END LOOP;
END $$;
--> statement-breakpoint
------------------------------------------------------------ products and units
-- SECURITY DEFINER throughout: these checks must see rows the caller is not allowed to see.
CREATE FUNCTION jaga_tembakau_produk() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE periksa_satuan boolean := true;
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.tembakau AND NOT NEW.tembakau THEN
    RAISE EXCEPTION 'the tobacco flag cannot be removed';
  END IF;
  IF EXISTS (SELECT 1 FROM kategori WHERE id = NEW.kategori_id AND tembakau) THEN
    NEW.tembakau := true;
  END IF;
  IF TG_OP = 'UPDATE' THEN
    periksa_satuan := NOT OLD.tembakau OR NEW.satuan IS DISTINCT FROM OLD.satuan OR (NEW.aktif AND NOT OLD.aktif);
  END IF;
  IF NEW.tembakau AND periksa_satuan AND (
       NOT satuan_tembakau_sah(NEW.satuan)
       OR EXISTS (SELECT 1 FROM produk_satuan WHERE produk_id = NEW.id AND aktif AND NOT dasar AND NOT satuan_tembakau_sah(nama))
     ) THEN
    RAISE EXCEPTION 'not a tobacco unit: only bungkus, slop or dus are allowed';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER produk_tembakau BEFORE INSERT OR UPDATE ON produk FOR EACH ROW EXECUTE FUNCTION jaga_tembakau_produk();

CREATE FUNCTION jaga_tembakau_satuan() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_tembakau boolean;
BEGIN
  -- Locked, so the product cannot become tobacco while this unit is being added.
  SELECT tembakau INTO v_tembakau FROM produk WHERE id = NEW.produk_id FOR SHARE;
  IF v_tembakau AND NOT satuan_tembakau_sah(NEW.nama) THEN
    RAISE EXCEPTION 'not a tobacco unit: only bungkus, slop or dus are allowed';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER satuan_tembakau BEFORE INSERT OR UPDATE OF nama, aktif ON produk_satuan
  FOR EACH ROW WHEN (NEW.aktif) EXECUTE FUNCTION jaga_tembakau_satuan();
--> statement-breakpoint
------------------------------------------------------------ orders
CREATE FUNCTION jaga_tembakau_item() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM produk WHERE id = NEW.produk_id AND tembakau) THEN
    IF (SELECT sumber FROM pesanan WHERE id = NEW.pesanan_id) IS DISTINCT FROM 'kasir' THEN
      RAISE EXCEPTION 'tobacco is sold face to face only';
    END IF;
    IF NOT satuan_tembakau_sah(NEW.satuan) THEN
      RAISE EXCEPTION 'not a tobacco unit: only bungkus, slop or dus are allowed';
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER item_tembakau BEFORE INSERT ON item_pesanan FOR EACH ROW EXECUTE FUNCTION jaga_tembakau_item();

-- A product may be recognised as tobacco after an online order already holds it.
CREATE FUNCTION jaga_tembakau_pesanan() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM item_pesanan i JOIN produk p ON p.id = i.produk_id
             WHERE i.pesanan_id = NEW.id AND i.status = 'tersedia' AND p.tembakau) THEN
    RAISE EXCEPTION 'tobacco is sold face to face only';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER pesanan_tembakau BEFORE UPDATE OF status ON pesanan FOR EACH ROW
  WHEN (NEW.status IS DISTINCT FROM OLD.status AND NEW.sumber <> 'kasir'
        AND NEW.status NOT IN ('baru', 'konfirmasi_harga', 'dibatalkan'))
  EXECUTE FUNCTION jaga_tembakau_pesanan();
--> statement-breakpoint
------------------------------------------------------------ visibility
-- produk_satuan and harga_harian look the product up under this policy, so they follow it.
DROP POLICY baca ON produk;
CREATE POLICY baca ON produk FOR SELECT USING (
  app_is_staff(toko_id)
  OR (aktif AND NOT tembakau AND EXISTS (SELECT 1 FROM toko t WHERE t.id = produk.toko_id AND t.status = 'aktif')));

-- A buyer's line must name a product they can see; a free-text line would skip every check.
DROP POLICY buat_pembeli ON item_pesanan;
CREATE POLICY buat_pembeli ON item_pesanan FOR INSERT WITH CHECK (
  jumlah_final IS NULL AND subtotal_final IS NULL AND status = 'tersedia'
  AND menggantikan_item_id IS NULL AND persetujuan IS NULL
  AND EXISTS (SELECT 1 FROM produk pr WHERE pr.id = item_pesanan.produk_id)
  AND EXISTS (SELECT 1 FROM pesanan p WHERE p.id = item_pesanan.pesanan_id AND p.status = 'baru'
              AND p.token_lacak_hash = app_setting('token_lacak_hash')));
--> statement-breakpoint
------------------------------------------------------------ auto-accept
-- Runs in the buyer's request, which may neither read stock nor update orders. It applies the same
-- rule as canAcceptDirectly in packages/shared and returns false, changing nothing, when it fails.
CREATE FUNCTION terima_otomatis_pesanan(p_pesanan uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_pesanan pesanan%ROWTYPE;
BEGIN
  SELECT * INTO v_pesanan FROM pesanan
    WHERE id = p_pesanan AND (token_lacak_hash = app_setting('token_lacak_hash') OR pembeli_user_id = app_user_id())
    FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'order not found'; END IF;
  IF v_pesanan.status <> 'baru' OR v_pesanan.sumber = 'kasir' THEN RETURN false; END IF;
  PERFORM 1 FROM toko
    WHERE id = v_pesanan.toko_id AND status = 'aktif' AND terima_otomatis AND terima_pesanan_online;
  IF NOT FOUND THEN RETURN false; END IF;

  IF NOT EXISTS (SELECT 1 FROM item_pesanan WHERE pesanan_id = p_pesanan)
     OR EXISTS (
       SELECT 1 FROM item_pesanan i LEFT JOIN produk p ON p.id = i.produk_id
       WHERE i.pesanan_id = p_pesanan AND (
         p.id IS NULL OR p.jenis <> 'kemasan' OR NOT p.aktif OR NOT p.stok_tersedia OR p.tembakau
         OR i.status <> 'tersedia' OR i.persetujuan IS NOT NULL OR i.jumlah_diminta <> trunc(i.jumlah_diminta)))
  THEN RETURN false; END IF;

  -- Everyone who accepts an order locks these rows in this order, so two cannot both pass.
  PERFORM 1 FROM produk_stok
    WHERE produk_id IN (SELECT produk_id FROM item_pesanan WHERE pesanan_id = p_pesanan)
    ORDER BY produk_id FOR UPDATE;
  IF EXISTS (
    SELECT 1 FROM (SELECT produk_id, sum(jumlah_diminta * isi_dasar) AS butuh
                   FROM item_pesanan WHERE pesanan_id = p_pesanan GROUP BY produk_id) k
    LEFT JOIN produk_stok b ON b.produk_id = k.produk_id
    WHERE b.produk_id IS NULL OR b.stok - stok_dicadangkan(k.produk_id) < k.butuh
  ) THEN RETURN false; END IF;

  UPDATE item_pesanan SET jumlah_final = jumlah_diminta, subtotal_final = subtotal_perkiraan WHERE pesanan_id = p_pesanan;
  UPDATE pesanan SET
    status = CASE WHEN metode_bayar = 'qris' THEN 'menunggu_bayar' ELSE 'bayar_saat_ambil' END::status_pesanan,
    total_final = (SELECT sum(subtotal_final) FROM item_pesanan WHERE pesanan_id = p_pesanan),
    diperbarui_pada = now()
  WHERE id = p_pesanan;
  RETURN true;
END $$;

REVOKE ALL ON FUNCTION terima_otomatis_pesanan(uuid), jaga_tembakau_produk(), jaga_tembakau_satuan(),
  jaga_tembakau_item(), jaga_tembakau_pesanan() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION terima_otomatis_pesanan(uuid) TO bakulanku_app;
