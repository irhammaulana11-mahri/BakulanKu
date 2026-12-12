-- Finding a stall by name, market or what it sells (PO decision, 13 Des 2026). A store shows in the public search unless its owner
-- turns that off; it can always be opened by its link.
CREATE EXTENSION IF NOT EXISTS pg_trgm;
--> statement-breakpoint
ALTER TABLE toko ADD COLUMN tampil_di_pencarian boolean NOT NULL DEFAULT true;
--> statement-breakpoint
GRANT UPDATE (tampil_di_pencarian) ON toko TO bakulanku_app;
--> statement-breakpoint
CREATE INDEX toko_nama_trgm ON toko USING gin (lower(nama) gin_trgm_ops);
--> statement-breakpoint
-- Only what a buyer may see: no phone number, nothing about money. Tobacco categories are never named (rule 15), and a category is
-- named only when the store has something to buy in it. Every word typed must be found in the name, stall, market, city or those
-- categories; a name close to what was typed also counts, so a typo still finds it.
CREATE FUNCTION cari_lapak(p_q text, p_pasar uuid, p_batas int, p_mulai int)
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
   WHERE t.status = 'aktif' AND t.tampil_di_pencarian AND (p_pasar IS NULL OR t.pasar_id = p_pasar)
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
--> statement-breakpoint
REVOKE ALL ON FUNCTION cari_lapak(text, uuid, int, int) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION cari_lapak(text, uuid, int, int) TO bakulanku_app;
