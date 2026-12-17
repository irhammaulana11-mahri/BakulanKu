-- Keputusan PO, 18 Des 2026: peta memuat toko dalam radius tertentu dari pembeli. Tiga parameter baru bernilai bawaan NULL,
-- jadi pemanggil lama (lima argumen) tetap jalan. Tanda tangan berubah, jadi fungsi dibuat ulang dan hak aksesnya diberikan lagi.
DROP FUNCTION cari_lapak(text, uuid, int, int, timestamptz);
--> statement-breakpoint
CREATE FUNCTION cari_lapak(p_q text, p_pasar uuid, p_batas int, p_mulai int, p_sekarang timestamptz DEFAULT now(),
                           p_lintang float8 DEFAULT NULL, p_bujur float8 DEFAULT NULL, p_radius_km float8 DEFAULT NULL)
RETURNS TABLE (id uuid, slug text, nama text, los text, nama_pasar text, kota text, jam_buka jsonb, zona_waktu text,
               terima_pesanan_online boolean, kategori text[], rating_rata numeric, jumlah_rating int)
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
     -- Jarak garis lurus (haversine). Hanya dipakai bila titik pembeli dan radius lengkap; toko tanpa titik tidak ikut.
     AND (p_lintang IS NULL OR p_bujur IS NULL OR p_radius_km IS NULL OR 2 * 6371 * asin(least(1.0, sqrt(
           power(sin(radians(t.lintang::float8 - p_lintang) / 2), 2)
           + cos(radians(p_lintang)) * cos(radians(t.lintang::float8)) * power(sin(radians(t.bujur::float8 - p_bujur) / 2), 2)))) <= p_radius_km)
  )
  SELECT i.id, i.slug, i.nama, i.los, i.nama_pasar, i.kota, i.jam_buka, i.zona_waktu, i.terima_pesanan_online, i.kategori,
         r.rata, r.jumlah
    FROM isi i, q
    CROSS JOIN LATERAL ringkasan_ulasan_toko(i.id) r
   WHERE q.teks = '' OR similarity(lower(i.nama), q.teks) > 0.3 OR NOT EXISTS (
      SELECT 1 FROM unnest(string_to_array(regexp_replace(q.teks, '\s+', ' ', 'g'), ' ')) AS kata
       WHERE kata <> '' AND NOT (concat_ws(' ', lower(i.nama), lower(i.los), lower(i.nama_pasar), lower(i.kota), lower(array_to_string(i.kategori, ' ')))
              LIKE '%' || replace(replace(replace(kata, '\', '\\'), '%', '\%'), '_', '\_') || '%'))
   ORDER BY (CASE WHEN q.teks <> '' AND lower(i.nama) LIKE '%' || replace(replace(replace(q.teks, '\', '\\'), '%', '\%'), '_', '\_') || '%' THEN 0 ELSE 1 END),
            -- Open now first, then stalls that gave no hours, then the ones that are closed.
            (CASE WHEN i.jam_buka IS NULL THEN 1
                  WHEN (i.jam_buka->'days') @> to_jsonb(extract(isodow FROM (p_sekarang AT TIME ZONE i.zona_waktu))::int)
                   AND to_char(p_sekarang AT TIME ZONE i.zona_waktu, 'HH24:MI') >= (i.jam_buka->>'open')
                   AND to_char(p_sekarang AT TIME ZONE i.zona_waktu, 'HH24:MI') < (i.jam_buka->>'close') THEN 0
                  ELSE 2 END),
            similarity(lower(i.nama), q.teks) DESC, i.nama, i.id
   LIMIT least(greatest(p_batas, 1), 31) OFFSET greatest(p_mulai, 0)
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION cari_lapak(text, uuid, int, int, timestamptz, float8, float8, float8) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION cari_lapak(text, uuid, int, int, timestamptz, float8, float8, float8) TO bakulanku_app;
