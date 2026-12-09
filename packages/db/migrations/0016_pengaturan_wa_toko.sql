CREATE TABLE "pengaturan_wa_toko" (
	"toko_id" uuid PRIMARY KEY NOT NULL,
	"session_id" text NOT NULL,
	"kunci_tersegel" "bytea" NOT NULL,
	"versi_kunci" integer NOT NULL,
	"status" text DEFAULT 'belum_diuji' NOT NULL,
	"diuji_pada" timestamp with time zone,
	"diubah_pada" timestamp with time zone DEFAULT now() NOT NULL,
	"diubah_oleh" uuid,
	CONSTRAINT "pengaturan_wa_toko_sesi" CHECK ("pengaturan_wa_toko"."session_id" ~ '^[A-Za-z0-9_-]{1,64}$'),
	CONSTRAINT "pengaturan_wa_toko_versi" CHECK ("pengaturan_wa_toko"."versi_kunci" > 0),
	CONSTRAINT "pengaturan_wa_toko_status" CHECK ("pengaturan_wa_toko"."status" IN ('belum_diuji', 'terhubung', 'gagal'))
);
--> statement-breakpoint
ALTER TABLE "pengaturan_wa_toko" ADD CONSTRAINT "pengaturan_wa_toko_toko_id_toko_id_fk" FOREIGN KEY ("toko_id") REFERENCES "public"."toko"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pengaturan_wa_toko" ADD CONSTRAINT "pengaturan_wa_toko_diubah_oleh_pengguna_id_fk" FOREIGN KEY ("diubah_oleh") REFERENCES "public"."pengguna"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
-- W-07d 3c, migration C: the store's own WhatsApp session. Row-level security, then column grants so the API role can never
-- read the sealed key back and can never set the status itself.
ALTER TABLE pengaturan_wa_toko ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY baca ON pengaturan_wa_toko FOR SELECT USING (app_owner_scope(toko_id) OR app_support_access(toko_id));
--> statement-breakpoint
CREATE POLICY buat ON pengaturan_wa_toko FOR INSERT WITH CHECK (app_owner_scope(toko_id));
--> statement-breakpoint
CREATE POLICY ubah ON pengaturan_wa_toko FOR UPDATE USING (app_owner_scope(toko_id)) WITH CHECK (app_owner_scope(toko_id));
--> statement-breakpoint
CREATE POLICY lepas ON pengaturan_wa_toko FOR DELETE USING (app_owner_scope(toko_id));
--> statement-breakpoint
REVOKE ALL ON pengaturan_wa_toko FROM PUBLIC, bakulanku_app;
--> statement-breakpoint
GRANT SELECT (toko_id, session_id, status, diuji_pada, diubah_pada, diubah_oleh) ON pengaturan_wa_toko TO bakulanku_app;
--> statement-breakpoint
-- status and diuji_pada are listed only because an INSERT statement names every column; the trigger below overwrites them.
GRANT INSERT (toko_id, session_id, kunci_tersegel, versi_kunci, status, diuji_pada, diubah_pada, diubah_oleh) ON pengaturan_wa_toko TO bakulanku_app;
--> statement-breakpoint
GRANT UPDATE (session_id, kunci_tersegel, versi_kunci, diubah_pada, diubah_oleh) ON pengaturan_wa_toko TO bakulanku_app;
--> statement-breakpoint
GRANT DELETE ON pengaturan_wa_toko TO bakulanku_app;
--> statement-breakpoint
-- A new or changed session starts untested, whoever writes it. Only wa_toko_tandai (below) moves the status afterwards.
CREATE FUNCTION pengaturan_wa_toko_mulai_ulang() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' OR NEW.session_id IS DISTINCT FROM OLD.session_id OR NEW.kunci_tersegel IS DISTINCT FROM OLD.kunci_tersegel
     OR NEW.versi_kunci IS DISTINCT FROM OLD.versi_kunci THEN
    NEW.status := 'belum_diuji';
    NEW.diuji_pada := NULL;
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER pengaturan_wa_toko_mulai_ulang BEFORE INSERT OR UPDATE ON pengaturan_wa_toko
  FOR EACH ROW EXECUTE FUNCTION pengaturan_wa_toko_mulai_ulang();
--> statement-breakpoint
-- For the worker only: one store per call. The sealed key leaves the database only here, and only to the worker's login.
CREATE FUNCTION wa_toko_untuk_kirim(p_toko uuid)
  RETURNS TABLE (session_id text, kunci_tersegel bytea, versi_kunci integer, status text, diubah_pada timestamptz)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT w.session_id, w.kunci_tersegel, w.versi_kunci, w.status, w.diubah_pada FROM pengaturan_wa_toko w WHERE w.toko_id = p_toko
$$;
--> statement-breakpoint
-- Records the outcome of a test or a send. It only applies if the settings are still the ones the worker read (same
-- `diubah_pada`, to the millisecond, which is all a driver carries): an owner who changed the key meanwhile keeps `belum_diuji`. Answers whether it applied.
CREATE FUNCTION wa_toko_tandai(p_toko uuid, p_status text, p_diubah_pada timestamptz) RETURNS boolean
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  changed integer;
BEGIN
  IF p_status IS DISTINCT FROM 'terhubung' AND p_status IS DISTINCT FROM 'gagal' THEN
    RAISE EXCEPTION 'status tidak dikenal' USING ERRCODE = '22023';
  END IF;
  UPDATE pengaturan_wa_toko SET status = p_status, diuji_pada = now() WHERE toko_id = p_toko
     AND date_trunc('milliseconds', diubah_pada) = date_trunc('milliseconds', p_diubah_pada);
  GET DIAGNOSTICS changed = ROW_COUNT;
  RETURN changed > 0;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION wa_toko_untuk_kirim(uuid), wa_toko_tandai(uuid, text, timestamptz) FROM PUBLIC, bakulanku_app;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION wa_toko_untuk_kirim(uuid), wa_toko_tandai(uuid, text, timestamptz) TO bakulanku_worker_fn;
