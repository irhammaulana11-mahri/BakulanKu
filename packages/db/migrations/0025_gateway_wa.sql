CREATE TABLE "gateway_wa" (
	"penyedia" text PRIMARY KEY NOT NULL,
	"aktif" boolean DEFAULT false NOT NULL,
	"alamat" text,
	"session_id" text,
	"batas_waktu_ms" integer DEFAULT 15000 NOT NULL,
	"kunci_tersegel" "bytea",
	"versi_kunci" integer,
	"status" text DEFAULT 'belum_diuji' NOT NULL,
	"diuji_pada" timestamp with time zone,
	"diubah_pada" timestamp with time zone DEFAULT now() NOT NULL,
	"diubah_oleh" uuid,
	CONSTRAINT "gateway_wa_penyedia" CHECK ("gateway_wa"."penyedia" IN ('wazap', 'cloud_api', 'outbox')),
	CONSTRAINT "gateway_wa_alamat" CHECK ("gateway_wa"."alamat" ~ '^https?://[^[:space:]]{1,190}$'),
	CONSTRAINT "gateway_wa_sesi" CHECK ("gateway_wa"."session_id" ~ '^[A-Za-z0-9_-]{1,64}$'),
	CONSTRAINT "gateway_wa_batas_waktu" CHECK ("gateway_wa"."batas_waktu_ms" BETWEEN 1000 AND 60000),
	CONSTRAINT "gateway_wa_status" CHECK ("gateway_wa"."status" IN ('belum_diuji', 'terhubung', 'gagal')),
	CONSTRAINT "gateway_wa_kunci_lengkap" CHECK (("gateway_wa"."kunci_tersegel" IS NULL) = ("gateway_wa"."versi_kunci" IS NULL) AND ("gateway_wa"."versi_kunci" IS NULL OR "gateway_wa"."versi_kunci" > 0)),
	CONSTRAINT "gateway_wa_aktif_lengkap" CHECK (NOT "gateway_wa"."aktif" OR "gateway_wa"."penyedia" = 'outbox'
    OR ("gateway_wa"."penyedia" = 'wazap' AND "gateway_wa"."alamat" IS NOT NULL AND "gateway_wa"."session_id" IS NOT NULL AND "gateway_wa"."kunci_tersegel" IS NOT NULL))
);
--> statement-breakpoint
ALTER TABLE "gateway_wa" ADD CONSTRAINT "gateway_wa_diubah_oleh_pengguna_id_fk" FOREIGN KEY ("diubah_oleh") REFERENCES "public"."pengguna"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "gateway_wa_satu_aktif" ON "gateway_wa" USING btree ("aktif") WHERE aktif;
--> statement-breakpoint
-- Platform WhatsApp gateways (admin only). Row-level security, then column grants so the API role can never read the sealed key
-- back and can never set the status itself.
ALTER TABLE gateway_wa ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY baca ON gateway_wa FOR SELECT USING (app_is_admin());
--> statement-breakpoint
CREATE POLICY buat ON gateway_wa FOR INSERT WITH CHECK (app_is_admin());
--> statement-breakpoint
CREATE POLICY ubah ON gateway_wa FOR UPDATE USING (app_is_admin()) WITH CHECK (app_is_admin());
--> statement-breakpoint
REVOKE ALL ON gateway_wa FROM PUBLIC, bakulanku_app;
--> statement-breakpoint
-- versi_kunci says a key is set (the check gateway_wa_kunci_lengkap ties it to kunci_tersegel); the key itself is not readable.
GRANT SELECT (penyedia, aktif, alamat, session_id, batas_waktu_ms, versi_kunci, status, diuji_pada, diubah_pada, diubah_oleh) ON gateway_wa TO bakulanku_app;
--> statement-breakpoint
-- status and diuji_pada are listed only because an INSERT statement names every column; the trigger below overwrites them.
GRANT INSERT (penyedia, aktif, alamat, session_id, batas_waktu_ms, kunci_tersegel, versi_kunci, status, diuji_pada, diubah_pada, diubah_oleh) ON gateway_wa TO bakulanku_app;
--> statement-breakpoint
GRANT UPDATE (aktif, alamat, session_id, batas_waktu_ms, kunci_tersegel, versi_kunci, diubah_pada, diubah_oleh) ON gateway_wa TO bakulanku_app;
--> statement-breakpoint
-- A new or changed gateway starts untested and off, whoever writes it (outbox has nothing to test). A gateway can be switched on
-- only while its status is `terhubung`, so a wrong address or key can never cut off the sign-in codes. Only gateway_wa_tandai moves the status.
CREATE FUNCTION gateway_wa_mulai_ulang() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.penyedia = 'outbox' THEN
    NEW.status := 'terhubung';
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' OR NEW.alamat IS DISTINCT FROM OLD.alamat OR NEW.session_id IS DISTINCT FROM OLD.session_id
     OR NEW.kunci_tersegel IS DISTINCT FROM OLD.kunci_tersegel OR NEW.versi_kunci IS DISTINCT FROM OLD.versi_kunci
     OR NEW.batas_waktu_ms IS DISTINCT FROM OLD.batas_waktu_ms THEN
    NEW.status := 'belum_diuji';
    NEW.diuji_pada := NULL;
    NEW.aktif := false;
    -- The stamp a test result must match moves with every change of the settings, whoever writes them.
    NEW.diubah_pada := clock_timestamp();
  ELSIF NEW.aktif AND NOT OLD.aktif AND NEW.status <> 'terhubung' THEN
    RAISE EXCEPTION 'gateway belum lolos uji' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER gateway_wa_mulai_ulang BEFORE INSERT OR UPDATE ON gateway_wa
  FOR EACH ROW EXECUTE FUNCTION gateway_wa_mulai_ulang();
