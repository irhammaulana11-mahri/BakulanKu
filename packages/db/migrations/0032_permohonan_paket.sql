-- Plan requests: the owner asks for a plan and a cycle, pays by transfer and uploads the proof, an admin looks at it and approves
-- or refuses, and only an approval changes the plan (PO decision, 12 Des 2026). Nothing here takes a payment (rule 16): the money
-- goes to the platform's own account and an admin says it came in. The price is copied from `harga_paket` when the request is
-- made, so a later price change does not touch it. Approving writes the paid invoice and moves the subscription in the same
-- transaction (done by the API, like marking an invoice paid).
CREATE TYPE status_permohonan AS ENUM ('menunggu_bukti', 'menunggu_review', 'disetujui', 'ditolak', 'dibatalkan');
--> statement-breakpoint
CREATE TABLE permohonan_paket (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  toko_id uuid NOT NULL REFERENCES toko(id),
  paket paket NOT NULL,
  siklus siklus_tagihan NOT NULL,
  -- Filled by the trigger below from harga_paket; the owner cannot write it (no column grant) and cannot read the price table.
  jumlah bigint NOT NULL DEFAULT 0,
  status status_permohonan NOT NULL DEFAULT 'menunggu_bukti',
  diajukan_oleh uuid NOT NULL REFERENCES pengguna(id),
  dibuat_pada timestamptz NOT NULL DEFAULT now(),
  diperbarui_pada timestamptz NOT NULL DEFAULT now(),
  diperiksa_oleh uuid REFERENCES pengguna(id),
  diperiksa_pada timestamptz,
  alasan_tolak text,
  tagihan_id uuid REFERENCES tagihan(id),
  CONSTRAINT permohonan_id_toko UNIQUE (id, toko_id),
  CONSTRAINT permohonan_paket_berbayar CHECK (paket <> 'pemula'),
  CONSTRAINT permohonan_jumlah_positif CHECK (jumlah > 0),
  CONSTRAINT permohonan_diperiksa CHECK ((status IN ('disetujui', 'ditolak')) = (diperiksa_oleh IS NOT NULL AND diperiksa_pada IS NOT NULL)),
  CONSTRAINT permohonan_diperiksa_hanya CHECK (status IN ('disetujui', 'ditolak') OR (diperiksa_oleh IS NULL AND diperiksa_pada IS NULL AND alasan_tolak IS NULL)),
  CONSTRAINT permohonan_alasan_tolak CHECK (status <> 'ditolak' OR length(btrim(alasan_tolak)) >= 5),
  CONSTRAINT permohonan_tagihan CHECK ((status = 'disetujui') = (tagihan_id IS NOT NULL))
);
--> statement-breakpoint
-- One open request per store: asking again means finishing or cancelling the one that is open.
CREATE UNIQUE INDEX permohonan_terbuka ON permohonan_paket (toko_id) WHERE status IN ('menunggu_bukti', 'menunggu_review');
--> statement-breakpoint
CREATE INDEX permohonan_antrean_idx ON permohonan_paket (status, dibuat_pada);
--> statement-breakpoint
CREATE TABLE bukti_bayar (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  permohonan_id uuid NOT NULL,
  toko_id uuid NOT NULL REFERENCES toko(id),
  jenis text NOT NULL,
  ukuran integer NOT NULL,
  diunggah_oleh uuid REFERENCES pengguna(id),
  dibuat_pada timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT bukti_bayar_permohonan_fk FOREIGN KEY (permohonan_id, toko_id) REFERENCES permohonan_paket (id, toko_id),
  CONSTRAINT bukti_bayar_jenis CHECK (jenis IN ('image/jpeg', 'image/png', 'image/webp', 'application/pdf')),
  CONSTRAINT bukti_bayar_ukuran CHECK (ukuran BETWEEN 1 AND 5242880)
);
--> statement-breakpoint
CREATE INDEX bukti_bayar_permohonan_idx ON bukti_bayar (permohonan_id, dibuat_pada);
--> statement-breakpoint
-- ---------------------------------------------------------------------------------------------------- the price and the rules of moving on
CREATE FUNCTION permohonan_isi_harga() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_harga bigint;
BEGIN
  SELECT harga INTO v_harga FROM harga_paket WHERE paket = NEW.paket AND siklus = NEW.siklus;
  IF v_harga IS NULL THEN
    RAISE EXCEPTION 'harga_belum_diatur' USING ERRCODE = 'check_violation';
  END IF;
  IF v_harga = 0 THEN
    RAISE EXCEPTION 'harga_gratis' USING ERRCODE = 'check_violation';
  END IF;
  NEW.jumlah := v_harga;
  NEW.dibuat_pada := now();
  NEW.diperbarui_pada := now();
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER permohonan_isi_harga BEFORE INSERT ON permohonan_paket FOR EACH ROW EXECUTE FUNCTION permohonan_isi_harga();
--> statement-breakpoint
-- A request only moves forward, and only an admin approves or refuses. Approved, refused and cancelled are final.
CREATE FUNCTION permohonan_hanya_maju() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF OLD.status IN ('disetujui', 'ditolak', 'dibatalkan') THEN
    RAISE EXCEPTION 'request % is % and can no longer change', OLD.id, OLD.status USING ERRCODE = 'check_violation';
  END IF;
  IF NOT (
    (OLD.status = 'menunggu_bukti' AND NEW.status IN ('menunggu_review', 'dibatalkan'))
    OR (OLD.status = 'menunggu_review' AND NEW.status IN ('disetujui', 'ditolak', 'dibatalkan'))
  ) THEN
    RAISE EXCEPTION 'request % cannot go from % to %', OLD.id, OLD.status, NEW.status USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.status IN ('disetujui', 'ditolak') AND NOT app_is_admin() THEN
    RAISE EXCEPTION 'only an admin approves or refuses a request' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF NEW.status = 'menunggu_review' AND NOT EXISTS (SELECT 1 FROM bukti_bayar WHERE permohonan_id = NEW.id) THEN
    RAISE EXCEPTION 'proof of payment first' USING ERRCODE = 'check_violation';
  END IF;
  NEW.diperbarui_pada := now();
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER permohonan_hanya_maju BEFORE UPDATE ON permohonan_paket FOR EACH ROW EXECUTE FUNCTION permohonan_hanya_maju();
--> statement-breakpoint
-- At most five files per request: a proof is one transfer, not an album.
CREATE FUNCTION bukti_bayar_batas() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF (SELECT count(*) FROM bukti_bayar WHERE permohonan_id = NEW.permohonan_id) >= 5 THEN
    RAISE EXCEPTION 'too many files for request %', NEW.permohonan_id USING ERRCODE = 'check_violation';
  END IF;
  NEW.dibuat_pada := now();
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER bukti_bayar_batas BEFORE INSERT ON bukti_bayar FOR EACH ROW EXECUTE FUNCTION bukti_bayar_batas();
--> statement-breakpoint
-- ---------------------------------------------------------------------------------------------------- rights and row-level security
GRANT SELECT ON permohonan_paket, bukti_bayar TO bakulanku_app;
--> statement-breakpoint
-- The whole row may be named in an insert (the query builder always does), so what the owner cannot choose is enforced by the policy
-- (status, reviewer, reason, invoice) and by the trigger (the price and the times), not by column grants.
GRANT INSERT ON permohonan_paket TO bakulanku_app;
--> statement-breakpoint
GRANT UPDATE (status, diperiksa_oleh, diperiksa_pada, alasan_tolak, tagihan_id) ON permohonan_paket TO bakulanku_app;
--> statement-breakpoint
-- Proof is never changed or deleted by the app: a wrong file is followed by a right one.
GRANT INSERT ON bukti_bayar TO bakulanku_app;
--> statement-breakpoint
ALTER TABLE permohonan_paket ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE bukti_bayar ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY baca ON permohonan_paket FOR SELECT USING (app_owner_scope(toko_id) OR app_is_admin());
--> statement-breakpoint
CREATE POLICY buat_pemilik ON permohonan_paket FOR INSERT
  WITH CHECK (app_owner_scope(toko_id) AND diajukan_oleh = app_user_id() AND status = 'menunggu_bukti'
    AND diperiksa_oleh IS NULL AND diperiksa_pada IS NULL AND alasan_tolak IS NULL AND tagihan_id IS NULL);
