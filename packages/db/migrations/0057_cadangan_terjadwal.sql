-- Backup schedule and retention chosen in the admin's menu, and a verification request per backup.
-- The application only stores the choices and the request; backup-scheduled.sh, backup.sh, rotate-backups.sh and verify-backup.sh
-- (root on the server) carry them out, and write what the menu shows about them (heartbeat, free disk, results).
CREATE TABLE "pengaturan_cadangan" (
	"id" smallint PRIMARY KEY DEFAULT 1 NOT NULL,
	"aktif" boolean DEFAULT true NOT NULL,
	"jam_jalan" text[] DEFAULT '{01:30,11:30,18:30}' NOT NULL,
	"simpan_semua_hari" integer DEFAULT 3 NOT NULL,
	"simpan_harian_hari" integer DEFAULT 17 NOT NULL,
	"simpan_mingguan_hari" integer DEFAULT 73 NOT NULL,
	"simpan_terbaru" integer DEFAULT 2 NOT NULL,
	"diubah_oleh" uuid,
	"diubah_pada" timestamp with time zone,
	"penjadwal_hidup_pada" timestamp with time zone,
	"ruang_disk_bebas_bytes" bigint,
	"ukuran_database_bytes" bigint,
	CONSTRAINT "pengaturan_cadangan_satu_baris" CHECK ("id" = 1),
	CONSTRAINT "pengaturan_cadangan_jam" CHECK (array_to_string("jam_jalan", ',') ~ '^(([01][0-9]|2[0-3]):[0-5][0-9])(,([01][0-9]|2[0-3]):[0-5][0-9]){0,5}$'),
	CONSTRAINT "pengaturan_cadangan_semua" CHECK ("simpan_semua_hari" BETWEEN 1 AND 30),
	CONSTRAINT "pengaturan_cadangan_harian" CHECK ("simpan_harian_hari" BETWEEN 3 AND 90 AND "simpan_harian_hari" > "simpan_semua_hari"),
	CONSTRAINT "pengaturan_cadangan_mingguan" CHECK ("simpan_mingguan_hari" BETWEEN 14 AND 365 AND "simpan_mingguan_hari" > "simpan_harian_hari"),
	CONSTRAINT "pengaturan_cadangan_terbaru" CHECK ("simpan_terbaru" BETWEEN 2 AND 20)
);
--> statement-breakpoint
ALTER TABLE "pengaturan_cadangan" ADD CONSTRAINT "pengaturan_cadangan_diubah_oleh_pengguna_id_fk" FOREIGN KEY ("diubah_oleh") REFERENCES "pengguna"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
INSERT INTO "pengaturan_cadangan" ("id") VALUES (1);
--> statement-breakpoint
ALTER TABLE "pengaturan_cadangan" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY baca_admin ON "pengaturan_cadangan" FOR SELECT USING (app_is_admin());
--> statement-breakpoint
CREATE POLICY ubah_admin ON "pengaturan_cadangan" FOR UPDATE USING (app_is_admin()) WITH CHECK (app_is_admin() AND "id" = 1);
--> statement-breakpoint
GRANT SELECT ON "pengaturan_cadangan" TO bakulanku_app;
--> statement-breakpoint
GRANT UPDATE ("aktif", "jam_jalan", "simpan_semua_hari", "simpan_harian_hari", "simpan_mingguan_hari", "simpan_terbaru", "diubah_oleh", "diubah_pada")
  ON "pengaturan_cadangan" TO bakulanku_app;
--> statement-breakpoint
ALTER TABLE "cadangan_database" ADD COLUMN "sha256" text;
--> statement-breakpoint
ALTER TABLE "cadangan_database" ADD COLUMN "berkas_dihapus_pada" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "cadangan_database" ADD COLUMN "verifikasi_status" text;
--> statement-breakpoint
ALTER TABLE "cadangan_database" ADD COLUMN "verifikasi_diminta_oleh" uuid;
--> statement-breakpoint
ALTER TABLE "cadangan_database" ADD COLUMN "verifikasi_pada" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "cadangan_database" ADD COLUMN "verifikasi_catatan" text;
--> statement-breakpoint
ALTER TABLE "cadangan_database" ADD CONSTRAINT "cadangan_database_verifikasi" CHECK ("verifikasi_status" IS NULL OR "verifikasi_status" IN ('diminta', 'berjalan', 'lolos', 'gagal'));
--> statement-breakpoint
ALTER TABLE "cadangan_database" ADD CONSTRAINT "cadangan_database_verifikasi_diminta_oleh_pengguna_id_fk" FOREIGN KEY ("verifikasi_diminta_oleh") REFERENCES "pengguna"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
-- One verification at a time, like the backup itself.
CREATE UNIQUE INDEX "cadangan_database_satu_verifikasi" ON "cadangan_database" ((true)) WHERE "verifikasi_status" IN ('diminta', 'berjalan');
--> statement-breakpoint
-- An admin may ask to verify a good backup whose file is still there and that is not being verified; the server writes the result.
CREATE POLICY verifikasi_admin ON "cadangan_database" FOR UPDATE
  USING (app_is_admin() AND "status" = 'berhasil' AND "berkas_dihapus_pada" IS NULL AND ("verifikasi_status" IS NULL OR "verifikasi_status" IN ('lolos', 'gagal')))
  WITH CHECK (app_is_admin() AND "verifikasi_status" = 'diminta' AND "verifikasi_diminta_oleh" = app_user_id());
--> statement-breakpoint
GRANT UPDATE ("verifikasi_status", "verifikasi_diminta_oleh") ON "cadangan_database" TO bakulanku_app;
