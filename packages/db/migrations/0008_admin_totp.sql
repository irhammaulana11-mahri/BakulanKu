CREATE TABLE "admin_totp" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"kunci_terenkripsi" text NOT NULL,
	"langkah_terakhir" bigint,
	"dibuat_pada" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "sesi" ADD COLUMN "totp_pada" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "admin_totp" ADD CONSTRAINT "admin_totp_user_id_pengguna_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."pengguna"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
-- T28: an admin may read their own key and move its used-code marker, nothing else. Keys are added and replaced
-- only with the owner's connection (the server command).
GRANT SELECT ON admin_totp TO bakulanku_app;
GRANT UPDATE (langkah_terakhir) ON admin_totp TO bakulanku_app;
GRANT UPDATE (totp_pada) ON sesi TO bakulanku_app;
ALTER TABLE admin_totp ENABLE ROW LEVEL SECURITY;
CREATE POLICY baca ON admin_totp FOR SELECT USING (user_id = app_user_id());
CREATE POLICY ubah ON admin_totp FOR UPDATE USING (user_id = app_user_id()) WITH CHECK (user_id = app_user_id());
