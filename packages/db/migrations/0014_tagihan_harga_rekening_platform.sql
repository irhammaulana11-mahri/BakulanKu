-- W-07d stage 3b, migration A (approved by the PO, 10 Dec 2026): manual invoices, prices set by an admin, and the platform's own
-- bank account. The tables and columns below come from schema.ts; everything after the generated part is written by hand.
-- Nothing here moves money: an admin marks a transfer as received, and the app takes no payment (rule 16).
CREATE TABLE "harga_paket" (
	"paket" "paket" NOT NULL,
	"siklus" "siklus_tagihan" NOT NULL,
	"harga" bigint,
	"diubah_pada" timestamp with time zone DEFAULT now() NOT NULL,
	"diubah_oleh" uuid,
	CONSTRAINT "harga_paket_pk" PRIMARY KEY("paket","siklus"),
	CONSTRAINT "harga_paket_berbayar" CHECK ("harga_paket"."paket" <> 'pemula'),
	CONSTRAINT "harga_paket_batas" CHECK ("harga_paket"."harga" IS NULL OR ("harga_paket"."harga" >= 0 AND "harga_paket"."harga" <= 100000000))
);
--> statement-breakpoint
CREATE TABLE "rekening_platform" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"bank" text,
	"nomor_rekening" text,
	"nama_pemilik" text,
	"diubah_pada" timestamp with time zone DEFAULT now() NOT NULL,
	"diubah_oleh" uuid,
	CONSTRAINT "rekening_platform_satu_baris" CHECK ("rekening_platform"."id" = 1),
	CONSTRAINT "rekening_platform_lengkap" CHECK (("rekening_platform"."bank" IS NULL) = ("rekening_platform"."nomor_rekening" IS NULL) AND ("rekening_platform"."bank" IS NULL) = ("rekening_platform"."nama_pemilik" IS NULL)),
	CONSTRAINT "rekening_platform_nomor" CHECK ("rekening_platform"."nomor_rekening" IS NULL OR "rekening_platform"."nomor_rekening" ~ '^[0-9]{6,20}$')
);
--> statement-breakpoint
ALTER TABLE "tagihan" DROP CONSTRAINT "tagihan_per_periode";--> statement-breakpoint
ALTER TABLE "tagihan" ADD COLUMN "siklus" "siklus_tagihan" DEFAULT 'bulanan' NOT NULL;--> statement-breakpoint
ALTER TABLE "tagihan" ADD COLUMN "referensi_manual" text;--> statement-breakpoint
ALTER TABLE "harga_paket" ADD CONSTRAINT "harga_paket_diubah_oleh_pengguna_id_fk" FOREIGN KEY ("diubah_oleh") REFERENCES "public"."pengguna"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rekening_platform" ADD CONSTRAINT "rekening_platform_diubah_oleh_pengguna_id_fk" FOREIGN KEY ("diubah_oleh") REFERENCES "public"."pengguna"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "tagihan_per_periode" ON "tagihan" USING btree ("toko_id","periode_mulai") WHERE "tagihan"."status" <> 'batal';--> statement-breakpoint
ALTER TABLE "tagihan" ADD CONSTRAINT "tagihan_lunas_berwaktu" CHECK (("tagihan"."status" = 'lunas') = ("tagihan"."dibayar_pada" IS NOT NULL));
--> statement-breakpoint
-- ---------------------------------------------------------------------------------------------------- starting rows
-- Prices from the PRD. The yearly ones stay empty until an admin sets them: a cycle without a price cannot be invoiced.
INSERT INTO harga_paket (paket, siklus, harga) VALUES
  ('pedagang', 'bulanan', 29000), ('pedagang', 'tahunan', NULL), ('juragan', 'bulanan', 59000), ('juragan', 'tahunan', NULL);
