-- Keputusan PO, 25 Des 2026 (docs/superpowers/plans/2026-12-25-sesi-perangkat.md, Tahap 1): sesi mengingat perangkat yang membuatnya
-- dan alasan ia berakhir. Belum ada perilaku yang berubah; kolom diisi mulai tahap berikutnya.
-- perangkat_hash: HMAC dari id perangkat (cookie __Host-bk_device); id mentah dan alamat IP tidak pernah disimpan.
-- perangkat_label: label singkat seperti "Chrome di Android", bukan User-Agent mentah.
ALTER TABLE sesi ADD COLUMN perangkat_hash text;
--> statement-breakpoint
ALTER TABLE sesi ADD COLUMN perangkat_label text;
--> statement-breakpoint
ALTER TABLE sesi ADD COLUMN dicabut_alasan text;
--> statement-breakpoint
ALTER TABLE sesi ADD CONSTRAINT sesi_perangkat_label CHECK (perangkat_label IS NULL OR char_length(perangkat_label) <= 60);
--> statement-breakpoint
ALTER TABLE sesi ADD CONSTRAINT sesi_dicabut_alasan
  CHECK (dicabut_alasan IS NULL OR dicabut_alasan IN ('keluar', 'semua_perangkat', 'perangkat_baru', 'diakhiri_pengguna', 'perubahan_sensitif'));
--> statement-breakpoint
ALTER TABLE sesi ADD CONSTRAINT sesi_alasan_ada_pencabutan CHECK (dicabut_alasan IS NULL OR dicabut_pada IS NOT NULL);
--> statement-breakpoint
CREATE INDEX sesi_user_perangkat_idx ON sesi (user_id, perangkat_hash);
--> statement-breakpoint
-- Hanya alasan berakhirnya yang boleh ditulis sesudah sesi dibuat; perangkat_hash dan perangkat_label hanya saat INSERT.
GRANT UPDATE (dicabut_alasan) ON sesi TO bakulanku_app;
