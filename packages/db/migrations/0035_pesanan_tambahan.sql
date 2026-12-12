-- An add-on order: a buyer adds goods to an order that is not ready yet. It is a new order (own total, stock and pickup code)
-- linked to the first one (PO decision, 12 Des 2026, docs/ORDER-SAFETY-PLAN.md).
ALTER TABLE pesanan ADD COLUMN induk_pesanan_id uuid;
--> statement-breakpoint
ALTER TABLE pesanan ADD CONSTRAINT pesanan_induk_fk FOREIGN KEY (induk_pesanan_id, toko_id) REFERENCES pesanan (id, toko_id);
--> statement-breakpoint
ALTER TABLE pesanan ADD CONSTRAINT pesanan_induk_bukan_sendiri CHECK (induk_pesanan_id IS NULL OR induk_pesanan_id <> id);
--> statement-breakpoint
CREATE INDEX pesanan_induk_idx ON pesanan (induk_pesanan_id) WHERE induk_pesanan_id IS NOT NULL;
--> statement-breakpoint
-- Whatever the insert says: an add-on is of the same store and number, joins an order that is not an add-on itself and is not
-- ready yet, there are at most 3 per order, and the number is confirmed when the first order's was.
CREATE FUNCTION pesanan_tambahan_jaga() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_induk pesanan%ROWTYPE;
BEGIN
  IF NEW.induk_pesanan_id IS NULL THEN RETURN NEW; END IF;
  SELECT * INTO v_induk FROM pesanan WHERE id = NEW.induk_pesanan_id AND toko_id = NEW.toko_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'order not found'; END IF;
  IF v_induk.induk_pesanan_id IS NOT NULL OR v_induk.sumber = 'kasir' OR v_induk.no_wa_pembeli <> NEW.no_wa_pembeli THEN
    RAISE EXCEPTION 'this order cannot take an add-on' USING ERRCODE = 'check_violation';
  END IF;
  IF v_induk.status NOT IN ('baru', 'konfirmasi_harga', 'menunggu_bayar', 'bayar_saat_ambil', 'disiapkan') THEN
    RAISE EXCEPTION 'order is too far along for an add-on' USING ERRCODE = 'check_violation';
  END IF;
  IF (SELECT count(*) FROM pesanan WHERE induk_pesanan_id = NEW.induk_pesanan_id) >= 3 THEN
    RAISE EXCEPTION 'too many add-ons' USING ERRCODE = 'check_violation';
  END IF;
  NEW.nomor_dikonfirmasi_pada := v_induk.nomor_dikonfirmasi_pada;
  RETURN NEW;
END $$;
--> statement-breakpoint
-- Named so that it runs after `pesanan_nomor_awal` (triggers of one kind run in name order) and takes over the confirmation.
CREATE TRIGGER pesanan_z_tambahan_jaga BEFORE INSERT ON pesanan FOR EACH ROW EXECUTE FUNCTION pesanan_tambahan_jaga();
--> statement-breakpoint
-- Who may add to this order: whoever holds its link. The first order and its add-ons, as the buyer sees them.
CREATE FUNCTION tautan_pesanan(p_pesanan uuid) RETURNS TABLE (arah text, id uuid, kode text, status status_pesanan, total bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT 'induk', i.id, i.kode_pesanan, i.status, coalesce(i.total_final, i.total_perkiraan)
    FROM pesanan p JOIN pesanan i ON i.id = p.induk_pesanan_id
   WHERE p.id = p_pesanan AND (p.token_lacak_hash = app_setting('token_lacak_hash') OR p.pembeli_user_id = app_user_id())
  UNION ALL
  SELECT 'tambahan', t.id, t.kode_pesanan, t.status, coalesce(t.total_final, t.total_perkiraan)
    FROM pesanan p JOIN pesanan t ON t.induk_pesanan_id = p.id
   WHERE p.id = p_pesanan AND (p.token_lacak_hash = app_setting('token_lacak_hash') OR p.pembeli_user_id = app_user_id())
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION tautan_pesanan(uuid) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION tautan_pesanan(uuid) TO bakulanku_app;
--> statement-breakpoint
-- Add-ons are not counted among a number's open orders: they belong to one that is.
CREATE OR REPLACE FUNCTION batas_pesanan_nomor(p_toko uuid, p_hp text, p_maks_terbuka int, p_maks_tidak_diambil int, p_hari int, p_sekarang timestamptz)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT CASE
    WHEN EXISTS (SELECT 1 FROM nomor_diblokir b WHERE b.toko_id = p_toko AND b.no_wa = p_hp) THEN 'diblokir'
    WHEN (SELECT count(*) FROM pesanan p WHERE p.toko_id = p_toko AND p.no_wa_pembeli = p_hp AND p.sumber <> 'kasir'
            AND p.induk_pesanan_id IS NULL AND p.status NOT IN ('selesai', 'dibatalkan')) >= p_maks_terbuka THEN 'terlalu_banyak_terbuka'
    WHEN (SELECT count(*) FROM pesanan p WHERE p.toko_id = p_toko AND p.no_wa_pembeli = p_hp AND p.tidak_diambil
            AND p.diperbarui_pada >= p_sekarang - make_interval(days => p_hari)) >= p_maks_tidak_diambil THEN 'wajib_bayar_di_muka'
  END
$$;
