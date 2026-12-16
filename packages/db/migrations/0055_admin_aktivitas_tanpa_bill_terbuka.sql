-- Aktivitas harian platform: bill terbuka (Kasir) belum transaksi, dan bill yang sudah dibayar dihitung pada hari bayarnya.
-- Status dibandingkan sebagai teks: migrasi ini bisa berjalan dalam satu transaksi dengan 0054, dan nilai enum baru belum boleh dipakai di sana.
CREATE OR REPLACE FUNCTION admin_daily_platform_activity(p_from timestamptz, p_to timestamptz)
  RETURNS TABLE (day text, transactions integer, active_stores integer)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT
    to_char((x.at AT TIME ZONE 'Asia/Jakarta')::date, 'YYYY-MM-DD') AS day,
    COUNT(*)::integer AS transactions,
    COUNT(DISTINCT x.toko_id)::integer AS active_stores
  FROM (
    SELECT p.toko_id,
           CASE WHEN p.sumber = 'kasir' THEN COALESCE(p.selesai_pada, p.dibuat_pada) ELSE p.dibuat_pada END AS at
    FROM pesanan p
    WHERE app_is_admin()
      AND p.status::text NOT IN ('dibatalkan', 'bill_terbuka')
  ) x
  WHERE x.at >= p_from AND x.at < p_to
  GROUP BY (x.at AT TIME ZONE 'Asia/Jakarta')::date
  ORDER BY 1
$$;