--> statement-breakpoint
-- Every change of the settings is audited. The sealed key never enters the log: only whether it changed.
CREATE FUNCTION catat_gateway_wa() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  INSERT INTO audit_log (pelaku_user_id, peran_pelaku, aksi, kategori, objek_tipe, objek_id, detail)
  VALUES (app_user_id(), CASE WHEN app_user_id() IS NULL THEN 'sistem' ELSE 'admin_platform' END, 'platform.gateway_wa_diubah', 'pengaturan', 'gateway_wa', NEW.penyedia,
          jsonb_build_object(
            'pertama_kali', TG_OP = 'INSERT',
            'aktif_sebelum', CASE WHEN TG_OP = 'INSERT' THEN false ELSE OLD.aktif END, 'aktif_sesudah', NEW.aktif,
            'alamat', NEW.alamat, 'session_id', NEW.session_id, 'batas_waktu_ms', NEW.batas_waktu_ms,
            'kunci_diganti', TG_OP = 'INSERT' OR NEW.kunci_tersegel IS DISTINCT FROM OLD.kunci_tersegel));
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER gateway_wa_dibuat AFTER INSERT ON gateway_wa FOR EACH ROW EXECUTE FUNCTION catat_gateway_wa();
--> statement-breakpoint
CREATE TRIGGER gateway_wa_diubah AFTER UPDATE ON gateway_wa FOR EACH ROW
  WHEN (OLD.aktif IS DISTINCT FROM NEW.aktif OR OLD.alamat IS DISTINCT FROM NEW.alamat
        OR OLD.session_id IS DISTINCT FROM NEW.session_id OR OLD.batas_waktu_ms IS DISTINCT FROM NEW.batas_waktu_ms
        OR OLD.kunci_tersegel IS DISTINCT FROM NEW.kunci_tersegel) EXECUTE FUNCTION catat_gateway_wa();
--> statement-breakpoint
-- For the worker only. The sealed key leaves the database only here, and only to the worker's login.
CREATE FUNCTION gateway_wa_untuk_kirim(p_penyedia text DEFAULT NULL)
  RETURNS TABLE (penyedia text, alamat text, session_id text, batas_waktu_ms integer, kunci_tersegel bytea, versi_kunci integer, status text, diubah_pada timestamptz)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT g.penyedia, g.alamat, g.session_id, g.batas_waktu_ms, g.kunci_tersegel, g.versi_kunci, g.status, g.diubah_pada FROM gateway_wa g
   WHERE CASE WHEN p_penyedia IS NULL THEN g.aktif ELSE g.penyedia = p_penyedia END
$$;
--> statement-breakpoint
-- Records the outcome of a test. It applies only if the settings are still the ones the worker read (same `diubah_pada`, to the
-- millisecond, which is all a driver carries). A gateway that fails while active is switched off, so the server's own setting takes over.
CREATE FUNCTION gateway_wa_tandai(p_penyedia text, p_status text, p_diubah_pada timestamptz) RETURNS boolean
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  changed integer;
BEGIN
  IF p_status IS DISTINCT FROM 'terhubung' AND p_status IS DISTINCT FROM 'gagal' THEN
    RAISE EXCEPTION 'status tidak dikenal' USING ERRCODE = '22023';
  END IF;
  UPDATE gateway_wa SET status = p_status, diuji_pada = now(), aktif = aktif AND p_status = 'terhubung'
   WHERE penyedia = p_penyedia AND penyedia <> 'outbox' AND date_trunc('milliseconds', diubah_pada) = date_trunc('milliseconds', p_diubah_pada);
  GET DIAGNOSTICS changed = ROW_COUNT;
  IF changed > 0 THEN
    INSERT INTO audit_log (peran_pelaku, aksi, kategori, objek_tipe, objek_id, detail)
    VALUES ('sistem', 'platform.gateway_wa_diuji', 'pengaturan', 'gateway_wa', p_penyedia, jsonb_build_object('status', p_status));
  END IF;
  RETURN changed > 0;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION gateway_wa_untuk_kirim(text), gateway_wa_tandai(text, text, timestamptz) FROM PUBLIC, bakulanku_app;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION gateway_wa_untuk_kirim(text), gateway_wa_tandai(text, text, timestamptz) TO bakulanku_worker_fn;