--> statement-breakpoint
INSERT INTO rekening_platform (id) VALUES (1);
--> statement-breakpoint
-- ---------------------------------------------------------------------------------------------------- rights and row-level security
-- An invoice is made and settled by an admin only. The columns that may change are the three that settling touches.
GRANT INSERT ON tagihan TO bakulanku_app;
--> statement-breakpoint
GRANT UPDATE (status, dibayar_pada, referensi_manual) ON tagihan TO bakulanku_app;
--> statement-breakpoint
CREATE POLICY buat_admin ON tagihan FOR INSERT WITH CHECK (app_is_admin());
--> statement-breakpoint
CREATE POLICY ubah_admin ON tagihan FOR UPDATE USING (app_is_admin()) WITH CHECK (app_is_admin());
--> statement-breakpoint
GRANT SELECT ON harga_paket, rekening_platform TO bakulanku_app;
--> statement-breakpoint
GRANT UPDATE (harga, diubah_pada, diubah_oleh) ON harga_paket TO bakulanku_app;
--> statement-breakpoint
GRANT UPDATE (bank, nomor_rekening, nama_pemilik, diubah_pada, diubah_oleh) ON rekening_platform TO bakulanku_app;
--> statement-breakpoint
ALTER TABLE harga_paket ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE rekening_platform ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
-- Admin only, for reading too: the platform account is shown to a store owner only through the function below.
CREATE POLICY baca_admin ON harga_paket FOR SELECT USING (app_is_admin());
--> statement-breakpoint
CREATE POLICY ubah_admin ON harga_paket FOR UPDATE USING (app_is_admin()) WITH CHECK (app_is_admin() AND diubah_oleh = app_user_id());
--> statement-breakpoint
CREATE POLICY baca_admin ON rekening_platform FOR SELECT USING (app_is_admin());
--> statement-breakpoint
CREATE POLICY ubah_admin ON rekening_platform FOR UPDATE USING (app_is_admin()) WITH CHECK (app_is_admin() AND diubah_oleh = app_user_id());
--> statement-breakpoint
-- ---------------------------------------------------------------------------------------------------- an invoice only moves forward
-- unpaid -> paid or unpaid -> cancelled. Paid and cancelled are final: a mistake is put right with a new invoice, not by
-- changing a paid one (the spirit of rule 2).
CREATE FUNCTION tagihan_hanya_maju() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF OLD.status <> 'belum_dibayar' THEN
    RAISE EXCEPTION 'invoice % is % and can no longer change', OLD.id, OLD.status USING ERRCODE = 'check_violation';
  END IF;
  -- A list of what is allowed, not of what is not: a status added later is refused until this rule names it.
  IF NEW.status NOT IN ('lunas', 'batal') THEN
    RAISE EXCEPTION 'an unpaid invoice can only become paid or cancelled' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER tagihan_maju BEFORE UPDATE ON tagihan FOR EACH ROW EXECUTE FUNCTION tagihan_hanya_maju();
--> statement-breakpoint
CREATE FUNCTION tagihan_tanpa_hapus() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN RAISE EXCEPTION 'invoices are not deleted: cancel them'; END $$;
--> statement-breakpoint
CREATE TRIGGER tagihan_tetap BEFORE DELETE ON tagihan FOR EACH ROW EXECUTE FUNCTION tagihan_tanpa_hapus();
--> statement-breakpoint
CREATE TRIGGER tagihan_tanpa_truncate BEFORE TRUNCATE ON tagihan FOR EACH STATEMENT EXECUTE FUNCTION tagihan_tanpa_hapus();
--> statement-breakpoint
-- ---------------------------------------------------------------------------------------------------- calendar arithmetic, in one place
-- One month or twelve, counted in UTC so the answer does not depend on the session time zone. 31 January plus a month is the
-- last day of February.
CREATE FUNCTION tambah_periode(p_dari timestamptz, p_siklus siklus_tagihan) RETURNS timestamptz
  LANGUAGE sql IMMUTABLE SET search_path = pg_catalog AS $$
  SELECT ((p_dari AT TIME ZONE 'UTC') + CASE p_siklus WHEN 'tahunan' THEN interval '12 months' ELSE interval '1 month' END) AT TIME ZONE 'UTC'
$$;
--> statement-breakpoint
CREATE FUNCTION tambah_periode_tanggal(p_dari date, p_siklus siklus_tagihan) RETURNS date
  LANGUAGE sql IMMUTABLE SET search_path = pg_catalog AS $$
  SELECT (p_dari + CASE p_siklus WHEN 'tahunan' THEN interval '12 months' ELSE interval '1 month' END)::date
$$;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION tambah_periode(timestamptz, siklus_tagihan), tambah_periode_tanggal(date, siklus_tagihan) TO bakulanku_app;
--> statement-breakpoint
-- ---------------------------------------------------------------------------------------------------- where the owner transfers to
-- The owner of a store sees the platform account only while that store has an unpaid invoice, and only through this function.
CREATE FUNCTION rekening_platform_untuk_toko(p_toko uuid)
  RETURNS TABLE (bank text, nomor_rekening text, nama_pemilik text)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT r.bank, r.nomor_rekening, r.nama_pemilik FROM rekening_platform r
   WHERE app_owner_scope(p_toko) AND r.bank IS NOT NULL
     AND EXISTS (SELECT 1 FROM tagihan t WHERE t.toko_id = p_toko AND t.status = 'belum_dibayar')
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION rekening_platform_untuk_toko(uuid) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION rekening_platform_untuk_toko(uuid) TO bakulanku_app;
