ALTER TABLE "gateway_wa" DROP CONSTRAINT "gateway_wa_penyedia";--> statement-breakpoint
ALTER TABLE "gateway_wa" DROP CONSTRAINT "gateway_wa_aktif_lengkap";--> statement-breakpoint
ALTER TABLE "pengaturan_wa_toko" ALTER COLUMN "session_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "pengaturan_wa_toko" ADD COLUMN "penyedia" text DEFAULT 'wazap' NOT NULL;--> statement-breakpoint
ALTER TABLE "pengaturan_wa_toko" ADD COLUMN "konfigurasi" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "pengaturan_wa_toko" ADD CONSTRAINT "pengaturan_wa_toko_penyedia" CHECK ("pengaturan_wa_toko"."penyedia" IN ('wazap', 'starsender'));--> statement-breakpoint
ALTER TABLE "pengaturan_wa_toko" ADD CONSTRAINT "pengaturan_wa_toko_sesi_wazap" CHECK ("pengaturan_wa_toko"."penyedia" <> 'wazap' OR "pengaturan_wa_toko"."session_id" IS NOT NULL);--> statement-breakpoint
ALTER TABLE "pengaturan_wa_toko" ADD CONSTRAINT "pengaturan_wa_toko_konfigurasi" CHECK (jsonb_typeof("pengaturan_wa_toko"."konfigurasi") = 'object' AND "pengaturan_wa_toko"."konfigurasi" - ARRAY['baseUrl', 'timeoutMs'] = '{}'::jsonb
    AND ("pengaturan_wa_toko"."konfigurasi"->>'baseUrl' IS NULL OR (jsonb_typeof("pengaturan_wa_toko"."konfigurasi"->'baseUrl') = 'string' AND "pengaturan_wa_toko"."konfigurasi"->>'baseUrl' ~ '^https://[a-z0-9.-]{1,150}(/[^[:space:]]{0,150})?$'))
    AND ("pengaturan_wa_toko"."konfigurasi"->>'timeoutMs' IS NULL OR (jsonb_typeof("pengaturan_wa_toko"."konfigurasi"->'timeoutMs') = 'number' AND ("pengaturan_wa_toko"."konfigurasi"->>'timeoutMs') ~ '^[0-9]{4,5}$')));--> statement-breakpoint
ALTER TABLE "gateway_wa" ADD CONSTRAINT "gateway_wa_penyedia" CHECK ("gateway_wa"."penyedia" IN ('wazap', 'starsender', 'cloud_api', 'outbox'));--> statement-breakpoint
ALTER TABLE "gateway_wa" ADD CONSTRAINT "gateway_wa_aktif_lengkap" CHECK (NOT "gateway_wa"."aktif" OR "gateway_wa"."penyedia" = 'outbox'
    OR ("gateway_wa"."penyedia" = 'wazap' AND "gateway_wa"."alamat" IS NOT NULL AND "gateway_wa"."session_id" IS NOT NULL AND "gateway_wa"."kunci_tersegel" IS NOT NULL)
    OR ("gateway_wa"."penyedia" = 'starsender' AND "gateway_wa"."alamat" IS NOT NULL AND "gateway_wa"."kunci_tersegel" IS NOT NULL));
--> statement-breakpoint
-- A store's session can run on any gateway of the shared list (see packages/shared wa-gateway-config), not only Wazap. The new columns
-- follow the same rules as the old ones: the API role reads and writes them, never the sealed key, and never the status.
GRANT SELECT (penyedia, konfigurasi) ON pengaturan_wa_toko TO bakulanku_app;
--> statement-breakpoint
GRANT INSERT (penyedia, konfigurasi) ON pengaturan_wa_toko TO bakulanku_app;
--> statement-breakpoint
GRANT UPDATE (penyedia, konfigurasi) ON pengaturan_wa_toko TO bakulanku_app;
--> statement-breakpoint
-- Changing the gateway or its settings starts the session untested again, like changing the session id or the key.
CREATE OR REPLACE FUNCTION pengaturan_wa_toko_mulai_ulang() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' OR NEW.session_id IS DISTINCT FROM OLD.session_id OR NEW.kunci_tersegel IS DISTINCT FROM OLD.kunci_tersegel
     OR NEW.versi_kunci IS DISTINCT FROM OLD.versi_kunci OR NEW.penyedia IS DISTINCT FROM OLD.penyedia
     OR NEW.konfigurasi IS DISTINCT FROM OLD.konfigurasi THEN
    NEW.status := 'belum_diuji';
    NEW.diuji_pada := NULL;
    -- The stamp a test result must match moves with every change, whoever writes it.
    NEW.diubah_pada := clock_timestamp();
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
-- The worker needs the gateway and its settings to build the right sender. The row type changes, so the function is replaced.
DROP FUNCTION wa_toko_untuk_kirim(uuid);
--> statement-breakpoint
CREATE FUNCTION wa_toko_untuk_kirim(p_toko uuid)
  RETURNS TABLE (penyedia text, konfigurasi jsonb, session_id text, kunci_tersegel bytea, versi_kunci integer, status text, diubah_pada timestamptz)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT w.penyedia, w.konfigurasi, w.session_id, w.kunci_tersegel, w.versi_kunci, w.status, w.diubah_pada FROM pengaturan_wa_toko w WHERE w.toko_id = p_toko
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION wa_toko_untuk_kirim(uuid) FROM PUBLIC, bakulanku_app;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION wa_toko_untuk_kirim(uuid) TO bakulanku_worker_fn;
