-- Keputusan PO, 24 Des 2026: pemilik Juragan yang menambah lapak boleh mengetik lokasi yang belum terdaftar (nama dan kota), tanpa menunggu
-- admin. Fungsi ini memakai lokasi yang sudah ada dengan nama dan kota yang sama (huruf besar kecil dan spasi berlebih diabaikan), atau
-- membuatnya dan mencatatnya di audit_log. Hanya pemilik lapak utama yang aktif. Satu pemilik paling banyak membuat 5 lokasi baru;
-- lewat batas itu fungsi mengembalikan NULL dan lokasi yang sudah terdaftar tetap bisa dipakai.
CREATE FUNCTION cari_atau_buat_lokasi_pemilik(p_induk uuid, p_nama text, p_kota text)
  RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_nama text;
  v_kota text;
  v_pasar uuid;
BEGIN
  IF app_user_id() IS NULL OR NOT EXISTS (
    SELECT 1 FROM anggota_toko a JOIN toko t ON t.id = a.toko_id
     WHERE a.toko_id = p_induk AND a.user_id = app_user_id() AND a.peran = 'pemilik' AND t.induk_id IS NULL AND t.status = 'aktif'
  ) THEN
    RAISE EXCEPTION 'only the owner of an active main stall can add a location';
  END IF;
  v_nama := regexp_replace(btrim(coalesce(p_nama, '')), '\s+', ' ', 'g');
  v_kota := regexp_replace(btrim(coalesce(p_kota, '')), '\s+', ' ', 'g');
  IF char_length(v_nama) NOT BETWEEN 2 AND 80 OR char_length(v_kota) NOT BETWEEN 2 AND 80 THEN
    RAISE EXCEPTION 'the name and the city of a location are 2 to 80 characters';
  END IF;
  -- One at a time for the same name and city, so two requests make one location.
  PERFORM pg_advisory_xact_lock(hashtextextended('pasar:' || lower(v_nama) || '|' || lower(v_kota), 0));
  SELECT id INTO v_pasar FROM pasar
    WHERE lower(regexp_replace(btrim(nama), '\s+', ' ', 'g')) = lower(v_nama)
      AND lower(regexp_replace(btrim(kota), '\s+', ' ', 'g')) = lower(v_kota)
    ORDER BY dibuat_pada, id LIMIT 1;
  IF v_pasar IS NOT NULL THEN RETURN v_pasar; END IF;
  IF (SELECT count(*) FROM audit_log WHERE pelaku_user_id = app_user_id() AND aksi = 'pasar.dibuat') >= 5 THEN
    RETURN NULL;
  END IF;
  INSERT INTO pasar (nama, kota) VALUES (v_nama, v_kota) RETURNING id INTO v_pasar;
  INSERT INTO audit_log (pelaku_user_id, peran_pelaku, aksi, kategori, toko_id, objek_tipe, objek_id, hasil)
    VALUES (app_user_id(), 'pemilik', 'pasar.dibuat', 'pengaturan', p_induk, 'pasar', v_pasar::text, 'berhasil');
  RETURN v_pasar;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION cari_atau_buat_lokasi_pemilik(uuid, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION cari_atau_buat_lokasi_pemilik(uuid, text, text) TO bakulanku_app;
