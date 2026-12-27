-- A store's own WhatsApp session is a Juragan feature (keputusan PO, 27 Des 2026). The API refuses to set or test one on another plan;
-- this lets the worker leave a session that the plan no longer covers: it also gets the plan fields of the store (its main stall's
-- subscription, as `paket_toko` gives to members) and asks `canUse` from packages/shared, so the rule of the plans stays in one place.
-- Nothing is deleted: the session stays stored and works again on Juragan. The row type changes, so the function is replaced.
DROP FUNCTION wa_toko_untuk_kirim(uuid);
--> statement-breakpoint
CREATE FUNCTION wa_toko_untuk_kirim(p_toko uuid)
  RETURNS TABLE (penyedia text, konfigurasi jsonb, session_id text, kunci_tersegel bytea, versi_kunci integer, status text, diubah_pada timestamptz,
                 paket text, uji_coba_sampai timestamptz, periode_berakhir timestamptz)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT w.penyedia, w.konfigurasi, w.session_id, w.kunci_tersegel, w.versi_kunci, w.status, w.diubah_pada,
         coalesce(l.paket::text, 'pemula'), l.uji_coba_sampai, l.periode_berakhir
    FROM pengaturan_wa_toko w
    JOIN toko t ON t.id = w.toko_id
    LEFT JOIN langganan l ON l.toko_id = coalesce(t.induk_id, t.id)
   WHERE w.toko_id = p_toko
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION wa_toko_untuk_kirim(uuid) FROM PUBLIC, bakulanku_app;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION wa_toko_untuk_kirim(uuid) TO bakulanku_worker_fn;
