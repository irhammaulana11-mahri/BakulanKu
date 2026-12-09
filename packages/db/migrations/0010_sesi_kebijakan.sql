CREATE TYPE "public"."kebijakan_sesi" AS ENUM('admin', 'karyawan', 'pemilik', 'pembeli');--> statement-breakpoint
ALTER TABLE "sesi" ADD COLUMN "kebijakan" "kebijakan_sesi";--> statement-breakpoint
ALTER TABLE "sesi" ADD COLUMN "terakhir_aktif_pada" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "sesi" ADD COLUMN "reauth_pada" timestamp with time zone;
-- W-17b-1: the app role may move the activity time and the re-authentication time of a session, and nothing new besides.
-- `kebijakan` is set when the session is made (INSERT) and can never be rewritten, so a session cannot loosen its own policy.
-- A session made before this migration has no policy (NULL): it lives until its own expiry, as before.
GRANT UPDATE (terakhir_aktif_pada, reauth_pada) ON sesi TO bakulanku_app;
