-- Rating toko oleh pembeli (keputusan PO, 16 Des 2026): satu rating per pesanan yang sudah "selesai", baik pembeli
-- yang login maupun yang hanya punya link lacak (tanpa akun). Publik melihat rata-rata & jumlah dihitung per nomor
-- WhatsApp BERBEDA yang menyelesaikan transaksi (bukan per rating), supaya pembeli yang pesan & rating berkali-kali
-- tidak menggandakan bobotnya. Hanya admin platform yang bisa menghapus rating/komentar (moderasi, wajib alasan).
CREATE TABLE ulasan_toko (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  toko_id uuid NOT NULL REFERENCES toko(id),
  pesanan_id uuid NOT NULL UNIQUE,
  rating smallint NOT NULL,
  komentar text,
  dibuat_pada timestamptz NOT NULL DEFAULT now(),
  diperbarui_pada timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ulasan_pesanan_fk FOREIGN KEY (pesanan_id, toko_id) REFERENCES pesanan(id, toko_id),
  CONSTRAINT ulasan_rating_valid CHECK (rating BETWEEN 1 AND 5)
);
--> statement-breakpoint
CREATE INDEX ulasan_toko_idx ON ulasan_toko (toko_id);
--> statement-breakpoint
ALTER TABLE ulasan_toko ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
-- Staf/admin selalu lihat (termasuk toko nonaktif); publik hanya kalau tokonya aktif (pola sama seperti `produk`).
CREATE POLICY baca ON ulasan_toko FOR SELECT USING (
  app_is_staff(toko_id) OR app_is_admin() OR EXISTS (SELECT 1 FROM toko t WHERE t.id = ulasan_toko.toko_id AND t.status = 'aktif'));
--> statement-breakpoint
-- Hanya pesanan "selesai" milik pemanggil (lewat sesi login ATAU token lacak), sama seperti RLS SELECT pada pesanan sendiri.
CREATE POLICY buat ON ulasan_toko FOR INSERT WITH CHECK (EXISTS (
  SELECT 1 FROM pesanan p WHERE p.id = ulasan_toko.pesanan_id AND p.toko_id = ulasan_toko.toko_id AND p.status = 'selesai'
    AND (p.pembeli_user_id = app_user_id() OR p.token_lacak_hash = app_setting('token_lacak_hash'))));
--> statement-breakpoint
-- Mengubah rating/komentar sendiri, kapan saja setelah itu (pesanan_id/toko_id tidak pernah berubah pada UPDATE).
CREATE POLICY ubah ON ulasan_toko FOR UPDATE USING (EXISTS (
  SELECT 1 FROM pesanan p WHERE p.id = ulasan_toko.pesanan_id AND p.toko_id = ulasan_toko.toko_id
    AND (p.pembeli_user_id = app_user_id() OR p.token_lacak_hash = app_setting('token_lacak_hash'))));
