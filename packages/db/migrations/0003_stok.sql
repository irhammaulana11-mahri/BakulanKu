ALTER TABLE "item_pesanan" ADD CONSTRAINT "item_pesanan_id_toko" UNIQUE("id","toko_id");--> statement-breakpoint
CREATE TYPE "public"."jenis_mutasi_stok" AS ENUM('masuk', 'keluar', 'penyesuaian', 'rusak');--> statement-breakpoint
CREATE TABLE "produk_stok" (
	"produk_id" uuid PRIMARY KEY NOT NULL,
	"toko_id" uuid NOT NULL,
	"stok" numeric(12, 3) DEFAULT '0' NOT NULL,
	"stok_minimum" numeric(12, 3),
	"nilai_stok" bigint DEFAULT 0 NOT NULL,
	CONSTRAINT "stok_minimum_wajar" CHECK ("produk_stok"."stok_minimum" IS NULL OR "produk_stok"."stok_minimum" >= 0)
);
--> statement-breakpoint
CREATE TABLE "stok_mutasi" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"toko_id" uuid NOT NULL,
	"produk_id" uuid NOT NULL,
	"jenis" "jenis_mutasi_stok" NOT NULL,
	"jumlah" numeric(12, 3) NOT NULL,
	"nilai" bigint DEFAULT 0 NOT NULL,
	"item_pesanan_id" uuid,
	"opname_id" uuid,
	"alasan" text,
	"dicatat_oleh" uuid,
	"idempotency_key" text,
	"dibuat_pada" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mutasi_idempotensi" UNIQUE("toko_id","idempotency_key"),
	CONSTRAINT "mutasi_arah" CHECK ("stok_mutasi"."jumlah" <> 0
    AND ("stok_mutasi"."jenis" <> 'masuk' OR "stok_mutasi"."jumlah" > 0)
    AND ("stok_mutasi"."jenis" NOT IN ('keluar', 'rusak') OR "stok_mutasi"."jumlah" < 0)
    AND (CASE WHEN "stok_mutasi"."jumlah" > 0 THEN "stok_mutasi"."nilai" >= 0 ELSE "stok_mutasi"."nilai" <= 0 END)),
	CONSTRAINT "mutasi_beralasan" CHECK ("stok_mutasi"."jenis" NOT IN ('penyesuaian', 'rusak') OR length(trim(coalesce("stok_mutasi"."alasan", ''))) > 0)
);
--> statement-breakpoint
ALTER TABLE "produk_stok" ADD CONSTRAINT "produk_stok_toko_id_toko_id_fk" FOREIGN KEY ("toko_id") REFERENCES "public"."toko"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "produk_stok" ADD CONSTRAINT "stok_produk_fk" FOREIGN KEY ("produk_id","toko_id") REFERENCES "public"."produk"("id","toko_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stok_mutasi" ADD CONSTRAINT "stok_mutasi_toko_id_toko_id_fk" FOREIGN KEY ("toko_id") REFERENCES "public"."toko"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stok_mutasi" ADD CONSTRAINT "stok_mutasi_dicatat_oleh_pengguna_id_fk" FOREIGN KEY ("dicatat_oleh") REFERENCES "public"."pengguna"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stok_mutasi" ADD CONSTRAINT "mutasi_produk_fk" FOREIGN KEY ("produk_id","toko_id") REFERENCES "public"."produk"("id","toko_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stok_mutasi" ADD CONSTRAINT "mutasi_item_fk" FOREIGN KEY ("item_pesanan_id","toko_id") REFERENCES "public"."item_pesanan"("id","toko_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "produk_stok_toko_idx" ON "produk_stok" USING btree ("toko_id");--> statement-breakpoint
CREATE UNIQUE INDEX "mutasi_sekali_per_item" ON "stok_mutasi" USING btree ("item_pesanan_id") WHERE jenis = 'keluar';--> statement-breakpoint
CREATE INDEX "mutasi_produk_idx" ON "stok_mutasi" USING btree ("toko_id","produk_id","dibuat_pada");--> statement-breakpoint
--> statement-breakpoint
-- Everything below is hand-written: backfill, triggers, grants and Row-Level Security.
INSERT INTO produk_stok (produk_id, toko_id) SELECT id, toko_id FROM produk;
--> statement-breakpoint
-- Both functions are SECURITY DEFINER because the app has no right to write balances.
CREATE FUNCTION buat_saldo_stok() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  INSERT INTO produk_stok (produk_id, toko_id) VALUES (NEW.id, NEW.toko_id);
  RETURN NEW;
END $$;
CREATE TRIGGER produk_saldo_stok AFTER INSERT ON produk FOR EACH ROW EXECUTE FUNCTION buat_saldo_stok();

-- The row lock taken by this UPDATE serialises concurrent movements of one product.
CREATE FUNCTION terapkan_mutasi_stok() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  UPDATE produk_stok SET stok = stok + NEW.jumlah, nilai_stok = nilai_stok + NEW.nilai
    WHERE produk_id = NEW.produk_id AND toko_id = NEW.toko_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'product has no stock row in this store'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER mutasi_ke_saldo AFTER INSERT ON stok_mutasi FOR EACH ROW EXECUTE FUNCTION terapkan_mutasi_stok();

CREATE TRIGGER stok_mutasi_tetap BEFORE UPDATE OR DELETE ON stok_mutasi FOR EACH ROW EXECUTE FUNCTION tolak_perubahan();
CREATE TRIGGER stok_mutasi_tanpa_truncate BEFORE TRUNCATE ON stok_mutasi FOR EACH STATEMENT EXECUTE FUNCTION tolak_perubahan();

REVOKE ALL ON FUNCTION buat_saldo_stok(), terapkan_mutasi_stok() FROM PUBLIC;
--> statement-breakpoint
GRANT SELECT ON produk_stok, stok_mutasi TO bakulanku_app;
GRANT UPDATE (stok_minimum) ON produk_stok TO bakulanku_app;
GRANT INSERT ON stok_mutasi TO bakulanku_app;

ALTER TABLE produk_stok ENABLE ROW LEVEL SECURITY;
CREATE POLICY baca ON produk_stok FOR SELECT USING (app_staff_scope(toko_id));
CREATE POLICY ubah ON produk_stok FOR UPDATE USING (app_staff_scope(toko_id));

ALTER TABLE stok_mutasi ENABLE ROW LEVEL SECURITY;
CREATE POLICY baca ON stok_mutasi FOR SELECT USING (app_staff_scope(toko_id));
CREATE POLICY buat ON stok_mutasi FOR INSERT WITH CHECK (
  app_staff_scope(toko_id) AND (dicatat_oleh IS NULL OR dicatat_oleh = app_user_id()));
