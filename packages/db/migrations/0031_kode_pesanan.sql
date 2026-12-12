-- A short code per order for the buyer to follow it ("Lacak pesanan"): BK- and six characters, no 0/O/1/I/L. Made here so every
-- insert gets one. The buyer needs the code AND the number that ordered, so the code alone gives nothing away.
CREATE FUNCTION buat_kode_pesanan() RETURNS text LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_huruf constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  v_bytes bytea;
  v_kode text;
  v_i int;
BEGIN
  LOOP
    -- gen_random_uuid() is random from the operating system; the code is not a secret on its own, but it should not be guessable by pattern.
    v_bytes := decode(replace(gen_random_uuid()::text, '-', ''), 'hex');
    v_kode := 'BK-';
    FOR v_i IN 0..5 LOOP
      v_kode := v_kode || substr(v_huruf, 1 + (get_byte(v_bytes, v_i) % length(v_huruf)), 1);
    END LOOP;
    -- Checked against every order, whoever asks: the caller's own row-level view would hide the others.
    EXIT WHEN NOT EXISTS (SELECT 1 FROM pesanan WHERE kode_pesanan = v_kode);
  END LOOP;
  RETURN v_kode;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION buat_kode_pesanan() FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION buat_kode_pesanan() TO bakulanku_app;
--> statement-breakpoint
ALTER TABLE pesanan ADD COLUMN kode_pesanan text;
--> statement-breakpoint
-- Old orders get a code too, so a buyer can follow one made before this change. One call per row, so they all differ.
UPDATE pesanan SET kode_pesanan = buat_kode_pesanan();
--> statement-breakpoint
ALTER TABLE pesanan ALTER COLUMN kode_pesanan SET DEFAULT buat_kode_pesanan();
--> statement-breakpoint
ALTER TABLE pesanan ALTER COLUMN kode_pesanan SET NOT NULL;
--> statement-breakpoint
ALTER TABLE pesanan ADD CONSTRAINT pesanan_kode UNIQUE (kode_pesanan);
--> statement-breakpoint
ALTER TABLE pesanan ADD CONSTRAINT kode_pesanan_bentuk CHECK (kode_pesanan ~ '^BK-[A-HJ-KM-NP-Z2-9]{6}$');
--> statement-breakpoint
-- The lookup for a buyer who is not logged in: the order of that code and that number, and nothing else. Never a list.
-- Sales at the stall have no buyer number ('-') and are not found.
CREATE FUNCTION cari_pesanan_kode(p_kode text, p_hp text)
RETURNS TABLE (id uuid, toko_id uuid, idempotency_key text, token_lacak_hash text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT p.id, p.toko_id, p.idempotency_key, p.token_lacak_hash
    FROM pesanan p
   WHERE p.kode_pesanan = upper(btrim(p_kode)) AND p.no_wa_pembeli = p_hp AND p.sumber <> 'kasir'
   LIMIT 1;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION cari_pesanan_kode(text, text) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION cari_pesanan_kode(text, text) TO bakulanku_app;
