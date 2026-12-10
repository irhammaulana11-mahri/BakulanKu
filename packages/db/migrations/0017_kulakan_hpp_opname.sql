CREATE TABLE "item_kulakan" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kulakan_id" uuid NOT NULL,
	"toko_id" uuid NOT NULL,
	"produk_id" uuid NOT NULL,
	"jumlah" numeric(12, 3) NOT NULL,
	"harga_total" bigint NOT NULL,
	"mutasi_id" uuid NOT NULL,
	CONSTRAINT "item_kulakan_mutasi" UNIQUE("mutasi_id"),
	CONSTRAINT "item_kulakan_positif" CHECK ("item_kulakan"."jumlah" > 0 AND "item_kulakan"."harga_total" > 0)
);
--> statement-breakpoint
CREATE TABLE "kulakan" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"toko_id" uuid NOT NULL,
	"pemasok_id" uuid,
	"tanggal" date NOT NULL,
	"total" bigint NOT NULL,
	"catatan" text,
	"pengeluaran_id" uuid NOT NULL,
	"dicatat_oleh" uuid NOT NULL,
	"idempotency_key" text,
	"dibatalkan_pada" timestamp with time zone,
	"dibatalkan_oleh" uuid,
	"dibuat_pada" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "kulakan_id_toko" UNIQUE("id","toko_id"),
	CONSTRAINT "kulakan_idempotensi" UNIQUE("toko_id","idempotency_key"),
	CONSTRAINT "kulakan_pengeluaran" UNIQUE("pengeluaran_id"),
	CONSTRAINT "kulakan_total_positif" CHECK ("kulakan"."total" > 0),
	CONSTRAINT "kulakan_tanggal_wajar" CHECK ("kulakan"."tanggal" > date '2000-01-01'),
	CONSTRAINT "kulakan_batal_berpasangan" CHECK (("kulakan"."dibatalkan_pada" IS NULL) = ("kulakan"."dibatalkan_oleh" IS NULL))
);
--> statement-breakpoint
CREATE TABLE "baris_opname" (
	"opname_id" uuid NOT NULL,
	"toko_id" uuid NOT NULL,
	"produk_id" uuid NOT NULL,
	"jumlah_tercatat" numeric(12, 3) NOT NULL,
	"jumlah_hitung" numeric(12, 3),
	CONSTRAINT "baris_opname_pk" PRIMARY KEY("opname_id","produk_id"),
	CONSTRAINT "baris_opname_tidak_negatif" CHECK ("baris_opname"."jumlah_hitung" IS NULL OR "baris_opname"."jumlah_hitung" >= 0)
);
--> statement-breakpoint
CREATE TABLE "stok_opname" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"toko_id" uuid NOT NULL,
	"tanggal" date NOT NULL,
	"status" text DEFAULT 'berjalan' NOT NULL,
	"catatan" text,
	"dicatat_oleh" uuid NOT NULL,
	"selesai_pada" timestamp with time zone,
	"dibuat_pada" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "opname_id_toko" UNIQUE("id","toko_id"),
	CONSTRAINT "opname_status" CHECK ("stok_opname"."status" IN ('berjalan', 'selesai')),
	CONSTRAINT "opname_selesai_berpasangan" CHECK (("stok_opname"."status" = 'selesai') = ("stok_opname"."selesai_pada" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "pemasok" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"toko_id" uuid NOT NULL,
	"nama" text NOT NULL,
	"no_wa" text,
	"catatan" text,
	"aktif" boolean DEFAULT true NOT NULL,
	"dibuat_pada" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pemasok_id_toko" UNIQUE("id","toko_id"),
	CONSTRAINT "pemasok_nama_diisi" CHECK (length(trim("pemasok"."nama")) BETWEEN 1 AND 100)
);
--> statement-breakpoint
ALTER TABLE "anggota_toko" ADD COLUMN "nama_tampilan" text;--> statement-breakpoint
ALTER TABLE "stok_mutasi" ADD CONSTRAINT "mutasi_id_toko" UNIQUE("id","toko_id");--> statement-breakpoint
ALTER TABLE "item_kulakan" ADD CONSTRAINT "item_kulakan_toko_id_toko_id_fk" FOREIGN KEY ("toko_id") REFERENCES "public"."toko"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "item_kulakan" ADD CONSTRAINT "item_kulakan_kulakan_fk" FOREIGN KEY ("kulakan_id","toko_id") REFERENCES "public"."kulakan"("id","toko_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "item_kulakan" ADD CONSTRAINT "item_kulakan_produk_fk" FOREIGN KEY ("produk_id","toko_id") REFERENCES "public"."produk"("id","toko_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "item_kulakan" ADD CONSTRAINT "item_kulakan_mutasi_fk" FOREIGN KEY ("mutasi_id","toko_id") REFERENCES "public"."stok_mutasi"("id","toko_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kulakan" ADD CONSTRAINT "kulakan_toko_id_toko_id_fk" FOREIGN KEY ("toko_id") REFERENCES "public"."toko"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kulakan" ADD CONSTRAINT "kulakan_dicatat_oleh_pengguna_id_fk" FOREIGN KEY ("dicatat_oleh") REFERENCES "public"."pengguna"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kulakan" ADD CONSTRAINT "kulakan_dibatalkan_oleh_pengguna_id_fk" FOREIGN KEY ("dibatalkan_oleh") REFERENCES "public"."pengguna"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kulakan" ADD CONSTRAINT "kulakan_pemasok_fk" FOREIGN KEY ("pemasok_id","toko_id") REFERENCES "public"."pemasok"("id","toko_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kulakan" ADD CONSTRAINT "kulakan_pengeluaran_fk" FOREIGN KEY ("pengeluaran_id","toko_id") REFERENCES "public"."pengeluaran"("id","toko_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "baris_opname" ADD CONSTRAINT "baris_opname_toko_id_toko_id_fk" FOREIGN KEY ("toko_id") REFERENCES "public"."toko"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "baris_opname" ADD CONSTRAINT "baris_opname_opname_fk" FOREIGN KEY ("opname_id","toko_id") REFERENCES "public"."stok_opname"("id","toko_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "baris_opname" ADD CONSTRAINT "baris_opname_produk_fk" FOREIGN KEY ("produk_id","toko_id") REFERENCES "public"."produk"("id","toko_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stok_opname" ADD CONSTRAINT "stok_opname_toko_id_toko_id_fk" FOREIGN KEY ("toko_id") REFERENCES "public"."toko"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stok_opname" ADD CONSTRAINT "stok_opname_dicatat_oleh_pengguna_id_fk" FOREIGN KEY ("dicatat_oleh") REFERENCES "public"."pengguna"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pemasok" ADD CONSTRAINT "pemasok_toko_id_toko_id_fk" FOREIGN KEY ("toko_id") REFERENCES "public"."toko"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "item_kulakan_idx" ON "item_kulakan" USING btree ("kulakan_id");--> statement-breakpoint
CREATE INDEX "item_kulakan_produk_idx" ON "item_kulakan" USING btree ("toko_id","produk_id");--> statement-breakpoint
CREATE INDEX "kulakan_tanggal_idx" ON "kulakan" USING btree ("toko_id","tanggal");--> statement-breakpoint
CREATE INDEX "opname_tanggal_idx" ON "stok_opname" USING btree ("toko_id","tanggal");--> statement-breakpoint
CREATE UNIQUE INDEX "pemasok_nama_unik" ON "pemasok" USING btree ("toko_id",lower(trim("nama")));--> statement-breakpoint
ALTER TABLE "stok_mutasi" ADD CONSTRAINT "mutasi_opname_fk" FOREIGN KEY ("opname_id","toko_id") REFERENCES "public"."stok_opname"("id","toko_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
--> statement-breakpoint
ALTER TABLE "pemasok" ADD CONSTRAINT "pemasok_no_wa_format" CHECK ("pemasok"."no_wa" IS NULL OR "pemasok"."no_wa" ~ '^\+[0-9]{8,15}$');
--> statement-breakpoint
ALTER TABLE "stok_opname" ADD CONSTRAINT "opname_tanggal_wajar" CHECK ("stok_opname"."tanggal" > date '2000-01-01');
--> statement-breakpoint
-- Feature 4 (purchasing, cost of goods, stock count). Row-level security first: every new table has toko_id, so every one has policies
-- (rule: tables with toko_id). Staff of the store read and write; the API decides which permission each action needs.
ALTER TABLE pemasok ENABLE ROW LEVEL SECURITY;
ALTER TABLE kulakan ENABLE ROW LEVEL SECURITY;
ALTER TABLE item_kulakan ENABLE ROW LEVEL SECURITY;
ALTER TABLE stok_opname ENABLE ROW LEVEL SECURITY;
ALTER TABLE baris_opname ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY baca ON pemasok FOR SELECT USING (app_staff_scope(toko_id) OR app_support_access(toko_id));
CREATE POLICY buat ON pemasok FOR INSERT WITH CHECK (app_staff_scope(toko_id));
CREATE POLICY ubah ON pemasok FOR UPDATE USING (app_staff_scope(toko_id)) WITH CHECK (app_staff_scope(toko_id));
CREATE POLICY baca ON kulakan FOR SELECT USING (app_staff_scope(toko_id) OR app_support_access(toko_id));
-- A purchase starts uncancelled: it cannot be written already cancelled (that would keep its stock and expense with no way to reverse them).
CREATE POLICY buat ON kulakan FOR INSERT WITH CHECK (
  app_staff_scope(toko_id) AND dicatat_oleh = app_user_id() AND dibatalkan_pada IS NULL AND dibatalkan_oleh IS NULL);
CREATE POLICY batal ON kulakan FOR UPDATE USING (app_staff_scope(toko_id)) WITH CHECK (app_staff_scope(toko_id) AND dibatalkan_oleh = app_user_id());
CREATE POLICY baca ON item_kulakan FOR SELECT USING (app_staff_scope(toko_id) OR app_support_access(toko_id));
CREATE POLICY buat ON item_kulakan FOR INSERT WITH CHECK (app_staff_scope(toko_id));
CREATE POLICY baca ON stok_opname FOR SELECT USING (app_staff_scope(toko_id) OR app_support_access(toko_id));
CREATE POLICY buat ON stok_opname FOR INSERT WITH CHECK (app_staff_scope(toko_id) AND dicatat_oleh = app_user_id());
CREATE POLICY ubah ON stok_opname FOR UPDATE USING (app_staff_scope(toko_id)) WITH CHECK (app_staff_scope(toko_id));
CREATE POLICY baca ON baris_opname FOR SELECT USING (app_staff_scope(toko_id) OR app_support_access(toko_id));
CREATE POLICY buat ON baris_opname FOR INSERT WITH CHECK (app_staff_scope(toko_id));
CREATE POLICY ubah ON baris_opname FOR UPDATE USING (app_staff_scope(toko_id)) WITH CHECK (app_staff_scope(toko_id));
--> statement-breakpoint
-- Nothing is ever deleted. Purchases and their lines are written once; only the cancellation columns of a purchase, the status of a
-- count and what was counted on its lines may change afterwards (the triggers below close the rest).
REVOKE ALL ON pemasok, kulakan, item_kulakan, stok_opname, baris_opname FROM PUBLIC, bakulanku_app;
GRANT SELECT ON pemasok, kulakan, item_kulakan, stok_opname, baris_opname TO bakulanku_app;
GRANT INSERT ON pemasok, kulakan, item_kulakan, stok_opname, baris_opname TO bakulanku_app;
GRANT UPDATE (nama, no_wa, catatan, aktif) ON pemasok TO bakulanku_app;
GRANT UPDATE (dibatalkan_pada, dibatalkan_oleh) ON kulakan TO bakulanku_app;
GRANT UPDATE (status, selesai_pada, catatan) ON stok_opname TO bakulanku_app;
GRANT UPDATE (jumlah_hitung) ON baris_opname TO bakulanku_app;
--> statement-breakpoint
-- A purchase must add up, checked when the transaction commits (the lines are written after the purchase): the total is the sum of the
-- lines, every line points at the stock-in movement that carries its quantity and cost, and the expense is the same money, on the same day,
-- of the kind "kulakan".
CREATE FUNCTION periksa_kulakan() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  v_kulakan uuid;
  v_total bigint;
  v_jumlah_baris integer;
  v_tidak_cocok integer;
  k kulakan%ROWTYPE;
BEGIN
  IF TG_TABLE_NAME = 'kulakan' THEN v_kulakan := NEW.id; ELSE v_kulakan := NEW.kulakan_id; END IF;
  SELECT * INTO k FROM kulakan WHERE id = v_kulakan;
  SELECT coalesce(sum(harga_total), 0), count(*) INTO v_total, v_jumlah_baris FROM item_kulakan WHERE kulakan_id = v_kulakan;
  IF v_jumlah_baris = 0 OR v_total <> k.total THEN
    RAISE EXCEPTION 'kulakan % tidak sama dengan jumlah barisnya', v_kulakan USING ERRCODE = '23514';
  END IF;
  SELECT count(*) INTO v_tidak_cocok FROM item_kulakan i
    LEFT JOIN stok_mutasi m ON m.id = i.mutasi_id AND m.toko_id = i.toko_id
    WHERE i.kulakan_id = v_kulakan
      AND (m.id IS NULL OR m.jenis <> 'masuk' OR m.produk_id <> i.produk_id OR m.jumlah <> i.jumlah OR m.nilai <> i.harga_total);
  IF v_tidak_cocok > 0 THEN
    RAISE EXCEPTION 'baris kulakan % tidak sama dengan mutasi stoknya', v_kulakan USING ERRCODE = '23514';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pengeluaran e WHERE e.id = k.pengeluaran_id AND e.toko_id = k.toko_id
                   AND e.kategori = 'kulakan' AND e.jumlah = k.total AND e.tanggal = k.tanggal AND e.dibatalkan_pada IS NULL) THEN
    RAISE EXCEPTION 'pengeluaran kulakan % tidak sama dengan kulakannya', v_kulakan USING ERRCODE = '23514';
  END IF;
  RETURN NULL;
END $$;
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER kulakan_lengkap AFTER INSERT ON kulakan DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION periksa_kulakan();
CREATE CONSTRAINT TRIGGER item_kulakan_lengkap AFTER INSERT ON item_kulakan DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION periksa_kulakan();
--> statement-breakpoint
-- Lines are never changed. A purchase is cancelled once and stays cancelled.
CREATE TRIGGER item_kulakan_tetap BEFORE UPDATE OR DELETE ON item_kulakan FOR EACH ROW EXECUTE FUNCTION tolak_perubahan();
CREATE TRIGGER kulakan_tanpa_hapus BEFORE DELETE ON kulakan FOR EACH ROW EXECUTE FUNCTION tolak_perubahan();
CREATE FUNCTION kulakan_batal_sekali() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.dibatalkan_pada IS NOT NULL THEN RAISE EXCEPTION 'kulakan sudah dibatalkan' USING ERRCODE = '23514'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER kulakan_batal_sekali BEFORE UPDATE ON kulakan FOR EACH ROW EXECUTE FUNCTION kulakan_batal_sekali();
--> statement-breakpoint
-- A finished count is final: its status, and what was counted on its lines, no longer change. Lines are only added while it runs.
CREATE FUNCTION opname_selesai_tetap() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  v_status text;
  v_opname uuid;
  v_toko uuid;
BEGIN
  IF TG_TABLE_NAME = 'stok_opname' THEN
    v_status := OLD.status;
  ELSE
    IF TG_OP = 'INSERT' THEN v_opname := NEW.opname_id; v_toko := NEW.toko_id; ELSE v_opname := OLD.opname_id; v_toko := OLD.toko_id; END IF;
    SELECT status INTO v_status FROM stok_opname WHERE id = v_opname AND toko_id = v_toko;
  END IF;
  IF v_status = 'selesai' THEN RAISE EXCEPTION 'stok opname sudah selesai' USING ERRCODE = '23514'; END IF;
  RETURN CASE TG_OP WHEN 'DELETE' THEN OLD ELSE NEW END;
END $$;
CREATE TRIGGER opname_selesai_tetap BEFORE UPDATE ON stok_opname FOR EACH ROW EXECUTE FUNCTION opname_selesai_tetap();
CREATE TRIGGER baris_opname_selesai_tetap BEFORE INSERT OR UPDATE OR DELETE ON baris_opname FOR EACH ROW EXECUTE FUNCTION opname_selesai_tetap();
CREATE TRIGGER opname_tanpa_hapus BEFORE DELETE ON stok_opname FOR EACH ROW EXECUTE FUNCTION tolak_perubahan();
CREATE TRIGGER baris_opname_tanpa_hapus BEFORE DELETE ON baris_opname FOR EACH ROW EXECUTE FUNCTION tolak_perubahan();
CREATE TRIGGER kulakan_tanpa_truncate BEFORE TRUNCATE ON kulakan FOR EACH STATEMENT EXECUTE FUNCTION tolak_perubahan();
CREATE TRIGGER item_kulakan_tanpa_truncate BEFORE TRUNCATE ON item_kulakan FOR EACH STATEMENT EXECUTE FUNCTION tolak_perubahan();
CREATE TRIGGER opname_tanpa_truncate BEFORE TRUNCATE ON stok_opname FOR EACH STATEMENT EXECUTE FUNCTION tolak_perubahan();
--> statement-breakpoint
-- The count's lines are made from the books of that moment, so what was "recorded" cannot be typed in: it is filled in from the balance.
CREATE FUNCTION baris_opname_isi() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  SELECT stok INTO NEW.jumlah_tercatat FROM produk_stok WHERE produk_id = NEW.produk_id AND toko_id = NEW.toko_id;
  RETURN NEW;
END $$;
CREATE TRIGGER baris_opname_isi BEFORE INSERT ON baris_opname FOR EACH ROW EXECUTE FUNCTION baris_opname_isi();
CREATE FUNCTION baris_opname_tercatat_tetap() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.jumlah_tercatat IS DISTINCT FROM OLD.jumlah_tercatat OR NEW.produk_id <> OLD.produk_id OR NEW.opname_id <> OLD.opname_id OR NEW.toko_id <> OLD.toko_id THEN
    RAISE EXCEPTION 'hanya jumlah hitung yang boleh diubah' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER baris_opname_tercatat_tetap BEFORE UPDATE ON baris_opname FOR EACH ROW EXECUTE FUNCTION baris_opname_tercatat_tetap();

