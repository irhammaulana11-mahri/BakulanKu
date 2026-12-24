-- Keputusan PO, 24 Des 2026 (docs/superpowers/specs/2026-12-24-penggajian-tahap-2-design.md), Tahap 2: aturan gaji, kasbon, slip.
-- Tidak ada DELETE: aturan baru menambah riwayat, slip dibayar hanya bisa dibatalkan (angka beku), kasbon hanya berubah sisanya.
ALTER TYPE "public"."kategori_pengeluaran" ADD VALUE IF NOT EXISTS 'gaji';--> statement-breakpoint
CREATE TABLE "aturan_gaji" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"toko_id" uuid NOT NULL,
	"pekerja_id" uuid NOT NULL,
	"berlaku_dari" date NOT NULL,
	"jenis" text NOT NULL,
	"nominal" bigint,
	"persen_bp" integer,
	"izin_dibayar" boolean DEFAULT false NOT NULL,
	"sakit_dibayar" boolean DEFAULT true NOT NULL,
	"dibuat_oleh" uuid NOT NULL,
	"dibuat_pada" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "aturan_gaji_id_toko" UNIQUE("id","toko_id"),
	CONSTRAINT "aturan_gaji_satu_tanggal" UNIQUE("pekerja_id","berlaku_dari"),
	CONSTRAINT "aturan_gaji_jenis" CHECK (("jenis" IN ('harian', 'mingguan', 'bulanan') AND "nominal" IS NOT NULL AND "nominal" > 0 AND "persen_bp" IS NULL)
		OR ("jenis" = 'bagi_hasil' AND "nominal" IS NULL AND "persen_bp" IS NOT NULL AND "persen_bp" BETWEEN 1 AND 10000))
);
--> statement-breakpoint
CREATE TABLE "kasbon" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"toko_id" uuid NOT NULL,
	"pekerja_id" uuid NOT NULL,
	"jumlah" bigint NOT NULL,
	"sisa" bigint NOT NULL,
	"tanggal" date NOT NULL,
	"catatan" text,
	"pengeluaran_id" uuid,
	"dibuat_oleh" uuid NOT NULL,
	"dibuat_pada" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "kasbon_id_toko" UNIQUE("id","toko_id"),
	CONSTRAINT "kasbon_jumlah" CHECK ("jumlah" > 0),
	CONSTRAINT "kasbon_sisa" CHECK ("sisa" BETWEEN 0 AND "jumlah")
);
--> statement-breakpoint
CREATE TABLE "slip_gaji" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"toko_id" uuid NOT NULL,
	"pekerja_id" uuid NOT NULL,
	"periode_awal" date NOT NULL,
	"periode_akhir" date NOT NULL,
	"jenis" text NOT NULL,
	"gaji_pokok" bigint NOT NULL,
	"potongan_absen" bigint NOT NULL,
	"tambahan" bigint NOT NULL,
	"potongan_manual" bigint NOT NULL,
	"potongan_kasbon" bigint NOT NULL,
	"total" bigint NOT NULL,
	"hari_hadir" integer NOT NULL,
	"hari_izin" integer NOT NULL,
	"hari_sakit" integer NOT NULL,
	"hari_alpa" integer NOT NULL,
	"hari_terjadwal" integer NOT NULL,
	"hari_tidak_dibayar" integer NOT NULL,
	"status" text NOT NULL,
	"pengeluaran_id" uuid,
	"idempotency_key" text NOT NULL,
	"dibayar_oleh" uuid NOT NULL,
	"dibayar_pada" timestamp with time zone DEFAULT now() NOT NULL,
	"dibatalkan_oleh" uuid,
	"dibatalkan_pada" timestamp with time zone,
	CONSTRAINT "slip_gaji_id_toko" UNIQUE("id","toko_id"),
	CONSTRAINT "slip_gaji_idempotensi" UNIQUE("toko_id","idempotency_key"),
	CONSTRAINT "slip_gaji_jenis" CHECK ("jenis" IN ('harian', 'mingguan', 'bulanan', 'bagi_hasil')),
	CONSTRAINT "slip_gaji_status" CHECK ("status" IN ('dibayar', 'dibatalkan')),
	CONSTRAINT "slip_gaji_periode" CHECK ("periode_akhir" >= "periode_awal"),
	CONSTRAINT "slip_gaji_angka" CHECK ("gaji_pokok" >= 0 AND "potongan_absen" >= 0 AND "tambahan" >= 0 AND "potongan_manual" >= 0 AND "potongan_kasbon" >= 0 AND "total" >= 0),
	CONSTRAINT "slip_gaji_batal" CHECK (("status" = 'dibatalkan') = ("dibatalkan_pada" IS NOT NULL AND "dibatalkan_oleh" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "slip_gaji_baris" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"toko_id" uuid NOT NULL,
	"slip_id" uuid NOT NULL,
	"jenis" text NOT NULL,
	"keterangan" text NOT NULL,
	"jumlah" bigint NOT NULL,
	"kasbon_id" uuid,
	CONSTRAINT "slip_gaji_baris_jenis" CHECK ("jenis" IN ('gaji_pokok', 'potongan_absen', 'bonus', 'lembur', 'potongan', 'kasbon')),
	CONSTRAINT "slip_gaji_baris_jumlah" CHECK ("jumlah" > 0)
);
--> statement-breakpoint
ALTER TABLE "aturan_gaji" ADD CONSTRAINT "aturan_gaji_toko_fk" FOREIGN KEY ("toko_id") REFERENCES "public"."toko"("id");--> statement-breakpoint
ALTER TABLE "aturan_gaji" ADD CONSTRAINT "aturan_gaji_pekerja_fk" FOREIGN KEY ("pekerja_id","toko_id") REFERENCES "public"."pekerja"("id","toko_id");--> statement-breakpoint
ALTER TABLE "aturan_gaji" ADD CONSTRAINT "aturan_gaji_oleh_fk" FOREIGN KEY ("dibuat_oleh") REFERENCES "public"."pengguna"("id");--> statement-breakpoint
ALTER TABLE "kasbon" ADD CONSTRAINT "kasbon_toko_fk" FOREIGN KEY ("toko_id") REFERENCES "public"."toko"("id");--> statement-breakpoint
ALTER TABLE "kasbon" ADD CONSTRAINT "kasbon_pekerja_fk" FOREIGN KEY ("pekerja_id","toko_id") REFERENCES "public"."pekerja"("id","toko_id");--> statement-breakpoint
ALTER TABLE "kasbon" ADD CONSTRAINT "kasbon_pengeluaran_fk" FOREIGN KEY ("pengeluaran_id","toko_id") REFERENCES "public"."pengeluaran"("id","toko_id");--> statement-breakpoint
ALTER TABLE "kasbon" ADD CONSTRAINT "kasbon_oleh_fk" FOREIGN KEY ("dibuat_oleh") REFERENCES "public"."pengguna"("id");--> statement-breakpoint
ALTER TABLE "slip_gaji" ADD CONSTRAINT "slip_gaji_toko_fk" FOREIGN KEY ("toko_id") REFERENCES "public"."toko"("id");--> statement-breakpoint
ALTER TABLE "slip_gaji" ADD CONSTRAINT "slip_gaji_pekerja_fk" FOREIGN KEY ("pekerja_id","toko_id") REFERENCES "public"."pekerja"("id","toko_id");--> statement-breakpoint
ALTER TABLE "slip_gaji" ADD CONSTRAINT "slip_gaji_pengeluaran_fk" FOREIGN KEY ("pengeluaran_id","toko_id") REFERENCES "public"."pengeluaran"("id","toko_id");--> statement-breakpoint
ALTER TABLE "slip_gaji" ADD CONSTRAINT "slip_gaji_dibayar_oleh_fk" FOREIGN KEY ("dibayar_oleh") REFERENCES "public"."pengguna"("id");--> statement-breakpoint
ALTER TABLE "slip_gaji" ADD CONSTRAINT "slip_gaji_dibatalkan_oleh_fk" FOREIGN KEY ("dibatalkan_oleh") REFERENCES "public"."pengguna"("id");--> statement-breakpoint
ALTER TABLE "slip_gaji_baris" ADD CONSTRAINT "slip_gaji_baris_toko_fk" FOREIGN KEY ("toko_id") REFERENCES "public"."toko"("id");--> statement-breakpoint
ALTER TABLE "slip_gaji_baris" ADD CONSTRAINT "slip_gaji_baris_slip_fk" FOREIGN KEY ("slip_id","toko_id") REFERENCES "public"."slip_gaji"("id","toko_id");--> statement-breakpoint
ALTER TABLE "slip_gaji_baris" ADD CONSTRAINT "slip_gaji_baris_kasbon_fk" FOREIGN KEY ("kasbon_id","toko_id") REFERENCES "public"."kasbon"("id","toko_id");--> statement-breakpoint
CREATE UNIQUE INDEX "slip_gaji_satu_dibayar" ON "slip_gaji" USING btree ("pekerja_id","periode_awal") WHERE "status" = 'dibayar';--> statement-breakpoint
CREATE INDEX "slip_gaji_toko_idx" ON "slip_gaji" USING btree ("toko_id","periode_awal");--> statement-breakpoint
CREATE INDEX "kasbon_pekerja_idx" ON "kasbon" USING btree ("pekerja_id","tanggal");--> statement-breakpoint
CREATE INDEX "slip_gaji_baris_slip_idx" ON "slip_gaji_baris" USING btree ("slip_id");--> statement-breakpoint
GRANT SELECT, INSERT ON aturan_gaji, slip_gaji_baris TO bakulanku_app;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON kasbon, slip_gaji TO bakulanku_app;--> statement-breakpoint
ALTER TABLE aturan_gaji ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE kasbon ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE slip_gaji ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE slip_gaji_baris ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
-- Rules and advances: the owner alone. Slips and their lines: the owner, and a worker with an account reads their own paid slips
-- (the policy of `pekerja` narrows the subquery to the worker linked to them).
CREATE POLICY baca ON aturan_gaji FOR SELECT USING (app_owner_scope(toko_id));--> statement-breakpoint
CREATE POLICY buat ON aturan_gaji FOR INSERT WITH CHECK (app_owner_scope(toko_id));--> statement-breakpoint
CREATE POLICY baca ON kasbon FOR SELECT USING (app_owner_scope(toko_id));--> statement-breakpoint
CREATE POLICY buat ON kasbon FOR INSERT WITH CHECK (app_owner_scope(toko_id));--> statement-breakpoint
CREATE POLICY ubah ON kasbon FOR UPDATE USING (app_owner_scope(toko_id)) WITH CHECK (app_owner_scope(toko_id));--> statement-breakpoint
CREATE POLICY baca ON slip_gaji FOR SELECT
  USING (app_owner_scope(toko_id) OR (app_staff_scope(toko_id) AND status = 'dibayar' AND pekerja_id IN (SELECT id FROM pekerja)));--> statement-breakpoint
CREATE POLICY buat ON slip_gaji FOR INSERT WITH CHECK (app_owner_scope(toko_id));--> statement-breakpoint
CREATE POLICY ubah ON slip_gaji FOR UPDATE USING (app_owner_scope(toko_id)) WITH CHECK (app_owner_scope(toko_id));--> statement-breakpoint
CREATE POLICY baca ON slip_gaji_baris FOR SELECT
  USING (app_owner_scope(toko_id) OR (app_staff_scope(toko_id) AND slip_id IN (SELECT id FROM slip_gaji)));--> statement-breakpoint
CREATE POLICY buat ON slip_gaji_baris FOR INSERT WITH CHECK (app_owner_scope(toko_id));--> statement-breakpoint
-- A paid slip never changes its numbers: the only change allowed is paid -> cancelled (with who and when).
CREATE FUNCTION slip_gaji_jaga() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF OLD.status <> 'dibayar' OR NEW.status <> 'dibatalkan'
     OR (NEW.id, NEW.toko_id, NEW.pekerja_id, NEW.periode_awal, NEW.periode_akhir, NEW.jenis, NEW.gaji_pokok, NEW.potongan_absen, NEW.tambahan,
         NEW.potongan_manual, NEW.potongan_kasbon, NEW.total, NEW.hari_hadir, NEW.hari_izin, NEW.hari_sakit, NEW.hari_alpa, NEW.hari_terjadwal, NEW.hari_tidak_dibayar,
         NEW.pengeluaran_id, NEW.idempotency_key, NEW.dibayar_oleh, NEW.dibayar_pada)
        IS DISTINCT FROM
        (OLD.id, OLD.toko_id, OLD.pekerja_id, OLD.periode_awal, OLD.periode_akhir, OLD.jenis, OLD.gaji_pokok, OLD.potongan_absen, OLD.tambahan,
         OLD.potongan_manual, OLD.potongan_kasbon, OLD.total, OLD.hari_hadir, OLD.hari_izin, OLD.hari_sakit, OLD.hari_alpa, OLD.hari_terjadwal, OLD.hari_tidak_dibayar,
         OLD.pengeluaran_id, OLD.idempotency_key, OLD.dibayar_oleh, OLD.dibayar_pada) THEN
    RAISE EXCEPTION 'payslip cannot be changed this way' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;--> statement-breakpoint
CREATE TRIGGER slip_gaji_jaga BEFORE UPDATE ON slip_gaji FOR EACH ROW EXECUTE FUNCTION slip_gaji_jaga();--> statement-breakpoint
-- An advance keeps its amount, owner and date; only the balance moves.
CREATE FUNCTION kasbon_jaga() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF (NEW.id, NEW.toko_id, NEW.pekerja_id, NEW.jumlah, NEW.tanggal, NEW.catatan, NEW.pengeluaran_id, NEW.dibuat_oleh, NEW.dibuat_pada)
     IS DISTINCT FROM (OLD.id, OLD.toko_id, OLD.pekerja_id, OLD.jumlah, OLD.tanggal, OLD.catatan, OLD.pengeluaran_id, OLD.dibuat_oleh, OLD.dibuat_pada) THEN
    RAISE EXCEPTION 'advance cannot be changed this way' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;--> statement-breakpoint
CREATE TRIGGER kasbon_jaga BEFORE UPDATE ON kasbon FOR EACH ROW EXECUTE FUNCTION kasbon_jaga();
