-- T17: buyers (anonymous context) may ask only whether a store can take one more online order.
-- The limits come from packages/shared (the single source of plan rules); NULL means unlimited.
-- VOLATILE on purpose: when a limit applies it takes a per-store lock held until the caller's
-- transaction ends, so check + insert in one transaction cannot overshoot the last place.
CREATE FUNCTION toko_bisa_terima_pesanan(
  p_toko uuid, p_sekarang timestamptz, p_batas_pemula int, p_batas_pedagang int, p_batas_juragan int
) RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_zona text;
  v_paket text;
  v_batas int;
  v_awal timestamptz;
  v_akhir timestamptz;
BEGIN
  SELECT t.zona_waktu,
         -- Mirrors effectivePlan(): a running trial lifts Pemula to Pedagang.
         CASE WHEN coalesce(l.paket::text, 'pemula') = 'pemula' AND l.uji_coba_sampai > p_sekarang
              THEN 'pedagang' ELSE coalesce(l.paket::text, 'pemula') END
    INTO v_zona, v_paket
    FROM toko t LEFT JOIN langganan l ON l.toko_id = t.id
   WHERE t.id = p_toko AND t.status = 'aktif';
  IF NOT FOUND THEN RETURN false; END IF;

  v_batas := CASE v_paket WHEN 'pemula' THEN p_batas_pemula WHEN 'pedagang' THEN p_batas_pedagang
                          ELSE p_batas_juragan END;
  IF v_batas IS NULL THEN RETURN true; END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('pesanan:' || p_toko::text, 0));
  v_awal := date_trunc('month', p_sekarang AT TIME ZONE v_zona) AT TIME ZONE v_zona;
  v_akhir := (date_trunc('month', p_sekarang AT TIME ZONE v_zona) + interval '1 month') AT TIME ZONE v_zona;
  RETURN (SELECT count(*) FROM pesanan
           WHERE toko_id = p_toko AND sumber <> 'kasir' AND status <> 'dibatalkan'
             AND dibuat_pada >= v_awal AND dibuat_pada < v_akhir) < v_batas;
END $$;

REVOKE ALL ON FUNCTION toko_bisa_terima_pesanan(uuid, timestamptz, int, int, int) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION toko_bisa_terima_pesanan(uuid, timestamptz, int, int, int) TO bakulanku_app;
