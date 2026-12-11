CREATE TABLE "produk_foto" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"toko_id" uuid NOT NULL,
	"produk_id" uuid NOT NULL,
	"tipe" text NOT NULL,
	"ukuran" integer NOT NULL,
	"dibuat_oleh" uuid,
	"dibuat_pada" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "produk_foto_tipe" CHECK ("produk_foto"."tipe" IN ('image/jpeg', 'image/webp')),
	CONSTRAINT "produk_foto_ukuran" CHECK ("produk_foto"."ukuran" BETWEEN 1 AND 409600)
);
--> statement-breakpoint
ALTER TABLE "produk_foto" ADD CONSTRAINT "produk_foto_toko_id_toko_id_fk" FOREIGN KEY ("toko_id") REFERENCES "public"."toko"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "produk_foto" ADD CONSTRAINT "produk_foto_dibuat_oleh_pengguna_id_fk" FOREIGN KEY ("dibuat_oleh") REFERENCES "public"."pengguna"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "produk_foto" ADD CONSTRAINT "produk_foto_produk_fk" FOREIGN KEY ("produk_id","toko_id") REFERENCES "public"."produk"("id","toko_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "produk_foto_satu_per_produk" ON "produk_foto" USING btree ("produk_id");--> statement-breakpoint
-- Row-level security. Staff of the store read, add and remove. Anyone may read the photo of a product that the product policy shows
-- them (active, not tobacco, store active): the lookup below runs under that policy, so a tobacco or switched-off product has no
-- public photo. A photo is never updated; a new one is a new row.
ALTER TABLE produk_foto ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY baca ON produk_foto FOR SELECT USING (
  app_is_staff(toko_id) OR EXISTS (SELECT 1 FROM produk p WHERE p.id = produk_foto.produk_id));
--> statement-breakpoint
CREATE POLICY buat ON produk_foto FOR INSERT WITH CHECK (app_staff_scope(toko_id));
--> statement-breakpoint
CREATE POLICY lepas ON produk_foto FOR DELETE USING (app_staff_scope(toko_id));
--> statement-breakpoint
REVOKE ALL ON produk_foto FROM PUBLIC, bakulanku_app;
--> statement-breakpoint
GRANT SELECT, INSERT, DELETE ON produk_foto TO bakulanku_app;
