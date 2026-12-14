-- History of database backups, for the admin's "Pencadangan" menu.
-- The server scripts (backup.sh, run as the database owner) write the rows; the app only reads them, and adds a request
-- (kind 'manual', status 'diminta') that backup-request.sh carries out. Only a platform admin can see the rows (RLS).
CREATE TABLE "cadangan_database" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"jenis" text NOT NULL,
	"status" text NOT NULL,
	"diminta_pada" timestamp with time zone DEFAULT now() NOT NULL,
	"diminta_oleh" uuid,
	"mulai_pada" timestamp with time zone,
	"selesai_pada" timestamp with time zone,
	"ukuran_bytes" bigint,
	"nama_berkas" text,
	"galat" text,
	CONSTRAINT "cadangan_database_jenis" CHECK ("cadangan_database"."jenis" IN ('harian', 'manual', 'sebelum_migrasi')),
	CONSTRAINT "cadangan_database_status" CHECK ("cadangan_database"."status" IN ('diminta', 'berjalan', 'berhasil', 'gagal')),
	CONSTRAINT "cadangan_database_ukuran" CHECK ("cadangan_database"."ukuran_bytes" IS NULL OR "cadangan_database"."ukuran_bytes" >= 0)
);
--> statement-breakpoint
ALTER TABLE "cadangan_database" ADD CONSTRAINT "cadangan_database_diminta_oleh_pengguna_id_fk" FOREIGN KEY ("diminta_oleh") REFERENCES "pengguna"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
-- One request at a time: while one is waiting or running, no other can be added.
CREATE UNIQUE INDEX "cadangan_database_satu_terbuka" ON "cadangan_database" ((true)) WHERE "status" IN ('diminta', 'berjalan');
--> statement-breakpoint
CREATE INDEX "cadangan_database_waktu" ON "cadangan_database" ("diminta_pada" DESC);
--> statement-breakpoint
ALTER TABLE "cadangan_database" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY baca_admin ON "cadangan_database" FOR SELECT USING (app_is_admin());
--> statement-breakpoint
CREATE POLICY minta_admin ON "cadangan_database" FOR INSERT WITH CHECK (
  app_is_admin() AND "jenis" = 'manual' AND "status" = 'diminta' AND "diminta_oleh" = app_user_id()
  AND "mulai_pada" IS NULL AND "selesai_pada" IS NULL AND "ukuran_bytes" IS NULL AND "nama_berkas" IS NULL AND "galat" IS NULL);
--> statement-breakpoint
GRANT SELECT, INSERT ON "cadangan_database" TO bakulanku_app;
