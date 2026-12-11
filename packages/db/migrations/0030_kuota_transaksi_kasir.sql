-- Pemula has every Pedagang feature; the number of transactions a month is what differs. A sale at the stall (Kasir) now counts
-- toward that number together with the online orders (PO decision, 12 Des 2026). Only the counting line changes from 0020.
CREATE OR REPLACE FUNCTION toko_bisa_terima_pesanan(
  p_toko uuid, p_sekarang timestamptz, p_batas_pemula int, p_batas_pedagang int, p_batas_juragan int
) RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_zona text;
  v_paket text;
  v_uji_coba timestamptz;
  v_berakhir timestamptz;
  v_induk uuid;
  v_batas int;
  v_awal timestamptz;
  v_akhir timestamptz;
BEGIN
  SELECT t.zona_waktu, coalesce(l.paket::text, 'pemula'), l.uji_coba_sampai, l.periode_berakhir, t.induk_id
    INTO v_zona, v_paket, v_uji_coba, v_berakhir, v_induk
    FROM toko t LEFT JOIN langganan l ON l.toko_id = coalesce(t.induk_id, t.id)
   WHERE t.id = p_toko AND t.status = 'aktif'
     AND (t.induk_id IS NULL OR EXISTS (SELECT 1 FROM toko m WHERE m.id = t.induk_id AND m.status = 'aktif'));
  IF NOT FOUND THEN RETURN false; END IF;

  IF v_paket <> 'pemula' AND v_berakhir IS NOT NULL AND p_sekarang >= v_berakhir + interval '240 hours' THEN
    v_paket := 'pemula';
  END IF;
  IF v_paket = 'pemula' AND v_uji_coba IS NOT NULL AND v_uji_coba > p_sekarang THEN
    v_paket := 'pedagang';
  END IF;
  -- A sleeping stall: the owner's plan no longer covers more than one stall.
  IF v_induk IS NOT NULL AND v_paket <> 'juragan' THEN RETURN false; END IF;

  v_batas := CASE v_paket WHEN 'pemula' THEN p_batas_pemula WHEN 'pedagang' THEN p_batas_pedagang
                          ELSE p_batas_juragan END;
  IF v_batas IS NULL THEN RETURN true; END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('pesanan:' || p_toko::text, 0));
  v_awal := date_trunc('month', p_sekarang AT TIME ZONE v_zona) AT TIME ZONE v_zona;
  v_akhir := (date_trunc('month', p_sekarang AT TIME ZONE v_zona) + interval '1 month') AT TIME ZONE v_zona;
  RETURN (SELECT count(*) FROM pesanan
           WHERE toko_id = p_toko AND status <> 'dibatalkan'
             AND dibuat_pada >= v_awal AND dibuat_pada < v_akhir) < v_batas;
END $$;
