ALTER TABLE "toko" ADD COLUMN "induk_id" uuid;--> statement-breakpoint
ALTER TABLE "toko" ADD CONSTRAINT "toko_induk_id_toko_id_fk" FOREIGN KEY ("induk_id") REFERENCES "public"."toko"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "anggota_karyawan_satu" ON "anggota_toko" USING btree ("user_id") WHERE peran = 'karyawan';--> statement-breakpoint
CREATE INDEX "toko_induk_idx" ON "toko" USING btree ("induk_id");--> statement-breakpoint
ALTER TABLE "toko" ADD CONSTRAINT "toko_induk_bukan_diri" CHECK ("toko"."induk_id" IS NULL OR "toko"."induk_id" <> "toko"."id");--> statement-breakpoint
-- Feature 6 (more than one stall, approved by the PO on 10 Dec 2026). A further stall points at its main stall (`induk_id`) and
-- shares its subscription. Only one level, at most two further stalls, and the main stall of a stall never changes. SECURITY
-- DEFINER because the checks must see every stall of the owner, not only what the caller's row-level policy shows.
CREATE FUNCTION toko_induk_sah() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_induk toko%ROWTYPE;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.induk_id IS DISTINCT FROM OLD.induk_id THEN
      RAISE EXCEPTION 'the main stall of a stall cannot be changed';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.induk_id IS NULL THEN RETURN NEW; END IF;
  -- Locking the main stall makes two stalls created at the same moment count each other.
  SELECT * INTO v_induk FROM toko WHERE id = NEW.induk_id FOR UPDATE;
  IF NOT FOUND OR v_induk.induk_id IS NOT NULL THEN
    RAISE EXCEPTION 'a stall can only belong to a main stall';
  END IF;
  IF (SELECT count(*) FROM toko WHERE induk_id = NEW.induk_id) >= 2 THEN
    RAISE EXCEPTION 'a main stall can have at most 2 further stalls';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER toko_induk_sah BEFORE INSERT OR UPDATE ON toko FOR EACH ROW EXECUTE FUNCTION toko_induk_sah();
--> statement-breakpoint
-- The plan of a stall: the subscription row of its main stall (or its own). Employees of a further stall have no membership in
-- the main stall and so cannot read that row; this hands out the three plan fields, and only to a member of the stall or an admin.
CREATE FUNCTION paket_toko(p_toko uuid)
  RETURNS TABLE (paket text, uji_coba_sampai timestamptz, periode_berakhir timestamptz, induk_id uuid)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT coalesce(l.paket::text, 'pemula'), l.uji_coba_sampai, l.periode_berakhir, t.induk_id
    FROM toko t LEFT JOIN langganan l ON l.toko_id = coalesce(t.induk_id, t.id)
   WHERE t.id = p_toko
     AND (app_is_admin() OR EXISTS (SELECT 1 FROM anggota_toko a WHERE a.toko_id = p_toko AND a.user_id = app_user_id() AND a.peran IN ('pemilik', 'karyawan')))
