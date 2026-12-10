CREATE TABLE "pengingat_bon" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"toko_id" uuid NOT NULL,
	"pelanggan_id" uuid NOT NULL,
	"siklus_mulai" timestamp with time zone NOT NULL,
	"urutan" integer NOT NULL,
	"hasil" text NOT NULL,
	"dikirim_pada" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pengingat_bon_sekali" UNIQUE("pelanggan_id","siklus_mulai","urutan"),
	CONSTRAINT "pengingat_bon_urutan" CHECK ("pengingat_bon"."urutan" BETWEEN 1 AND 3),
	CONSTRAINT "pengingat_bon_hasil" CHECK ("pengingat_bon"."hasil" IN ('terkirim', 'gagal'))
);
--> statement-breakpoint
CREATE TABLE "pelanggan" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"toko_id" uuid NOT NULL,
	"nama" text NOT NULL,
	"no_wa" text,
	"batas_bon" bigint,
	"pengingat_aktif" boolean DEFAULT true NOT NULL,
	"aktif" boolean DEFAULT true NOT NULL,
	"dibuat_pada" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pelanggan_id_toko" UNIQUE("id","toko_id"),
	CONSTRAINT "pelanggan_nama_diisi" CHECK (length(trim("pelanggan"."nama")) BETWEEN 1 AND 100),
	CONSTRAINT "pelanggan_no_wa_format" CHECK ("pelanggan"."no_wa" IS NULL OR "pelanggan"."no_wa" ~ '^\+[0-9]{8,15}$'),
	CONSTRAINT "pelanggan_batas_positif" CHECK ("pelanggan"."batas_bon" IS NULL OR "pelanggan"."batas_bon" > 0)
);
--> statement-breakpoint
DROP INDEX "piutang_pelanggan_idx";--> statement-breakpoint
ALTER TABLE "piutang" ADD COLUMN "pelanggan_id" uuid;--> statement-breakpoint
ALTER TABLE "pengingat_bon" ADD CONSTRAINT "pengingat_bon_toko_id_toko_id_fk" FOREIGN KEY ("toko_id") REFERENCES "public"."toko"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pengingat_bon" ADD CONSTRAINT "pengingat_bon_pelanggan_fk" FOREIGN KEY ("pelanggan_id","toko_id") REFERENCES "public"."pelanggan"("id","toko_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pelanggan" ADD CONSTRAINT "pelanggan_toko_id_toko_id_fk" FOREIGN KEY ("toko_id") REFERENCES "public"."toko"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "pelanggan_nama_unik" ON "pelanggan" USING btree ("toko_id",lower(trim("nama")));--> statement-breakpoint
CREATE UNIQUE INDEX "pelanggan_no_wa_unik" ON "pelanggan" USING btree ("toko_id","no_wa") WHERE no_wa IS NOT NULL;--> statement-breakpoint
ALTER TABLE "piutang" ADD CONSTRAINT "piutang_pelanggan_fk" FOREIGN KEY ("pelanggan_id","toko_id") REFERENCES "public"."pelanggan"("id","toko_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "piutang_pelanggan_idx" ON "piutang" USING btree ("toko_id","pelanggan_id","dibuat_pada");
--> statement-breakpoint
ALTER TABLE "piutang" ALTER COLUMN "pelanggan_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "piutang" DROP COLUMN "nama_pelanggan";--> statement-breakpoint
ALTER TABLE "piutang" DROP COLUMN "no_wa";
--> statement-breakpoint
-- A reversal must also be for the same customer as the entry it mirrors, or two balances would move at once.
CREATE OR REPLACE FUNCTION cek_pembalik_piutang() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM piutang p WHERE p.id = NEW.membalik_id AND p.toko_id = NEW.toko_id AND p.pelanggan_id = NEW.pelanggan_id
                 AND p.jumlah = NEW.jumlah AND p.jenis <> NEW.jenis AND p.membalik_id IS NULL) THEN
    RAISE EXCEPTION 'invalid reversal: it must mirror an original entry of the same store, customer and amount';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
