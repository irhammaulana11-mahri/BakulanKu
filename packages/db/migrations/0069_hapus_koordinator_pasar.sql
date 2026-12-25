-- Keputusan PO, 25 Des 2026: peran koordinator pasar dihapus dari produk (halamannya sudah dihapus; tidak pernah ada kode yang mengisi kolom ini).
-- Kolom pasar.koordinator_user_id ikut dihapus bersama kunci asing dan izin UPDATE kolomnya.
-- Pengaman: bila ada pasar yang ternyata masih punya koordinator, migrasi berhenti supaya tidak ada data yang hilang diam-diam.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pasar WHERE koordinator_user_id IS NOT NULL) THEN
    RAISE EXCEPTION 'pasar.koordinator_user_id masih terisi; periksa dulu sebelum kolom ini dihapus';
  END IF;
END $$;
--> statement-breakpoint
ALTER TABLE pasar DROP COLUMN koordinator_user_id;
