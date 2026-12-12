-- Protecting a store from made-up orders (PO decision, 12 Des 2026, docs/ORDER-SAFETY-PLAN.md).
ALTER TABLE pesanan ADD COLUMN nomor_dikonfirmasi_pada timestamptz;
--> statement-breakpoint
ALTER TABLE pesanan ADD COLUMN tidak_diambil boolean NOT NULL DEFAULT false;
--> statement-breakpoint
-- Orders that exist now were not under this rule.
UPDATE pesanan SET nomor_dikonfirmasi_pada = dibuat_pada;
--> statement-breakpoint
ALTER TABLE pesanan ADD CONSTRAINT pesanan_tidak_diambil CHECK (NOT tidak_diambil OR status = 'dibatalkan');
--> statement-breakpoint
CREATE INDEX pesanan_nomor_toko ON pesanan (toko_id, no_wa_pembeli);
--> statement-breakpoint
-- A new order is confirmed from the start only when the number is already known to be the buyer's: it finished an order at this
-- store before, or the buyer is signed in with that very number. Otherwise the buyer confirms from the link sent to the number.
-- Whatever the insert says, this decides.
CREATE FUNCTION pesanan_nomor_awal() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NEW.sumber = 'kasir'
     OR EXISTS (SELECT 1 FROM pesanan p WHERE p.toko_id = NEW.toko_id AND p.no_wa_pembeli = NEW.no_wa_pembeli
                  AND p.sumber <> 'kasir' AND p.status = 'selesai')
     OR (NEW.pembeli_user_id IS NOT NULL AND EXISTS (SELECT 1 FROM pengguna u WHERE u.id = NEW.pembeli_user_id AND u.no_wa = NEW.no_wa_pembeli))
  THEN NEW.nomor_dikonfirmasi_pada := now(); ELSE NEW.nomor_dikonfirmasi_pada := NULL; END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER pesanan_nomor_awal BEFORE INSERT ON pesanan FOR EACH ROW EXECUTE FUNCTION pesanan_nomor_awal();
--> statement-breakpoint
-- Only `konfirmasi_nomor_pesanan` may fill it in later, and nothing may take it back.
CREATE FUNCTION pesanan_nomor_jaga() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF NEW.nomor_dikonfirmasi_pada IS DISTINCT FROM OLD.nomor_dikonfirmasi_pada
     AND (OLD.nomor_dikonfirmasi_pada IS NOT NULL OR current_setting('app.konfirmasi_nomor', true) IS DISTINCT FROM '1') THEN
    RAISE EXCEPTION 'the confirmation of the number cannot be changed' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER pesanan_nomor_jaga BEFORE UPDATE ON pesanan FOR EACH ROW EXECUTE FUNCTION pesanan_nomor_jaga();
