-- "Cari pesanan saya" (keputusan PO, 27 Des 2026, pilihan 1): after a WhatsApp code proved the number, the buyer sees the orders that are
-- still running and the finished or cancelled ones of the last 30 days, with the store's slug so the list can offer "Pesan lagi".
-- Running orders come first, then the newest. Add-ons and Kasir sales stay out. As before, the code is checked by the API, not here:
-- this function must only be called after that check, and cannot be reached by anyone but the application role.
DROP FUNCTION cari_pesanan_nomor(text);
--> statement-breakpoint
CREATE FUNCTION cari_pesanan_nomor(p_hp text)
RETURNS TABLE (id uuid, toko_id uuid, idempotency_key text, token_lacak_hash text, kode text, nama_toko text, slug_toko text, status status_pesanan, total bigint, dibuat_pada timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT p.id, p.toko_id, p.idempotency_key, p.token_lacak_hash, p.kode_pesanan, t.nama, t.slug, p.status,
         coalesce(p.total_final, p.total_perkiraan), p.dibuat_pada
    FROM pesanan p JOIN toko t ON t.id = p.toko_id
   WHERE p.no_wa_pembeli = p_hp AND p.sumber <> 'kasir' AND p.induk_pesanan_id IS NULL
     AND (p.status NOT IN ('selesai', 'dibatalkan') OR p.dibuat_pada >= now() - interval '30 days')
   ORDER BY (p.status IN ('selesai', 'dibatalkan')), p.dibuat_pada DESC
   LIMIT 30;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION cari_pesanan_nomor(text) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION cari_pesanan_nomor(text) TO bakulanku_app;
