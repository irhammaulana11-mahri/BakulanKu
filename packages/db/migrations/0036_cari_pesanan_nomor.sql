-- "Cari pesanan saya": after a WhatsApp code proved the number, the orders of that number that are still running, at every store.
-- Only what the buyer needs to open each link; add-ons and finished orders are left out. The code is checked by the API, not here:
-- this function must only be called after that check, and cannot be reached by anyone but the application role.
CREATE FUNCTION cari_pesanan_nomor(p_hp text)
RETURNS TABLE (id uuid, toko_id uuid, idempotency_key text, token_lacak_hash text, kode text, nama_toko text, status status_pesanan, total bigint, dibuat_pada timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT p.id, p.toko_id, p.idempotency_key, p.token_lacak_hash, p.kode_pesanan, t.nama, p.status,
         coalesce(p.total_final, p.total_perkiraan), p.dibuat_pada
    FROM pesanan p JOIN toko t ON t.id = p.toko_id
   WHERE p.no_wa_pembeli = p_hp AND p.sumber <> 'kasir' AND p.induk_pesanan_id IS NULL AND p.status NOT IN ('selesai', 'dibatalkan')
   ORDER BY p.dibuat_pada DESC
   LIMIT 10;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION cari_pesanan_nomor(text) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION cari_pesanan_nomor(text) TO bakulanku_app;