--> statement-breakpoint
GRANT UPDATE (tidak_diambil) ON pesanan TO bakulanku_app;
--> statement-breakpoint
CREATE FUNCTION konfirmasi_nomor_pesanan(p_pesanan uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM 1 FROM pesanan
    WHERE id = p_pesanan AND (token_lacak_hash = app_setting('token_lacak_hash') OR pembeli_user_id = app_user_id()) FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'order not found'; END IF;
  PERFORM set_config('app.konfirmasi_nomor', '1', true);
  UPDATE pesanan SET nomor_dikonfirmasi_pada = now() WHERE id = p_pesanan AND nomor_dikonfirmasi_pada IS NULL AND status = 'baru';
  PERFORM set_config('app.konfirmasi_nomor', '', true);
  PERFORM terima_otomatis_pesanan(p_pesanan);
END $$;
--> statement-breakpoint
-- The same as before, except that an order whose number is not confirmed is never accepted by itself.
CREATE OR REPLACE FUNCTION terima_otomatis_pesanan(p_pesanan uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_pesanan pesanan%ROWTYPE;
BEGIN
  SELECT * INTO v_pesanan FROM pesanan
    WHERE id = p_pesanan AND (token_lacak_hash = app_setting('token_lacak_hash') OR pembeli_user_id = app_user_id())
    FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'order not found'; END IF;
  IF v_pesanan.status <> 'baru' OR v_pesanan.sumber = 'kasir' OR v_pesanan.nomor_dikonfirmasi_pada IS NULL THEN RETURN false; END IF;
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
--> statement-breakpoint
REVOKE ALL ON FUNCTION konfirmasi_nomor_pesanan(uuid) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION konfirmasi_nomor_pesanan(uuid) TO bakulanku_app;
--> statement-breakpoint
-- Numbers a store does not take orders from.
CREATE TABLE nomor_diblokir (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  toko_id uuid NOT NULL REFERENCES toko(id),
  no_wa text NOT NULL,
  alasan text,
  dibuat_oleh uuid NOT NULL REFERENCES pengguna(id),
  dibuat_pada timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT nomor_diblokir_unik UNIQUE (toko_id, no_wa)
);
--> statement-breakpoint
GRANT SELECT, INSERT, DELETE ON nomor_diblokir TO bakulanku_app;
--> statement-breakpoint
ALTER TABLE nomor_diblokir ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY baca ON nomor_diblokir FOR SELECT USING (app_staff_scope(toko_id));
--> statement-breakpoint
CREATE POLICY buat ON nomor_diblokir FOR INSERT WITH CHECK (app_staff_scope(toko_id) AND dibuat_oleh = app_user_id());
--> statement-breakpoint
CREATE POLICY hapus ON nomor_diblokir FOR DELETE USING (app_staff_scope(toko_id));
--> statement-breakpoint
-- What stops a new order from this number at this store: 'diblokir', 'terlalu_banyak_terbuka', 'wajib_bayar_di_muka', or nothing.
-- It runs as the owner because the buyer may not read other orders or the block list.
CREATE FUNCTION batas_pesanan_nomor(p_toko uuid, p_hp text, p_maks_terbuka int, p_maks_tidak_diambil int, p_hari int, p_sekarang timestamptz)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT CASE
    WHEN EXISTS (SELECT 1 FROM nomor_diblokir b WHERE b.toko_id = p_toko AND b.no_wa = p_hp) THEN 'diblokir'
    WHEN (SELECT count(*) FROM pesanan p WHERE p.toko_id = p_toko AND p.no_wa_pembeli = p_hp AND p.sumber <> 'kasir'
            AND p.status NOT IN ('selesai', 'dibatalkan')) >= p_maks_terbuka THEN 'terlalu_banyak_terbuka'
    WHEN (SELECT count(*) FROM pesanan p WHERE p.toko_id = p_toko AND p.no_wa_pembeli = p_hp AND p.tidak_diambil
            AND p.diperbarui_pada >= p_sekarang - make_interval(days => p_hari)) >= p_maks_tidak_diambil THEN 'wajib_bayar_di_muka'
  END
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION batas_pesanan_nomor(uuid, text, int, int, int, timestamptz) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION batas_pesanan_nomor(uuid, text, int, int, int, timestamptz) TO bakulanku_app;
--> statement-breakpoint
-- Orders nobody confirmed or paid for are cancelled by the system, and the rows come back so the buyers are told.
CREATE FUNCTION batalkan_pesanan_kedaluwarsa(p_sekarang timestamptz, p_belum_konfirmasi interval, p_belum_bayar interval)
RETURNS TABLE (toko_id uuid, no_wa text, kode text, nama_toko text, sebab text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  RETURN QUERY
  WITH due AS (
    SELECT p.id, CASE WHEN p.status = 'baru' THEN 'belum_konfirmasi' ELSE 'belum_bayar' END AS sebab
      FROM pesanan p
     WHERE p.sumber <> 'kasir' AND (
       (p.status = 'baru' AND p.nomor_dikonfirmasi_pada IS NULL AND p.dibuat_pada < p_sekarang - p_belum_konfirmasi)
       OR (p.status = 'menunggu_bayar' AND p.metode_bayar = 'qris' AND p.diperbarui_pada < p_sekarang - p_belum_bayar
           AND NOT EXISTS (SELECT 1 FROM pembayaran y WHERE y.pesanan_id = p.id AND y.status = 'lunas')
           AND NOT EXISTS (SELECT 1 FROM bukti_bayar_pesanan b WHERE b.pesanan_id = p.id AND b.status = 'menunggu')))
     FOR UPDATE SKIP LOCKED
  ), done AS (
    UPDATE pesanan p SET status = 'dibatalkan', dibatalkan_oleh = 'sistem', diperbarui_pada = p_sekarang,
           alasan_batal = CASE WHEN d.sebab = 'belum_konfirmasi' THEN 'Pesanan tidak dikonfirmasi pembeli' ELSE 'Pembayaran tidak diterima tepat waktu' END
      FROM due d WHERE p.id = d.id
    RETURNING p.id, p.toko_id AS tk, p.no_wa_pembeli, p.kode_pesanan, d.sebab AS sb
  )
  SELECT x.tk, x.no_wa_pembeli, x.kode_pesanan, t.nama, x.sb FROM done x JOIN toko t ON t.id = x.tk;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION batalkan_pesanan_kedaluwarsa(timestamptz, interval, interval) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION batalkan_pesanan_kedaluwarsa(timestamptz, interval, interval) TO bakulanku_app;
