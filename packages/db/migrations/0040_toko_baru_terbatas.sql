-- A new store is not yet vouched for (PO decision, 13 Des 2026). Until one real order from a buyer other than its own people was handed
-- over, it is left out of the public search and cannot take a prepayment. It can still be opened by its link, take payment at pickup,
-- and sell at the till. A till sale does not count (the store rings it up itself), and neither does an order from its own number or
-- the number of anyone who works there.
CREATE FUNCTION toko_terpercaya(p_toko uuid) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1 FROM pesanan p JOIN toko t ON t.id = p.toko_id
     WHERE p.toko_id = p_toko AND p.status = 'selesai' AND p.sumber <> 'kasir'
       AND p.no_wa_pembeli <> t.no_wa
       AND NOT EXISTS (SELECT 1 FROM anggota_toko a JOIN pengguna u ON u.id = a.user_id
                        WHERE a.toko_id = p.toko_id AND u.no_wa = p.no_wa_pembeli))
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION toko_terpercaya(uuid) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION toko_terpercaya(uuid) TO bakulanku_app;
--> statement-breakpoint
-- Prepayment needs a store that is vouched for, besides an account to pay into.
CREATE OR REPLACE FUNCTION toko_bisa_bayar_di_muka(p_toko uuid) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT EXISTS (SELECT 1 FROM toko t WHERE t.id = p_toko AND t.status = 'aktif')
     AND (EXISTS (SELECT 1 FROM qris_toko q WHERE q.toko_id = p_toko) OR EXISTS (SELECT 1 FROM rekening_toko r WHERE r.toko_id = p_toko))
     AND toko_terpercaya(p_toko)
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION cari_lapak(p_q text, p_pasar uuid, p_batas int, p_mulai int)
RETURNS TABLE (id uuid, slug text, nama text, los text, nama_pasar text, kota text, jam_buka jsonb, zona_waktu text,
               terima_pesanan_online boolean, kategori text[])
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  WITH q AS (SELECT lower(btrim(coalesce(p_q, ''))) AS teks),
  isi AS (
    SELECT t.*, m.nama AS nama_pasar, m.kota,
      coalesce((SELECT array_agg(k.nama ORDER BY k.urutan) FROM (
        SELECT k.nama, k.urutan FROM kategori k
         WHERE k.toko_id = t.id AND NOT k.tembakau
           AND EXISTS (SELECT 1 FROM produk pr WHERE pr.kategori_id = k.id AND pr.toko_id = t.id AND pr.aktif AND NOT pr.tembakau)
         ORDER BY k.urutan LIMIT 3) k), ARRAY[]::text[]) AS kategori
    FROM toko t LEFT JOIN pasar m ON m.id = t.pasar_id
   WHERE t.status = 'aktif' AND t.tampil_di_pencarian AND toko_terpercaya(t.id) AND (p_pasar IS NULL OR t.pasar_id = p_pasar)
  )
  SELECT i.id, i.slug, i.nama, i.los, i.nama_pasar, i.kota, i.jam_buka, i.zona_waktu, i.terima_pesanan_online, i.kategori
    FROM isi i, q
   WHERE q.teks = '' OR similarity(lower(i.nama), q.teks) > 0.3 OR NOT EXISTS (
      SELECT 1 FROM unnest(string_to_array(regexp_replace(q.teks, '\s+', ' ', 'g'), ' ')) AS kata
       WHERE kata <> '' AND NOT (concat_ws(' ', lower(i.nama), lower(i.los), lower(i.nama_pasar), lower(i.kota), lower(array_to_string(i.kategori, ' ')))
              LIKE '%' || replace(replace(replace(kata, '\', '\\'), '%', '\%'), '_', '\_') || '%'))
   ORDER BY (CASE WHEN q.teks <> '' AND lower(i.nama) LIKE '%' || replace(replace(replace(q.teks, '\', '\\'), '%', '\%'), '_', '\_') || '%' THEN 0 ELSE 1 END),
            similarity(lower(i.nama), q.teks) DESC, i.nama, i.id
   LIMIT least(greatest(p_batas, 1), 31) OFFSET greatest(p_mulai, 0)
$$;