--> statement-breakpoint
-- Admin platform saja yang boleh menghapus (moderasi); alasan & audit ditulis oleh pemanggil (handler API).
CREATE POLICY hapus ON ulasan_toko FOR DELETE USING (app_is_admin());
--> statement-breakpoint
GRANT SELECT, INSERT, DELETE ON ulasan_toko TO bakulanku_app;
--> statement-breakpoint
GRANT UPDATE (rating, komentar, diperbarui_pada) ON ulasan_toko TO bakulanku_app;
--> statement-breakpoint
-- Ringkasan publik: satu rating per pesanan, tapi rata-rata & jumlah dihitung per nomor WhatsApp berbeda (keputusan
-- PO) — kumpulkan dulu rata-rata tiap nomor, baru dirata-ratakan lintas nomor, supaya pembeli yang pesan & rating
-- berkali-kali tidak menggandakan bobotnya. SECURITY DEFINER karena pemanggil publik anonim tidak boleh membaca
-- `no_wa_pembeli` lewat RLS `pesanan` miliknya sendiri; hanya angka agregat yang keluar dari fungsi ini.
CREATE FUNCTION ringkasan_ulasan_toko(p_toko uuid) RETURNS TABLE (rata numeric, jumlah int)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  WITH per_hp AS (
    SELECT p.no_wa_pembeli AS hp, avg(u.rating) AS rata_hp
    FROM ulasan_toko u JOIN pesanan p ON p.id = u.pesanan_id
    WHERE u.toko_id = p_toko
    GROUP BY p.no_wa_pembeli
  )
  SELECT round(avg(rata_hp), 1), count(*)::int FROM per_hp
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION ringkasan_ulasan_toko(uuid) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION ringkasan_ulasan_toko(uuid) TO bakulanku_app;
--> statement-breakpoint
-- Daftar ulasan publik: butuh nama pembeli dari `pesanan`, yang RLS-nya menyembunyikannya dari pemanggil publik
-- anonim (bukan pemilik pesanan). SECURITY DEFINER hanya untuk baca nama; tidak ada nomor HP yang keluar, dan
-- hanya toko aktif yang terlihat (sama seperti kebijakan baca `ulasan_toko` sendiri).
CREATE FUNCTION ulasan_toko_publik(p_toko uuid, p_batas int, p_mulai int)
RETURNS TABLE (id uuid, rating smallint, komentar text, nama_pembeli text, dibuat_pada timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT u.id, u.rating, u.komentar, p.nama_pembeli, u.dibuat_pada
  FROM ulasan_toko u JOIN pesanan p ON p.id = u.pesanan_id
  WHERE u.toko_id = p_toko AND EXISTS (SELECT 1 FROM toko t WHERE t.id = p_toko AND t.status = 'aktif')
  ORDER BY u.dibuat_pada DESC, u.id DESC
  LIMIT greatest(p_batas, 0) OFFSET greatest(p_mulai, 0)
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION ulasan_toko_publik(uuid, int, int) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION ulasan_toko_publik(uuid, int, int) TO bakulanku_app;
--> statement-breakpoint
-- Daftar ulasan untuk moderasi admin: butuh nama + nomor HP dari `pesanan` (disamarkan oleh API, bukan di sini),
-- yang RLS-nya juga menyembunyikannya dari admin tanpa `akses_support` aktif. Otorisasi diperiksa dua kali: di
-- sini (app_is_staff/app_is_admin) dan lagi oleh rute admin itu sendiri.
CREATE FUNCTION ulasan_toko_admin(p_toko uuid, p_batas int, p_mulai int)
RETURNS TABLE (id uuid, rating smallint, komentar text, pesanan_id uuid, nama_pembeli text, no_wa_pembeli text, dibuat_pada timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT u.id, u.rating, u.komentar, u.pesanan_id, p.nama_pembeli, p.no_wa_pembeli, u.dibuat_pada
  FROM ulasan_toko u JOIN pesanan p ON p.id = u.pesanan_id
  WHERE u.toko_id = p_toko AND (app_is_staff(p_toko) OR app_is_admin())
  ORDER BY u.dibuat_pada DESC, u.id DESC
  LIMIT greatest(p_batas, 0) OFFSET greatest(p_mulai, 0)
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION ulasan_toko_admin(uuid, int, int) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION ulasan_toko_admin(uuid, int, int) TO bakulanku_app;
--> statement-breakpoint
-- "Cari lapak" juga membawa ringkasan rating untuk tiap hasil; urutan pencarian tidak berubah.
DROP FUNCTION cari_lapak(text, uuid, int, int, timestamptz);
--> statement-breakpoint
CREATE FUNCTION cari_lapak(p_q text, p_pasar uuid, p_batas int, p_mulai int, p_sekarang timestamptz DEFAULT now())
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
   WHERE t.status = 'aktif' AND t.tampil_di_pencarian AND toko_terpercaya(t.id) AND (p_pasar IS NULL OR t.pasar_id = p_pasar)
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
REVOKE ALL ON FUNCTION cari_lapak(text, uuid, int, int, timestamptz) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION cari_lapak(text, uuid, int, int, timestamptz) TO bakulanku_app;
