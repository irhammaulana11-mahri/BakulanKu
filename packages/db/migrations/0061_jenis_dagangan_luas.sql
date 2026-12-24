-- Keputusan PO, 24 Des 2026: jenis dagangan tidak hanya sayur, daging dan ikan, sembako, dan bumbu, karena BakulanKu dipakai banyak jenis pedagang.
-- Tujuh nilai ditambahkan sebelum 'lainnya'. Nilai lama tidak diubah, jadi toko dan pendaftaran yang ada tetap seperti semula.
-- Nilai baru belum dipakai di migrasi ini (tidak boleh dalam transaksi yang sama); pemakaiannya di kode aplikasi.
ALTER TYPE "public"."jenis_dagangan" ADD VALUE IF NOT EXISTS 'makanan_minuman' BEFORE 'lainnya';--> statement-breakpoint
ALTER TYPE "public"."jenis_dagangan" ADD VALUE IF NOT EXISTS 'jajanan_kue' BEFORE 'lainnya';--> statement-breakpoint
ALTER TYPE "public"."jenis_dagangan" ADD VALUE IF NOT EXISTS 'kelontong' BEFORE 'lainnya';--> statement-breakpoint
ALTER TYPE "public"."jenis_dagangan" ADD VALUE IF NOT EXISTS 'pakaian_kain' BEFORE 'lainnya';--> statement-breakpoint
ALTER TYPE "public"."jenis_dagangan" ADD VALUE IF NOT EXISTS 'elektronik_aksesori' BEFORE 'lainnya';--> statement-breakpoint
ALTER TYPE "public"."jenis_dagangan" ADD VALUE IF NOT EXISTS 'perabot_rumah' BEFORE 'lainnya';--> statement-breakpoint
ALTER TYPE "public"."jenis_dagangan" ADD VALUE IF NOT EXISTS 'tanaman_bunga' BEFORE 'lainnya';
