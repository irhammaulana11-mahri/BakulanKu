-- Keputusan PO, 26 Des 2026 (audit DA-BE-002): pesanan laundry perlu tahu apakah waktu ambilnya dihitung aplikasi (dari durasi layanan)
-- atau diminta pembeli, supaya hanya yang dihitung aplikasi yang boleh dihitung ulang saat isi pesanan berubah.
-- Pesanan yang sudah ada dianggap diminta pembeli (false), jadi tidak ada waktu lama yang tiba-tiba berubah.
ALTER TABLE "pesanan" ADD COLUMN "waktu_ambil_otomatis" boolean NOT NULL DEFAULT false;
--> statement-breakpoint
ALTER TABLE "pesanan" ADD CONSTRAINT "pesanan_waktu_ambil_otomatis_ada" CHECK (NOT "waktu_ambil_otomatis" OR "waktu_ambil" IS NOT NULL);
--> statement-breakpoint
GRANT UPDATE (waktu_ambil_otomatis) ON pesanan TO bakulanku_app;
