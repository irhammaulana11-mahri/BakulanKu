-- No two stalls may carry the same name (PO decision, 14 Des 2026), whatever the case or the spaces. A name taken by another stall is
-- refused when someone signs up, when an application is approved and when a stall renames itself; this index is the last word if two
-- of those happen at the same moment. It stops the migration, with the names, if the data already holds a repeat: those are renamed by
-- hand first.
DO $$
DECLARE dup text;
BEGIN
  SELECT string_agg(DISTINCT lower(regexp_replace(btrim(nama), '\s+', ' ', 'g')), ', ') INTO dup
    FROM toko GROUP BY lower(regexp_replace(btrim(nama), '\s+', ' ', 'g')) HAVING count(*) > 1 LIMIT 1;
  IF dup IS NOT NULL THEN RAISE EXCEPTION 'stores share a name, rename them first: %', dup; END IF;
END $$;
--> statement-breakpoint
CREATE UNIQUE INDEX toko_nama_unik ON toko (lower(regexp_replace(btrim(nama), '\s+', ' ', 'g')));
--> statement-breakpoint
-- Whether a name is already a stall's, ignoring one store (the one being renamed). Answers yes or no and nothing else.
CREATE FUNCTION nama_toko_dipakai(p_nama text, p_kecuali uuid) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT EXISTS (SELECT 1 FROM toko t WHERE lower(regexp_replace(btrim(t.nama), '\s+', ' ', 'g')) = lower(regexp_replace(btrim(p_nama), '\s+', ' ', 'g'))
                   AND (p_kecuali IS NULL OR t.id <> p_kecuali))
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION nama_toko_dipakai(text, uuid) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION nama_toko_dipakai(text, uuid) TO bakulanku_app;
