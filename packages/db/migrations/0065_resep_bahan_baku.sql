-- Keputusan PO, 24 Des 2026 (docs/superpowers/plans/2026-12-24-resep-bahan-baku-rsp-1.md): bahan baku dan resep 1 tingkat untuk F&B.
-- Resep adalah data kerja (boleh diganti dan dihapus), bukan buku besar: riwayat ada di stok_mutasi dan item_pesanan_modal yang tetap append-only.
ALTER TABLE "produk" ADD COLUMN "bahan_baku" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "produk" ADD CONSTRAINT "bahan_baku_lacak_stok" CHECK (NOT "bahan_baku" OR "lacak_stok");--> statement-breakpoint
ALTER TABLE "produk" ADD CONSTRAINT "bahan_baku_tembakau" CHECK (NOT ("bahan_baku" AND "tembakau"));--> statement-breakpoint
CREATE TABLE "resep_item" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"toko_id" uuid NOT NULL,
	"produk_id" uuid NOT NULL,
	"bahan_id" uuid NOT NULL,
	"jumlah" numeric(12, 3) NOT NULL,
	"dibuat_pada" timestamp with time zone DEFAULT now() NOT NULL,
	"diperbarui_pada" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "resep_satu_bahan" UNIQUE("toko_id","produk_id","bahan_id"),
	CONSTRAINT "resep_beda_produk" CHECK ("produk_id" <> "bahan_id"),
	CONSTRAINT "resep_jumlah" CHECK ("jumlah" > 0)
);--> statement-breakpoint
ALTER TABLE "resep_item" ADD CONSTRAINT "resep_item_toko_id_toko_id_fk" FOREIGN KEY ("toko_id") REFERENCES "public"."toko"("id");--> statement-breakpoint
ALTER TABLE "resep_item" ADD CONSTRAINT "resep_produk_fk" FOREIGN KEY ("produk_id","toko_id") REFERENCES "public"."produk"("id","toko_id");--> statement-breakpoint
ALTER TABLE "resep_item" ADD CONSTRAINT "resep_bahan_fk" FOREIGN KEY ("bahan_id","toko_id") REFERENCES "public"."produk"("id","toko_id");--> statement-breakpoint
CREATE INDEX "resep_produk_idx" ON "resep_item" USING btree ("toko_id","produk_id");--> statement-breakpoint
CREATE INDEX "resep_bahan_idx" ON "resep_item" USING btree ("toko_id","bahan_id");--> statement-breakpoint
GRANT UPDATE (bahan_baku) ON produk TO bakulanku_app;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON resep_item TO bakulanku_app;--> statement-breakpoint
ALTER TABLE resep_item ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY baca ON resep_item FOR SELECT USING (app_staff_scope(toko_id));--> statement-breakpoint
CREATE POLICY buat ON resep_item FOR INSERT WITH CHECK (app_staff_scope(toko_id));--> statement-breakpoint
CREATE POLICY ubah ON resep_item FOR UPDATE USING (app_staff_scope(toko_id)) WITH CHECK (app_staff_scope(toko_id));--> statement-breakpoint
CREATE POLICY hapus ON resep_item FOR DELETE USING (app_staff_scope(toko_id));--> statement-breakpoint
-- One order line may now take out several products (the ingredients of a menu), but never the same product twice.
DROP INDEX "mutasi_sekali_per_item";--> statement-breakpoint
CREATE UNIQUE INDEX "mutasi_sekali_per_item" ON "stok_mutasi" USING btree ("item_pesanan_id","produk_id") WHERE jenis = 'keluar';
