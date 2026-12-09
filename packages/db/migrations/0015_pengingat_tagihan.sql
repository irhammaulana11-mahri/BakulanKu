CREATE TABLE "pengingat_tagihan" (
	"tagihan_id" uuid NOT NULL,
	"jenis" text NOT NULL,
	"dikirim_pada" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pengingat_tagihan_tagihan_id_jenis_pk" PRIMARY KEY("tagihan_id","jenis"),
	CONSTRAINT "pengingat_tagihan_jenis" CHECK ("pengingat_tagihan"."jenis" IN ('h1', 'h5'))
);
--> statement-breakpoint
ALTER TABLE "pengingat_tagihan" ADD CONSTRAINT "pengingat_tagihan_tagihan_id_tagihan_id_fk" FOREIGN KEY ("tagihan_id") REFERENCES "public"."tagihan"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
-- W-07d 3b-4: overdue reminders. The table has no grant and no policy: the API role cannot read or write it, only the two
-- functions below can, and only the worker's login (member of bakulanku_worker_fn) may run them.
ALTER TABLE pengingat_tagihan ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON pengingat_tagihan FROM PUBLIC, bakulanku_app;
--> statement-breakpoint
-- Invoices still unpaid that are due a reminder: h1 from the 1st to the 4th day after the due date, h5 from the 5th to the 9th.
-- The window is a range, so a day the worker was down does not lose the reminder; the 10th day belongs to the suspension step.
-- The day is counted in the store's own time zone. The due date comes back as text so no driver turns it into a Date.
-- Only what a message needs comes back, and one owner per store.
CREATE FUNCTION tagihan_perlu_diingatkan(p_sekarang timestamptz)
  RETURNS TABLE (tagihan_id uuid, jenis text, no_wa text, nama_toko text, jumlah bigint, jatuh_tempo text)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT t.id, d.jenis, o.no_wa, k.nama, t.jumlah, t.jatuh_tempo::text
    FROM tagihan t
    JOIN toko k ON k.id = t.toko_id
    CROSS JOIN LATERAL (SELECT (p_sekarang AT TIME ZONE k.zona_waktu)::date - t.jatuh_tempo AS hari) h
    CROSS JOIN LATERAL (SELECT CASE WHEN h.hari BETWEEN 1 AND 4 THEN 'h1' WHEN h.hari BETWEEN 5 AND 9 THEN 'h5' END AS jenis) d
    CROSS JOIN LATERAL (
      SELECT p.no_wa FROM anggota_toko a JOIN pengguna p ON p.id = a.user_id
       WHERE a.toko_id = t.toko_id AND a.peran = 'pemilik' ORDER BY a.dibuat_pada, a.user_id LIMIT 1
    ) o
   WHERE t.status = 'belum_dibayar' AND d.jenis IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM pengingat_tagihan r WHERE r.tagihan_id = t.id AND r.jenis = d.jenis)
   ORDER BY t.jatuh_tempo, t.id
   LIMIT 500
$$;
--> statement-breakpoint
-- Records that one reminder went out. Repeating it changes nothing.
CREATE FUNCTION tandai_pengingat(p_tagihan uuid, p_jenis text) RETURNS void
  LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$
  INSERT INTO pengingat_tagihan (tagihan_id, jenis) VALUES (p_tagihan, p_jenis) ON CONFLICT DO NOTHING
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION tagihan_perlu_diingatkan(timestamptz), tandai_pengingat(uuid, text) FROM PUBLIC, bakulanku_app;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION tagihan_perlu_diingatkan(timestamptz), tandai_pengingat(uuid, text) TO bakulanku_worker_fn;
