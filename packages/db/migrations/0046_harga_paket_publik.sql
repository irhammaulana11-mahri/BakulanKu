-- Plan prices are public information (the landing page and the help page show them), but the table is for admins only (RLS).
-- This function gives the public the three columns and nothing else: no editor, no timestamps.
CREATE FUNCTION harga_paket_publik()
  RETURNS TABLE (paket text, siklus text, harga bigint)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT h.paket::text, h.siklus::text, h.harga FROM harga_paket h ORDER BY h.paket, h.siklus
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION harga_paket_publik() FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION harga_paket_publik() TO bakulanku_app;
