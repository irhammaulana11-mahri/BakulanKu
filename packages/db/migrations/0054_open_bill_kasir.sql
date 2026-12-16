-- Open bill di Kasir: pesanan Kasir yang masih terbuka (status 'bill_terbuka') dan item yang dibatalkan dari bill itu.
-- Nilai enum baru belum dipakai di migrasi ini (tidak boleh dalam transaksi yang sama); pemakaiannya di kode aplikasi.
-- kunci_tambah: kunci idempotensi penambahan item, supaya ketukan ganda tidak menambah baris dua kali.
ALTER TYPE "public"."status_pesanan" ADD VALUE 'bill_terbuka' AFTER 'baru';--> statement-breakpoint
ALTER TYPE "public"."status_item" ADD VALUE 'dibatalkan';--> statement-breakpoint
ALTER TABLE "item_pesanan" ADD COLUMN "kunci_tambah" text;
