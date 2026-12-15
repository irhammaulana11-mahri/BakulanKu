-- Nonaktifkan toko: manual oleh admin (sebab pelanggaran/kekeliruan) atau otomatis kalau 90 hari tidak ada transaksi
-- selesai (keputusan PO, 16 Des 2026). Nonaktif hanya menyembunyikan toko dari publik (pencarian, peta, halaman toko,
-- pesanan online baru): pemilik tetap bisa login dan memakai dashboard. Kolom `dinonaktifkan_oleh` membedakan dua
-- sebab, supaya pemilik tahu apakah ia boleh mengaktifkan sendiri (hanya kalau sebabnya "sistem").
ALTER TABLE toko ADD COLUMN dinonaktifkan_oleh text;
--> statement-breakpoint
ALTER TABLE toko ADD COLUMN alasan_nonaktif text;
--> statement-breakpoint
ALTER TABLE toko ADD COLUMN dinonaktifkan_pada timestamptz;
--> statement-breakpoint
ALTER TABLE toko ADD CONSTRAINT toko_nonaktif_oleh CHECK (dinonaktifkan_oleh IS NULL OR dinonaktifkan_oleh IN ('admin_platform', 'sistem'));
--> statement-breakpoint
GRANT UPDATE (status, dinonaktifkan_oleh, alasan_nonaktif, dinonaktifkan_pada) ON toko TO bakulanku_app;
--> statement-breakpoint
-- Hanya admin boleh memanggil ini. Mengaktifkan lagi (p_status = 'aktif') mengosongkan ketiga kolom di atas; admin bisa
-- mengaktifkan toko apa pun, terlepas siapa yang menonaktifkannya sebelumnya. Audit ditulis oleh pemanggil (handler API),
-- bukan di sini, supaya satu tempat saja yang menuliskannya.
CREATE FUNCTION admin_ubah_status_toko(p_toko uuid, p_status status_toko, p_alasan text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NOT app_is_admin() THEN RAISE EXCEPTION 'only a platform admin can change a store''s status'; END IF;
  UPDATE toko SET status = p_status,
    dinonaktifkan_oleh = CASE WHEN p_status = 'nonaktif' THEN 'admin_platform' ELSE NULL END,
    alasan_nonaktif = CASE WHEN p_status = 'nonaktif' THEN p_alasan ELSE NULL END,
    dinonaktifkan_pada = CASE WHEN p_status = 'nonaktif' THEN now() ELSE NULL END
  WHERE id = p_toko;
  IF NOT FOUND THEN RAISE EXCEPTION 'store not found'; END IF;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION admin_ubah_status_toko(uuid, status_toko, text) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION admin_ubah_status_toko(uuid, status_toko, text) TO bakulanku_app;
--> statement-breakpoint
-- Dipanggil oleh worker tanpa sesi pengguna (seperti batalkan_pesanan_kedaluwarsa): toko yang masih "aktif" tapi tidak
-- punya pesanan selesai dalam p_batas (atau belum pernah sama sekali sejak dibuat) dinonaktifkan, ditulis ke audit di
-- sini juga (tidak ada handler API yang membungkusnya), dan dikembalikan agar pemiliknya dikabari lewat WhatsApp.
CREATE FUNCTION nonaktifkan_toko_pasif(p_batas interval DEFAULT interval '90 days', p_sekarang timestamptz DEFAULT now())
RETURNS TABLE (toko_id uuid, nama_toko text, no_wa_pemilik text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE ids uuid[]; nama_arr text[]; alasan_arr text[];
BEGIN
  -- One UPDATE ... RETURNING, captured once into arrays via its own WITH clause, so the audit insert and the
  -- notification query below never re-run (or skip) the write: a data-modifying CTE always executes exactly once,
  -- and this one is referenced by the aggregate right after it.
  WITH diubah AS (
    UPDATE toko t SET status = 'nonaktif', dinonaktifkan_oleh = 'sistem',
      alasan_nonaktif = 'Tidak ada transaksi selesai dalam ' || extract(day FROM p_batas)::int || ' hari terakhir',
      dinonaktifkan_pada = p_sekarang
     WHERE t.status = 'aktif'
       AND COALESCE((SELECT max(p.selesai_pada) FROM pesanan p WHERE p.toko_id = t.id AND p.status = 'selesai'), t.dibuat_pada)
           < p_sekarang - p_batas
     RETURNING t.id, t.nama, t.alasan_nonaktif
  )
  SELECT array_agg(id), array_agg(nama), array_agg(alasan_nonaktif) INTO ids, nama_arr, alasan_arr FROM diubah;

  INSERT INTO audit_log (pelaku_user_id, peran_pelaku, aksi, kategori, toko_id, objek_tipe, objek_id, alasan)
  SELECT NULL, 'sistem', 'toko.dinonaktifkan_otomatis', 'akun', y.id, 'toko', y.id, y.alasan
  FROM unnest(ids, alasan_arr) AS y(id, alasan);

  RETURN QUERY
  SELECT z.id, z.nama, u.no_wa FROM unnest(ids, nama_arr) AS z(id, nama)
    JOIN anggota_toko a ON a.toko_id = z.id AND a.peran = 'pemilik'
    JOIN pengguna u ON u.id = a.user_id;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION nonaktifkan_toko_pasif(interval, timestamptz) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION nonaktifkan_toko_pasif(interval, timestamptz) TO bakulanku_app;
--> statement-breakpoint
-- Pemilik mengaktifkan sendiri tokonya, hanya kalau tadinya dinonaktifkan otomatis oleh sistem (bukan oleh admin).
-- Tidak SECURITY DEFINER: berjalan sebagai pemilik sendiri, row-level security (`ubah` pada toko) sudah mengizinkan
-- UPDATE lewat app_owner_scope; GRANT di atas memberi hak kolomnya.
CREATE FUNCTION aktifkan_toko_sendiri(p_toko uuid) RETURNS void
LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
DECLARE baris toko%ROWTYPE;
BEGIN
  IF NOT app_is_owner(p_toko) THEN RAISE EXCEPTION 'only the store''s owner can reactivate it'; END IF;
  SELECT * INTO baris FROM toko WHERE id = p_toko FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'store not found'; END IF;
  IF baris.status <> 'nonaktif' OR baris.dinonaktifkan_oleh IS DISTINCT FROM 'sistem' THEN
    RAISE EXCEPTION 'store was not deactivated automatically, only an admin can reactivate it';
  END IF;
  UPDATE toko SET status = 'aktif', dinonaktifkan_oleh = NULL, alasan_nonaktif = NULL, dinonaktifkan_pada = NULL WHERE id = p_toko;
  INSERT INTO audit_log (pelaku_user_id, peran_pelaku, aksi, kategori, toko_id, objek_tipe, objek_id)
    VALUES (app_user_id(), 'pemilik', 'toko.diaktifkan_sendiri', 'akun', p_toko, 'toko', p_toko);
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION aktifkan_toko_sendiri(uuid) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION aktifkan_toko_sendiri(uuid) TO bakulanku_app;