$$;
--> statement-breakpoint
-- A further stall is created here so that the main stall, the owner and the count are checked together, and the audit row is
-- written with it. The plan rule (Juragan, in force) is checked by the API with canUse(); this checks who and how many.
CREATE FUNCTION buat_lapak_tambahan(p_induk uuid, p_slug text, p_nama text, p_pasar uuid, p_los text, p_jenis text, p_no_wa text)
  RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_toko uuid;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM toko WHERE id = p_induk AND status = 'aktif') THEN
    RAISE EXCEPTION 'the main stall must be active';
  END IF;
  IF app_user_id() IS NULL OR NOT EXISTS (
    SELECT 1 FROM anggota_toko a WHERE a.toko_id = p_induk AND a.user_id = app_user_id() AND a.peran = 'pemilik'
  ) THEN
    RAISE EXCEPTION 'only the owner of the main stall can add a stall';
  END IF;
  -- The time zone of the day's books follows the main stall.
  INSERT INTO toko (slug, nama, pasar_id, los, jenis_dagangan, no_wa, induk_id, zona_waktu)
    SELECT p_slug, p_nama, p_pasar, p_los, p_jenis::jenis_dagangan, p_no_wa, p_induk, zona_waktu FROM toko WHERE id = p_induk
    RETURNING id INTO v_toko;
  INSERT INTO anggota_toko (user_id, toko_id, peran) VALUES (app_user_id(), v_toko, 'pemilik');
  PERFORM buat_kategori_bawaan(v_toko);
  INSERT INTO audit_log (pelaku_user_id, peran_pelaku, aksi, kategori, toko_id, objek_tipe, objek_id, hasil)
    VALUES (app_user_id(), 'pemilik', 'lapak.tambah', 'akun', p_induk, 'toko', v_toko::text, 'berhasil');
  RETURN v_toko;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION toko_induk_sah() FROM PUBLIC;
REVOKE ALL ON FUNCTION paket_toko(uuid), buat_lapak_tambahan(uuid, text, text, uuid, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION paket_toko(uuid), buat_lapak_tambahan(uuid, text, text, uuid, text, text, text) TO bakulanku_app;
--> statement-breakpoint
-- The order quota follows the plan of the main stall, and a further stall whose main stall is no longer on Juragan takes no orders.
CREATE OR REPLACE FUNCTION toko_bisa_terima_pesanan(
  p_toko uuid, p_sekarang timestamptz, p_batas_pemula int, p_batas_pedagang int, p_batas_juragan int
) RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_zona text;
  v_paket text;
  v_uji_coba timestamptz;
  v_berakhir timestamptz;
  v_induk uuid;
  v_batas int;
  v_awal timestamptz;
  v_akhir timestamptz;
BEGIN
  SELECT t.zona_waktu, coalesce(l.paket::text, 'pemula'), l.uji_coba_sampai, l.periode_berakhir, t.induk_id
    INTO v_zona, v_paket, v_uji_coba, v_berakhir, v_induk
    FROM toko t LEFT JOIN langganan l ON l.toko_id = coalesce(t.induk_id, t.id)
   WHERE t.id = p_toko AND t.status = 'aktif'
     AND (t.induk_id IS NULL OR EXISTS (SELECT 1 FROM toko m WHERE m.id = t.induk_id AND m.status = 'aktif'));
  IF NOT FOUND THEN RETURN false; END IF;

  IF v_paket <> 'pemula' AND v_berakhir IS NOT NULL AND p_sekarang >= v_berakhir + interval '240 hours' THEN
    v_paket := 'pemula';
  END IF;
  IF v_paket = 'pemula' AND v_uji_coba IS NOT NULL AND v_uji_coba > p_sekarang THEN
    v_paket := 'pedagang';
  END IF;
  -- A sleeping stall: the owner's plan no longer covers more than one stall.
  IF v_induk IS NOT NULL AND v_paket <> 'juragan' THEN RETURN false; END IF;

  v_batas := CASE v_paket WHEN 'pemula' THEN p_batas_pemula WHEN 'pedagang' THEN p_batas_pedagang
                          ELSE p_batas_juragan END;
  IF v_batas IS NULL THEN RETURN true; END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('pesanan:' || p_toko::text, 0));
  v_awal := date_trunc('month', p_sekarang AT TIME ZONE v_zona) AT TIME ZONE v_zona;
  v_akhir := (date_trunc('month', p_sekarang AT TIME ZONE v_zona) + interval '1 month') AT TIME ZONE v_zona;
  RETURN (SELECT count(*) FROM pesanan
           WHERE toko_id = p_toko AND sumber <> 'kasir' AND status <> 'dibatalkan'
             AND dibuat_pada >= v_awal AND dibuat_pada < v_akhir) < v_batas;
END $$;
