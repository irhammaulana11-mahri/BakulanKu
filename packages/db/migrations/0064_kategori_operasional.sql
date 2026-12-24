-- Keputusan PO, 24 Des 2026 (TIM-3): kategori pengeluaran operasional. Hanya menambah nilai enum; tidak ada tabel atau data yang berubah.
ALTER TYPE "public"."kategori_pengeluaran" ADD VALUE IF NOT EXISTS 'listrik_air';--> statement-breakpoint
ALTER TYPE "public"."kategori_pengeluaran" ADD VALUE IF NOT EXISTS 'kemasan';--> statement-breakpoint
ALTER TYPE "public"."kategori_pengeluaran" ADD VALUE IF NOT EXISTS 'perawatan';--> statement-breakpoint
ALTER TYPE "public"."kategori_pengeluaran" ADD VALUE IF NOT EXISTS 'pulsa_internet';