--> statement-breakpoint
-- The owner sends it on for review, or withdraws it, while it is open.
CREATE POLICY ubah_pemilik ON permohonan_paket FOR UPDATE
  USING (app_owner_scope(toko_id) AND status IN ('menunggu_bukti', 'menunggu_review'))
  WITH CHECK (app_owner_scope(toko_id) AND status IN ('menunggu_review', 'dibatalkan')
    AND diperiksa_oleh IS NULL AND diperiksa_pada IS NULL AND alasan_tolak IS NULL AND tagihan_id IS NULL);
--> statement-breakpoint
CREATE POLICY ubah_admin ON permohonan_paket FOR UPDATE
  USING (app_is_admin() AND status = 'menunggu_review')
  WITH CHECK (app_is_admin() AND status IN ('disetujui', 'ditolak') AND diperiksa_oleh = app_user_id());
--> statement-breakpoint
CREATE POLICY baca ON bukti_bayar FOR SELECT USING (app_owner_scope(toko_id) OR app_is_admin());
--> statement-breakpoint
CREATE POLICY buat_pemilik ON bukti_bayar FOR INSERT WITH CHECK (
  app_owner_scope(toko_id) AND diunggah_oleh = app_user_id()
  AND EXISTS (SELECT 1 FROM permohonan_paket p WHERE p.id = permohonan_id AND p.toko_id = bukti_bayar.toko_id AND p.status IN ('menunggu_bukti', 'menunggu_review'))
);
--> statement-breakpoint
-- The owner sees the platform's account while an invoice is unpaid or a request is open (it is where the transfer goes).
CREATE OR REPLACE FUNCTION rekening_platform_untuk_toko(p_toko uuid)
  RETURNS TABLE (bank text, nomor_rekening text, nama_pemilik text)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT r.bank, r.nomor_rekening, r.nama_pemilik FROM rekening_platform r
   WHERE app_owner_scope(p_toko) AND r.bank IS NOT NULL
     AND (EXISTS (SELECT 1 FROM tagihan t WHERE t.toko_id = p_toko AND t.status = 'belum_dibayar')
          OR EXISTS (SELECT 1 FROM permohonan_paket m WHERE m.toko_id = p_toko AND m.status IN ('menunggu_bukti', 'menunggu_review')))
$$;
--> statement-breakpoint
-- What the owner may pay for: the prices that are set and not free. The price table itself stays admin only.
CREATE FUNCTION harga_paket_untuk_toko(p_toko uuid) RETURNS TABLE (paket paket, siklus siklus_tagihan, harga bigint)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT h.paket, h.siklus, h.harga FROM harga_paket h WHERE app_owner_scope(p_toko) AND h.harga > 0
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION harga_paket_untuk_toko(uuid) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION harga_paket_untuk_toko(uuid) TO bakulanku_app;
