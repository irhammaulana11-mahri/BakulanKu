-- The daily WhatsApp note about goods that are empty or running low (PO decision, 25 Des 2026). It is off until the owner turns it on in
-- the stall settings. At most one a day per stall, counted in the stall's own time zone, and sent from 08:00 there.
ALTER TABLE toko ADD COLUMN ringkasan_stok_wa boolean NOT NULL DEFAULT false;
--> statement-breakpoint
-- The last stall day the note was tried for (sent or failed: a failure uses up the day, so a broken number is not hammered). Only the
-- worker's function writes it; the owner only changes the switch.
ALTER TABLE toko ADD COLUMN ringkasan_stok_terkirim date;
--> statement-breakpoint
GRANT UPDATE (ringkasan_stok_wa) ON toko TO bakulanku_app;
--> statement-breakpoint
-- Who is due and what to say. A product counts when it is active, its stock is tracked, and the stock is zero or less, or the owner's own
-- minimum is set and the stock is at or under it (the same rule as the product list). `barang` holds the first 10, empty ones first,
-- then by name; the two counts cover them all. The number is the owner's. Only the worker's login (member of bakulanku_worker_fn) may run it.
CREATE FUNCTION stok_menipis_perlu_dikabari(p_sekarang timestamptz)
  RETURNS TABLE (toko_id uuid, nama_toko text, no_wa_pemilik text, hari date, jumlah_habis int, jumlah_menipis int, barang jsonb)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  WITH due AS (
    SELECT k.id, k.nama, (p_sekarang AT TIME ZONE k.zona_waktu)::date AS hari
      FROM toko k
     WHERE k.status = 'aktif' AND k.ringkasan_stok_wa
       AND extract(hour FROM p_sekarang AT TIME ZONE k.zona_waktu) >= 8
       AND (k.ringkasan_stok_terkirim IS NULL OR k.ringkasan_stok_terkirim < (p_sekarang AT TIME ZONE k.zona_waktu)::date)
  ), low AS (
    SELECT d.id AS toko_id, pr.id AS produk_id, pr.nama, pr.satuan, st.stok, st.stok_minimum, (st.stok <= 0) AS habis,
           row_number() OVER (PARTITION BY d.id ORDER BY (st.stok <= 0) DESC, pr.nama, pr.id) AS urut
      FROM due d
      JOIN produk pr ON pr.toko_id = d.id
      JOIN produk_stok st ON st.produk_id = pr.id AND st.toko_id = d.id
     WHERE pr.lacak_stok AND pr.aktif AND (st.stok <= 0 OR (st.stok_minimum > 0 AND st.stok <= st.stok_minimum))
  ), agg AS (
    SELECT l.toko_id,
           count(*) FILTER (WHERE l.habis)::int AS habis,
           count(*) FILTER (WHERE NOT l.habis)::int AS menipis,
           jsonb_agg(jsonb_build_object('nama', l.nama, 'satuan', l.satuan, 'level', CASE WHEN l.habis THEN 'habis' ELSE 'menipis' END,
                                        'stok', trim_scale(l.stok)::text, 'minimum', trim_scale(l.stok_minimum)::text) ORDER BY l.urut)
             FILTER (WHERE l.urut <= 10) AS barang
      FROM low l GROUP BY l.toko_id
  )
  SELECT d.id, d.nama, u.no_wa, d.hari, a.habis, a.menipis, a.barang
    FROM agg a
    JOIN due d ON d.id = a.toko_id
    JOIN anggota_toko m ON m.toko_id = d.id AND m.peran = 'pemilik'
    JOIN pengguna u ON u.id = m.user_id
   ORDER BY d.id
   LIMIT 500
$$;
--> statement-breakpoint
-- Records that the day's note was tried. Repeating it, or an earlier day, changes nothing.
CREATE FUNCTION tandai_ringkasan_stok(p_toko uuid, p_hari date) RETURNS void
  LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$
  UPDATE toko SET ringkasan_stok_terkirim = p_hari
   WHERE id = p_toko AND (ringkasan_stok_terkirim IS NULL OR ringkasan_stok_terkirim < p_hari)
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION stok_menipis_perlu_dikabari(timestamptz), tandai_ringkasan_stok(uuid, date) FROM PUBLIC, bakulanku_app;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION stok_menipis_perlu_dikabari(timestamptz), tandai_ringkasan_stok(uuid, date) TO bakulanku_worker_fn;