-- Feature 5 (customer credit). The old per-row name and number moved into `pelanggan`. `piutang` had no feature using it, so it is
-- empty; the NOT NULL step above fails loudly if a database somehow holds rows (they would need a customer first).
ALTER TABLE pelanggan ENABLE ROW LEVEL SECURITY;
ALTER TABLE pengingat_bon ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY baca ON pelanggan FOR SELECT USING (app_staff_scope(toko_id) OR app_support_access(toko_id));
CREATE POLICY buat ON pelanggan FOR INSERT WITH CHECK (app_staff_scope(toko_id));
CREATE POLICY ubah ON pelanggan FOR UPDATE USING (app_staff_scope(toko_id)) WITH CHECK (app_staff_scope(toko_id));
--> statement-breakpoint
REVOKE ALL ON pelanggan, pengingat_bon FROM PUBLIC, bakulanku_app;
GRANT SELECT, INSERT ON pelanggan TO bakulanku_app;
GRANT UPDATE (nama, no_wa, batas_bon, pengingat_aktif, aktif) ON pelanggan TO bakulanku_app;
--> statement-breakpoint
CREATE TRIGGER pelanggan_tanpa_hapus BEFORE DELETE ON pelanggan FOR EACH ROW EXECUTE FUNCTION tolak_perubahan();
CREATE TRIGGER pelanggan_tanpa_truncate BEFORE TRUNCATE ON pelanggan FOR EACH STATEMENT EXECUTE FUNCTION tolak_perubahan();
CREATE TRIGGER pengingat_bon_tetap BEFORE UPDATE OR DELETE ON pengingat_bon FOR EACH ROW EXECUTE FUNCTION tolak_perubahan();
CREATE TRIGGER pengingat_bon_tanpa_truncate BEFORE TRUNCATE ON pengingat_bon FOR EACH STATEMENT EXECUTE FUNCTION tolak_perubahan();
--> statement-breakpoint
-- Bon reminders. `pengingat_bon` has no grant and no policy: the API role cannot read or write it, only the two functions below can,
-- and only the worker's login (member of bakulanku_worker_fn) may run them. A cycle starts at the first standing debt after the balance was
-- last zero or less; the balance is debts minus payments (a reversal is a row of the other kind). A customer is due when the bon is
-- still open, reminders are on, there is a number, fewer than 3 went out in this cycle, and 3 days passed since the last one (or
-- since the cycle started, for the first).
CREATE FUNCTION bon_perlu_diingatkan(p_sekarang timestamptz)
  RETURNS TABLE (toko_id uuid, pelanggan_id uuid, siklus_mulai timestamptz, urutan int, nama_pelanggan text, no_wa text, nama_toko text, saldo bigint)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  WITH r AS (
    SELECT p.toko_id, p.pelanggan_id, p.id, p.dibuat_pada, p.jenis, p.membalik_id,
           sum(CASE p.jenis WHEN 'utang' THEN p.jumlah ELSE -p.jumlah END) OVER w AS saldo
      FROM piutang p WINDOW w AS (PARTITION BY p.pelanggan_id ORDER BY p.dibuat_pada, p.id)
  ), nol AS (
    SELECT pelanggan_id, max(dibuat_pada) AS terakhir FROM r WHERE saldo <= 0 GROUP BY pelanggan_id
  ), cur AS (
    SELECT r.toko_id, r.pelanggan_id,
           (array_agg(r.saldo ORDER BY r.dibuat_pada DESC, r.id DESC))[1] AS saldo,
           min(r.dibuat_pada) FILTER (WHERE r.jenis = 'utang' AND r.membalik_id IS NULL
                                        AND (nol.terakhir IS NULL OR r.dibuat_pada > nol.terakhir)
                                        AND NOT EXISTS (SELECT 1 FROM piutang x WHERE x.membalik_id = r.id)) AS siklus_mulai
      FROM r LEFT JOIN nol ON nol.pelanggan_id = r.pelanggan_id
     GROUP BY r.toko_id, r.pelanggan_id, nol.terakhir
  )
  SELECT c.toko_id, c.pelanggan_id, c.siklus_mulai, (n.jumlah + 1)::int, g.nama, g.no_wa, k.nama, c.saldo::bigint
    FROM cur c
    JOIN pelanggan g ON g.id = c.pelanggan_id AND g.toko_id = c.toko_id
    JOIN toko k ON k.id = c.toko_id
    CROSS JOIN LATERAL (
      SELECT count(*) AS jumlah, max(b.dikirim_pada) AS terakhir FROM pengingat_bon b
       WHERE b.pelanggan_id = c.pelanggan_id AND b.siklus_mulai = c.siklus_mulai
    ) n
   WHERE c.saldo > 0 AND c.siklus_mulai IS NOT NULL AND g.aktif AND g.pengingat_aktif AND g.no_wa IS NOT NULL
     AND n.jumlah < 3 AND coalesce(n.terakhir, c.siklus_mulai) + interval '3 days' <= p_sekarang
   ORDER BY c.siklus_mulai, c.pelanggan_id
   LIMIT 500
$$;
--> statement-breakpoint
-- Records that one reminder was tried (sent or failed: a failure uses up its slot, so a broken number is not hammered).
-- Repeating it changes nothing.
CREATE FUNCTION tandai_pengingat_bon(p_toko uuid, p_pelanggan uuid, p_siklus timestamptz, p_urutan int, p_hasil text, p_kapan timestamptz DEFAULT now()) RETURNS void
  LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$
  INSERT INTO pengingat_bon (toko_id, pelanggan_id, siklus_mulai, urutan, hasil, dikirim_pada) VALUES (p_toko, p_pelanggan, p_siklus, p_urutan, p_hasil, coalesce(p_kapan, now()))
  ON CONFLICT DO NOTHING
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION bon_perlu_diingatkan(timestamptz), tandai_pengingat_bon(uuid, uuid, timestamptz, int, text, timestamptz) FROM PUBLIC, bakulanku_app;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION bon_perlu_diingatkan(timestamptz), tandai_pengingat_bon(uuid, uuid, timestamptz, int, text, timestamptz) TO bakulanku_worker_fn;
