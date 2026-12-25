ALTER TYPE "public"."jenis_dagangan" ADD VALUE IF NOT EXISTS 'jasa_laundry';
--> statement-breakpoint
ALTER TABLE "produk" ADD COLUMN IF NOT EXISTS "estimasi_jam" integer;
--> statement-breakpoint
ALTER TABLE "produk" ADD CONSTRAINT "produk_estimasi_jam_range" CHECK ("estimasi_jam" IS NULL OR "estimasi_jam" BETWEEN 1 AND 720);
--> statement-breakpoint
ALTER TABLE "produk" ADD CONSTRAINT "bahan_baku_tanpa_estimasi" CHECK (NOT "bahan_baku" OR "estimasi_jam" IS NULL);
--> statement-breakpoint
ALTER TABLE "pesanan" ADD COLUMN IF NOT EXISTS "jumlah_potong" integer;
--> statement-breakpoint
ALTER TABLE "pesanan" ADD CONSTRAINT "pesanan_jumlah_potong_range" CHECK ("jumlah_potong" IS NULL OR "jumlah_potong" BETWEEN 1 AND 9999);
--> statement-breakpoint
GRANT UPDATE (estimasi_jam) ON produk TO bakulanku_app;
--> statement-breakpoint
GRANT UPDATE (jumlah_potong) ON pesanan TO bakulanku_app;
