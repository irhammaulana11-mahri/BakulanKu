ALTER TABLE "pendaftaran_pedagang" ALTER COLUMN "pasar_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "pendaftaran_pedagang" ADD COLUMN "nama_pasar_usulan" text;--> statement-breakpoint
ALTER TABLE "pendaftaran_pedagang" ADD COLUMN "kota_pasar_usulan" text;--> statement-breakpoint
ALTER TABLE "pendaftaran_pedagang" ADD CONSTRAINT "pendaftaran_pasar" CHECK (("pendaftaran_pedagang"."pasar_id" IS NOT NULL AND "pendaftaran_pedagang"."nama_pasar_usulan" IS NULL AND "pendaftaran_pedagang"."kota_pasar_usulan" IS NULL)
    OR ("pendaftaran_pedagang"."pasar_id" IS NULL AND "pendaftaran_pedagang"."nama_pasar_usulan" IS NOT NULL AND "pendaftaran_pedagang"."kota_pasar_usulan" IS NOT NULL
      AND char_length(btrim("pendaftaran_pedagang"."nama_pasar_usulan")) BETWEEN 2 AND 80
      AND char_length(btrim("pendaftaran_pedagang"."kota_pasar_usulan")) BETWEEN 2 AND 80));
--> statement-breakpoint
-- A sign-up may name a market the admin has not listed (nama_pasar_usulan, kota_pasar_usulan). Approving it uses the market that
-- already has that name and city (case, outer and repeated spaces ignored) or makes it, inside the same transaction as the store,
-- and audits the new market. Same as 0002 otherwise; grants are kept by CREATE OR REPLACE.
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
  INSERT INTO toko (slug, nama, pasar_id, jenis_dagangan, no_wa)
    VALUES (p_slug, daftar.nama_toko, v_pasar, daftar.jenis_dagangan, daftar.no_wa) RETURNING id INTO v_toko;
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
