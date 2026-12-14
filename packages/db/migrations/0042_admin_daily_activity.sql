-- Aggregate-only daily platform activity for the admin dashboard (no store money, no buyer/order details).
-- Guarded by app_is_admin() so only an authenticated platform admin session can read counts.
CREATE FUNCTION admin_daily_platform_activity(p_from timestamptz, p_to timestamptz)
  RETURNS TABLE (day text, transactions integer, active_stores integer)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT
    to_char((p.dibuat_pada AT TIME ZONE 'Asia/Jakarta')::date, 'YYYY-MM-DD') AS day,
    COUNT(*)::integer AS transactions,
    COUNT(DISTINCT p.toko_id)::integer AS active_stores
  FROM pesanan p
  WHERE app_is_admin()
    AND p.dibuat_pada >= p_from
    AND p.dibuat_pada < p_to
    AND p.status <> 'dibatalkan'
  GROUP BY (p.dibuat_pada AT TIME ZONE 'Asia/Jakarta')::date
  ORDER BY 1
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION admin_daily_platform_activity(timestamptz, timestamptz) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION admin_daily_platform_activity(timestamptz, timestamptz) TO bakulanku_app;
