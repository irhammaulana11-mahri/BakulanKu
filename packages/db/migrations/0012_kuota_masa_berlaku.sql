-- W-07d stage 2 (approved by the PO, 9 Dec 2026): the order quota follows the same plan rule as `effectivePlan()` in
-- packages/shared. A paid plan whose period ended more than ten days ago counts as Pemula; a trial still running lifts a
-- Pemula store to Pedagang, the lowered ones included. Same signature, so the grant to bakulanku_app stays.
-- The ten days are PLAN_GRACE_DAYS in packages/shared; packages/db/test/plan-expiry.test.ts compares the two over a table of cases.
CREATE OR REPLACE FUNCTION toko_bisa_terima_pesanan(
  p_toko uuid, p_sekarang timestamptz, p_batas_pemula int, p_batas_pedagang int, p_batas_juragan int
) RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_zona text;
  v_paket text;
  v_uji_coba timestamptz;
  v_berakhir timestamptz;
  v_batas int;
  v_awal timestamptz;
  v_akhir timestamptz;
BEGIN
  SELECT t.zona_waktu, coalesce(l.paket::text, 'pemula'), l.uji_coba_sampai, l.periode_berakhir
    INTO v_zona, v_paket, v_uji_coba, v_berakhir
    FROM toko t LEFT JOIN langganan l ON l.toko_id = t.id
   WHERE t.id = p_toko AND t.status = 'aktif';
  IF NOT FOUND THEN RETURN false; END IF;

  -- Mirrors effectivePlan(): first the paid period (with ten days of grace), then the trial. The grace is 240 hours, not
  -- '10 days': a day interval would follow the session time zone across a clock change, and the TypeScript side adds exactly 240 hours.
  IF v_paket <> 'pemula' AND v_berakhir IS NOT NULL AND p_sekarang >= v_berakhir + interval '240 hours' THEN
    v_paket := 'pemula';
  END IF;
  IF v_paket = 'pemula' AND v_uji_coba IS NOT NULL AND v_uji_coba > p_sekarang THEN
    v_paket := 'pedagang';
  END IF;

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
