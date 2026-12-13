-- Evidence that a merchant is real (PO decision, 13 Des 2026): the stall (los or block), a point on the map, one photo of the stall
-- (a private file, shown only to the admin, removed when the application is turned down) and a hash that lets the admin see several
-- applications from one device. The address itself is never kept. All optional in the database so old rows stay valid; the API
-- requires the stall and the photo of a new application.
ALTER TABLE pendaftaran_pedagang ADD COLUMN los text;
--> statement-breakpoint
ALTER TABLE pendaftaran_pedagang ADD COLUMN lintang numeric(9,6);
--> statement-breakpoint
ALTER TABLE pendaftaran_pedagang ADD COLUMN bujur numeric(9,6);
--> statement-breakpoint
ALTER TABLE pendaftaran_pedagang ADD COLUMN foto_lapak_tipe text;
--> statement-breakpoint
ALTER TABLE pendaftaran_pedagang ADD COLUMN jejak_perangkat text;
--> statement-breakpoint
ALTER TABLE pendaftaran_pedagang ADD CONSTRAINT pendaftaran_titik CHECK (
  (lintang IS NULL AND bujur IS NULL) OR (lintang BETWEEN -90 AND 90 AND bujur BETWEEN -180 AND 180));
--> statement-breakpoint
ALTER TABLE pendaftaran_pedagang ADD CONSTRAINT pendaftaran_los CHECK (los IS NULL OR char_length(btrim(los)) BETWEEN 1 AND 40);
--> statement-breakpoint
ALTER TABLE pendaftaran_pedagang ADD CONSTRAINT pendaftaran_foto_tipe CHECK (foto_lapak_tipe IS NULL OR foto_lapak_tipe IN ('image/jpeg', 'image/png', 'image/webp'));
--> statement-breakpoint
CREATE INDEX pendaftaran_jejak ON pendaftaran_pedagang (jejak_perangkat, dibuat_pada) WHERE jejak_perangkat IS NOT NULL;
--> statement-breakpoint
-- The applicant attaches the photo while the number is not yet proven; turning an application down clears it.
GRANT UPDATE (foto_lapak_tipe) ON pendaftaran_pedagang TO bakulanku_app;
--> statement-breakpoint
ALTER TABLE toko ADD COLUMN lintang numeric(9,6);
--> statement-breakpoint
ALTER TABLE toko ADD COLUMN bujur numeric(9,6);
--> statement-breakpoint
ALTER TABLE toko ADD CONSTRAINT toko_titik CHECK (
  (lintang IS NULL AND bujur IS NULL) OR (lintang BETWEEN -90 AND 90 AND bujur BETWEEN -180 AND 180));
--> statement-breakpoint
-- Approving carries the stall and the point over to the store. Same as 0026 otherwise.
CREATE OR REPLACE FUNCTION setujui_pendaftaran(p_id uuid, p_slug text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  daftar pendaftaran_pedagang%ROWTYPE;
  v_user uuid;
  v_toko uuid;
  v_pasar uuid;
  v_nama text;
  v_kota text;
BEGIN
  IF NOT app_is_admin() THEN RAISE EXCEPTION 'only a platform admin can approve'; END IF;
  SELECT * INTO daftar FROM pendaftaran_pedagang WHERE id = p_id FOR UPDATE;
  IF daftar.status IS DISTINCT FROM 'menunggu_verifikasi' THEN
    RAISE EXCEPTION 'registration is not awaiting verification';
  END IF;

  v_pasar := daftar.pasar_id;
  IF v_pasar IS NULL THEN
    v_nama := regexp_replace(btrim(daftar.nama_pasar_usulan), '\s+', ' ', 'g');
    v_kota := regexp_replace(btrim(daftar.kota_pasar_usulan), '\s+', ' ', 'g');
    -- One approval at a time for the same name and city, so two sign-ups for a new market make one market.
    PERFORM pg_advisory_xact_lock(hashtextextended('pasar:' || lower(v_nama) || '|' || lower(v_kota), 0));
    SELECT id INTO v_pasar FROM pasar
      WHERE lower(regexp_replace(btrim(nama), '\s+', ' ', 'g')) = lower(v_nama)
        AND lower(regexp_replace(btrim(kota), '\s+', ' ', 'g')) = lower(v_kota)
      ORDER BY dibuat_pada, id LIMIT 1;
    IF v_pasar IS NULL THEN
      INSERT INTO pasar (nama, kota) VALUES (v_nama, v_kota) RETURNING id INTO v_pasar;
      INSERT INTO audit_log (pelaku_user_id, peran_pelaku, aksi, kategori, objek_tipe, objek_id, detail)
        VALUES (app_user_id(), 'admin_platform', 'pasar.dibuat', 'pengaturan', 'pasar', v_pasar::text,
          jsonb_build_object('pendaftaran_id', p_id));
    END IF;
  END IF;

  v_user := auth_cari_atau_buat_pengguna(daftar.no_wa, daftar.nama);
  INSERT INTO toko (slug, nama, pasar_id, jenis_dagangan, no_wa, los, lintang, bujur)
    VALUES (p_slug, daftar.nama_toko, v_pasar, daftar.jenis_dagangan, daftar.no_wa, daftar.los, daftar.lintang, daftar.bujur) RETURNING id INTO v_toko;
  INSERT INTO anggota_toko (user_id, toko_id, peran) VALUES (v_user, v_toko, 'pemilik');
  PERFORM buat_kategori_bawaan(v_toko);
  INSERT INTO langganan (toko_id, uji_coba_sampai) VALUES (v_toko, now() + interval '30 days');
  UPDATE pendaftaran_pedagang
    SET status = 'disetujui', toko_id = v_toko, diproses_oleh = app_user_id(), diproses_pada = now()
    WHERE id = p_id;
  INSERT INTO audit_log (pelaku_user_id, peran_pelaku, aksi, kategori, toko_id, objek_tipe, objek_id)
    VALUES (app_user_id(), 'admin_platform', 'pendaftaran.disetujui', 'akun', v_toko, 'pendaftaran_pedagang', p_id::text);
  RETURN v_toko;
END $$;
