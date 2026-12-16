ALTER TABLE toko
  ADD COLUMN bisa_kirim boolean NOT NULL DEFAULT false,
  ADD COLUMN radius_kirim_km numeric(5, 2),
  ADD COLUMN biaya_kirim bigint NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE pesanan
  ADD COLUMN metode_kirim text NOT NULL DEFAULT 'ambil_sendiri' CHECK (metode_kirim IN ('ambil_sendiri', 'kirim')),
  ADD COLUMN alamat_kirim text,
  ADD COLUMN lintang_kirim numeric(9, 6),
  ADD COLUMN bujur_kirim numeric(9, 6),
  ADD COLUMN jarak_kirim_km numeric(6, 2),
  ADD COLUMN biaya_kirim bigint NOT NULL DEFAULT 0;
--> statement-breakpoint
GRANT UPDATE (bisa_kirim, radius_kirim_km, biaya_kirim) ON toko TO bakulanku_app;
--> statement-breakpoint
CREATE FUNCTION riwayat_selesai_pembeli(p_toko uuid, p_no_wa text) RETURNS int
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT count(*)::int FROM pesanan
   WHERE toko_id = p_toko AND no_wa_pembeli = p_no_wa AND status = 'selesai' AND sumber <> 'kasir'
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION riwayat_selesai_pembeli(uuid, text) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION riwayat_selesai_pembeli(uuid, text) TO bakulanku_app;
--> statement-breakpoint
-- The same as in 0034, except that the total keeps the order's delivery fee (frozen on the order when it was placed).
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
    total_final = (SELECT sum(subtotal_final) FROM item_pesanan WHERE pesanan_id = p_pesanan) + v_pesanan.biaya_kirim,
    diperbarui_pada = now()
  WHERE id = p_pesanan;
  RETURN true;
END $$;
--> statement-breakpoint
-- The same as in 0004, except that the total keeps the order's delivery fee (frozen on the order when it was placed).
CREATE OR REPLACE FUNCTION jawab_pengganti(p_item uuid, p_setuju boolean) RETURNS status_pesanan
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_pesanan pesanan%ROWTYPE;
  v_item item_pesanan%ROWTYPE;
  v_status status_pesanan;
BEGIN
  IF p_setuju IS NULL THEN RAISE EXCEPTION 'an answer is required'; END IF;
  SELECT p.* INTO v_pesanan FROM pesanan p JOIN item_pesanan i ON i.pesanan_id = p.id
    WHERE i.id = p_item AND i.menggantikan_item_id IS NOT NULL
      AND (p.token_lacak_hash = app_setting('token_lacak_hash') OR p.pembeli_user_id = app_user_id())
    FOR UPDATE OF p;
  IF NOT FOUND THEN RAISE EXCEPTION 'substitute not found'; END IF;
  IF v_pesanan.status <> 'konfirmasi_harga' THEN RAISE EXCEPTION 'order is not waiting for an answer'; END IF;
  SELECT * INTO v_item FROM item_pesanan WHERE id = p_item FOR UPDATE;
  IF v_item.persetujuan <> 'menunggu' THEN RAISE EXCEPTION 'substitute is already answered'; END IF;

  IF p_setuju THEN
    UPDATE item_pesanan SET persetujuan = 'disetujui' WHERE id = p_item;
  ELSE
    UPDATE item_pesanan SET persetujuan = 'ditolak', status = 'habis', jumlah_final = 0, subtotal_final = 0
      WHERE id = p_item;
    UPDATE item_pesanan SET status = 'habis', jumlah_final = 0, subtotal_final = 0
      WHERE id = v_item.menggantikan_item_id;
  END IF;

  IF EXISTS (SELECT 1 FROM item_pesanan WHERE pesanan_id = v_pesanan.id AND subtotal_final IS NULL) THEN
    RAISE EXCEPTION 'order is not fully priced';
  END IF;

  v_status := CASE
    WHEN EXISTS (SELECT 1 FROM item_pesanan WHERE pesanan_id = v_pesanan.id AND persetujuan = 'menunggu')
      THEN 'konfirmasi_harga'
    WHEN NOT EXISTS (SELECT 1 FROM item_pesanan WHERE pesanan_id = v_pesanan.id AND status = 'tersedia' AND jumlah_final > 0)
      THEN 'dibatalkan'
    WHEN v_pesanan.metode_bayar = 'qris' THEN 'menunggu_bayar'
    ELSE 'bayar_saat_ambil'
  END::status_pesanan;

  UPDATE pesanan SET
    status = v_status,
    total_final = (SELECT sum(subtotal_final) FROM item_pesanan WHERE pesanan_id = v_pesanan.id) + v_pesanan.biaya_kirim,
    dibatalkan_oleh = CASE WHEN v_status = 'dibatalkan' THEN 'sistem'::pelaku_pesanan END,
    alasan_batal = CASE WHEN v_status = 'dibatalkan' THEN 'Semua barang habis atau pengganti ditolak' END,
    diperbarui_pada = now()
  WHERE id = v_pesanan.id;
  RETURN v_status;
END $$;
