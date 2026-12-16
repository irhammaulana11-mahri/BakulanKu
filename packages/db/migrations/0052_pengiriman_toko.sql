ALTER TABLE toko
  ADD COLUMN bisa_kirim boolean NOT NULL DEFAULT false,
  ADD COLUMN radius_kirim_km numeric(5, 2),
  ADD COLUMN biaya_kirim bigint NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE pesanan
  ADD COLUMN metode_kirim text NOT NULL DEFAULT 'ambil_sendiri' CHECK (metode_kirim IN ('ambil_sendiri', 'kirim')),
  ADD COLUMN alamat_kirim text,
  ADD COLUMN lintang_kirim numeric(9, 6),
  ADD COLUMN bujur_kirim numeric(9, 6),
  ADD COLUMN jarak_kirim_km numeric(6, 2),
  ADD COLUMN biaya_kirim bigint NOT NULL DEFAULT 0;
--> statement-breakpoint
GRANT UPDATE (bisa_kirim, radius_kirim_km, biaya_kirim) ON toko TO bakulanku_app;
--> statement-breakpoint
CREATE FUNCTION riwayat_selesai_pembeli(p_toko uuid, p_no_wa text) RETURNS int
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT count(*)::int FROM pesanan
   WHERE toko_id = p_toko AND no_wa_pembeli = p_no_wa AND status = 'selesai' AND sumber <> 'kasir'
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION riwayat_selesai_pembeli(uuid, text) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION riwayat_selesai_pembeli(uuid, text) TO bakulanku_app;
