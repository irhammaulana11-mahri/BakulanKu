-- Keputusan PO, 24 Des 2026 (docs/superpowers/specs/2026-12-24-absensi-gaji-design.md), Tahap 1: pekerja sebuah lapak dan absensinya.
-- Pekerja boleh tanpa akun login; yang punya akun mencatat absennya sendiri. Tidak ada DELETE: pekerja dinonaktifkan, hari dikoreksi.
CREATE TABLE "pekerja" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"toko_id" uuid NOT NULL,
	"nama" text NOT NULL,
	"tugas" text DEFAULT 'helper' NOT NULL,
	"hari_kerja" smallint[] NOT NULL,
	"user_id" uuid,
	"aktif" boolean DEFAULT true NOT NULL,
	"dibuat_pada" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pekerja_id_toko" UNIQUE("id","toko_id"),
	CONSTRAINT "pekerja_nama" CHECK (char_length(btrim("nama")) BETWEEN 2 AND 80),
	CONSTRAINT "pekerja_tugas" CHECK (char_length(btrim("tugas")) BETWEEN 1 AND 40),
	CONSTRAINT "pekerja_hari" CHECK (cardinality("hari_kerja") BETWEEN 1 AND 7 AND "hari_kerja" <@ ARRAY[1,2,3,4,5,6,7]::smallint[])
);
--> statement-breakpoint
ALTER TABLE "pekerja" ADD CONSTRAINT "pekerja_toko_id_toko_id_fk" FOREIGN KEY ("toko_id") REFERENCES "public"."toko"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pekerja" ADD CONSTRAINT "pekerja_user_id_pengguna_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."pengguna"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "pekerja_user_unik" ON "pekerja" USING btree ("toko_id", "user_id") WHERE "user_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "pekerja_toko_idx" ON "pekerja" USING btree ("toko_id");--> statement-breakpoint
CREATE TABLE "absensi" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"toko_id" uuid NOT NULL,
	"pekerja_id" uuid NOT NULL,
	"tanggal" date NOT NULL,
	"status" text NOT NULL,
	"jam_masuk" timestamp with time zone,
	"jam_pulang" timestamp with time zone,
	"catatan" text,
	"dicatat_oleh" uuid NOT NULL,
	"sumber" text NOT NULL,
	"dibuat_pada" timestamp with time zone DEFAULT now() NOT NULL,
	"diubah_pada" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "absensi_satu_hari" UNIQUE("pekerja_id","tanggal"),
	CONSTRAINT "absensi_status" CHECK ("status" IN ('hadir', 'izin', 'sakit', 'alpa', 'libur')),
	CONSTRAINT "absensi_sumber" CHECK ("sumber" IN ('pemilik', 'mandiri')),
	CONSTRAINT "absensi_jam" CHECK ("jam_masuk" IS NULL OR "jam_pulang" IS NULL OR "jam_pulang" >= "jam_masuk")
);
--> statement-breakpoint
ALTER TABLE "absensi" ADD CONSTRAINT "absensi_toko_id_toko_id_fk" FOREIGN KEY ("toko_id") REFERENCES "public"."toko"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "absensi" ADD CONSTRAINT "absensi_dicatat_oleh_pengguna_id_fk" FOREIGN KEY ("dicatat_oleh") REFERENCES "public"."pengguna"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "absensi" ADD CONSTRAINT "absensi_pekerja_fk" FOREIGN KEY ("pekerja_id","toko_id") REFERENCES "public"."pekerja"("id","toko_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "absensi_tanggal_idx" ON "absensi" USING btree ("toko_id","tanggal");--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON pekerja, absensi TO bakulanku_app;--> statement-breakpoint
ALTER TABLE pekerja ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE absensi ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
-- Workers: the owner sees and writes all of the stall; an employee only sees the record linked to their own account.
CREATE POLICY baca ON pekerja FOR SELECT
  USING (app_owner_scope(toko_id) OR (app_staff_scope(toko_id) AND user_id = app_user_id()));--> statement-breakpoint
CREATE POLICY buat ON pekerja FOR INSERT WITH CHECK (app_owner_scope(toko_id));--> statement-breakpoint
CREATE POLICY ubah ON pekerja FOR UPDATE USING (app_owner_scope(toko_id)) WITH CHECK (app_owner_scope(toko_id));--> statement-breakpoint
-- Attendance: the owner reads and writes the stall; an employee reads their own days (the policy of `pekerja` narrows the subquery to them),
-- writes only their own arrival (source 'mandiri', recorded by themselves) and fills in their own departure (guarded by the trigger below).
CREATE POLICY baca ON absensi FOR SELECT
  USING (app_owner_scope(toko_id) OR (app_staff_scope(toko_id) AND pekerja_id IN (SELECT id FROM pekerja)));--> statement-breakpoint
CREATE POLICY buat ON absensi FOR INSERT
  WITH CHECK (app_owner_scope(toko_id)
    OR (app_staff_scope(toko_id) AND sumber = 'mandiri' AND dicatat_oleh = app_user_id() AND pekerja_id IN (SELECT id FROM pekerja)));--> statement-breakpoint
CREATE POLICY ubah ON absensi FOR UPDATE
  USING (app_owner_scope(toko_id) OR (app_staff_scope(toko_id) AND pekerja_id IN (SELECT id FROM pekerja)))
  WITH CHECK (app_owner_scope(toko_id) OR (app_staff_scope(toko_id) AND pekerja_id IN (SELECT id FROM pekerja)));--> statement-breakpoint
-- Someone who is not the owner may change nothing but an empty departure of their own present day, and the change stamps the time.
CREATE FUNCTION absensi_jaga() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF NOT app_is_owner(NEW.toko_id) THEN
    IF OLD.jam_pulang IS NOT NULL OR OLD.status <> 'hadir'
       OR (NEW.id, NEW.toko_id, NEW.pekerja_id, NEW.tanggal, NEW.status, NEW.jam_masuk, NEW.catatan, NEW.dicatat_oleh, NEW.sumber, NEW.dibuat_pada)
          IS DISTINCT FROM (OLD.id, OLD.toko_id, OLD.pekerja_id, OLD.tanggal, OLD.status, OLD.jam_masuk, OLD.catatan, OLD.dicatat_oleh, OLD.sumber, OLD.dibuat_pada) THEN
      RAISE EXCEPTION 'attendance cannot be changed this way' USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  NEW.diubah_pada := now();
  RETURN NEW;
END $$;--> statement-breakpoint
CREATE TRIGGER absensi_jaga BEFORE UPDATE ON absensi FOR EACH ROW EXECUTE FUNCTION absensi_jaga();
