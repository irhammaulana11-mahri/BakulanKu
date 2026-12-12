-- Paying an order up front (PO decision, 12 Des 2026): the buyer pays the merchant's own QRIS or account and uploads proof; the
-- merchant looks at it and says the money came in (the order is then prepared) or that it did not. No payment provider is involved
-- (rule 16: nothing here takes or holds money). A transfer is a way money is received, next to QRIS at the stall.
ALTER TYPE kanal_bayar ADD VALUE IF NOT EXISTS 'transfer';
--> statement-breakpoint
CREATE TYPE status_bukti_pesanan AS ENUM ('menunggu', 'diterima', 'ditolak');
--> statement-breakpoint
CREATE TABLE bukti_bayar_pesanan (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pesanan_id uuid NOT NULL,
  toko_id uuid NOT NULL REFERENCES toko(id),
  jenis text NOT NULL,
  ukuran integer NOT NULL,
  status status_bukti_pesanan NOT NULL DEFAULT 'menunggu',
  alasan_tolak text,
  diperiksa_oleh uuid REFERENCES pengguna(id),
  diperiksa_pada timestamptz,
  dibuat_pada timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT bukti_pesanan_fk FOREIGN KEY (pesanan_id, toko_id) REFERENCES pesanan (id, toko_id),
  CONSTRAINT bukti_pesanan_jenis CHECK (jenis IN ('image/jpeg', 'image/png', 'image/webp', 'application/pdf')),
  CONSTRAINT bukti_pesanan_ukuran CHECK (ukuran BETWEEN 1 AND 5242880),
  CONSTRAINT bukti_pesanan_alasan CHECK ((status = 'ditolak') = (alasan_tolak IS NOT NULL AND length(btrim(alasan_tolak)) >= 3)),
  CONSTRAINT bukti_pesanan_diperiksa CHECK ((status = 'menunggu') = (diperiksa_pada IS NULL AND diperiksa_oleh IS NULL))
);
--> statement-breakpoint
CREATE INDEX bukti_pesanan_idx ON bukti_bayar_pesanan (pesanan_id, dibuat_pada);
--> statement-breakpoint
-- What the buyer or the merchant cannot choose is set here: a new file always waits, and at most 10 files per order.
CREATE FUNCTION bukti_pesanan_baru() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF (SELECT count(*) FROM bukti_bayar_pesanan WHERE pesanan_id = NEW.pesanan_id) >= 10 THEN
    RAISE EXCEPTION 'too many proof files for order %', NEW.pesanan_id USING ERRCODE = 'check_violation';
  END IF;
  NEW.status := 'menunggu';
  NEW.alasan_tolak := NULL;
  NEW.diperiksa_oleh := NULL;
  NEW.diperiksa_pada := NULL;
  NEW.dibuat_pada := now();
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER bukti_pesanan_baru BEFORE INSERT ON bukti_bayar_pesanan FOR EACH ROW EXECUTE FUNCTION bukti_pesanan_baru();
--> statement-breakpoint
-- A proof that has been looked at is final; only waiting proofs can be accepted or refused, and only by someone of the store.
CREATE FUNCTION bukti_pesanan_hanya_maju() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF OLD.status <> 'menunggu' THEN
    RAISE EXCEPTION 'proof % was already looked at', OLD.id USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.pesanan_id <> OLD.pesanan_id OR NEW.toko_id <> OLD.toko_id OR NEW.jenis <> OLD.jenis OR NEW.ukuran <> OLD.ukuran THEN
    RAISE EXCEPTION 'a proof file cannot be changed' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER bukti_pesanan_hanya_maju BEFORE UPDATE ON bukti_bayar_pesanan FOR EACH ROW EXECUTE FUNCTION bukti_pesanan_hanya_maju();
--> statement-breakpoint
GRANT SELECT, INSERT ON bukti_bayar_pesanan TO bakulanku_app;
--> statement-breakpoint
GRANT UPDATE (status, alasan_tolak, diperiksa_oleh, diperiksa_pada) ON bukti_bayar_pesanan TO bakulanku_app;
--> statement-breakpoint
ALTER TABLE bukti_bayar_pesanan ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY baca ON bukti_bayar_pesanan FOR SELECT USING (
  app_staff_scope(toko_id) OR EXISTS (
    SELECT 1 FROM pesanan p WHERE p.id = pesanan_id AND p.toko_id = bukti_bayar_pesanan.toko_id
      AND (p.token_lacak_hash = app_setting('token_lacak_hash') OR p.pembeli_user_id = app_user_id())));
--> statement-breakpoint
-- The buyer (by the secret link or the signed-in account) adds proof only while the order waits for a prepayment.
CREATE POLICY buat_pembeli ON bukti_bayar_pesanan FOR INSERT WITH CHECK (EXISTS (
  SELECT 1 FROM pesanan p WHERE p.id = pesanan_id AND p.toko_id = bukti_bayar_pesanan.toko_id
    AND p.status = 'menunggu_bayar' AND p.metode_bayar = 'qris'
    AND (p.token_lacak_hash = app_setting('token_lacak_hash') OR p.pembeli_user_id = app_user_id())));
--> statement-breakpoint
CREATE POLICY ubah_toko ON bukti_bayar_pesanan FOR UPDATE
  USING (app_staff_scope(toko_id) AND status = 'menunggu')
  WITH CHECK (app_staff_scope(toko_id) AND status IN ('diterima', 'ditolak') AND diperiksa_oleh = app_user_id());
--> statement-breakpoint
-- The store's own account, for the buyer of an order that waits for a prepayment (the table is the owner's only).
CREATE FUNCTION rekening_toko_untuk_pesanan(p_pesanan uuid)
  RETURNS TABLE (bank text, nomor_rekening text, nama_pemilik text)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT r.bank, r.nomor_rekening, r.nama_pemilik FROM pesanan p
    JOIN rekening_toko r ON r.toko_id = p.toko_id JOIN toko t ON t.id = p.toko_id AND t.status = 'aktif'
   WHERE p.id = p_pesanan AND p.status = 'menunggu_bayar' AND p.metode_bayar = 'qris'
     AND (p.token_lacak_hash = app_setting('token_lacak_hash') OR p.pembeli_user_id = app_user_id())
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION rekening_toko_untuk_pesanan(uuid) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION rekening_toko_untuk_pesanan(uuid) TO bakulanku_app;
--> statement-breakpoint
-- Whether a store can take a prepayment at all: it has its QRIS or its account filled in (both tables are the owner's only).
CREATE FUNCTION toko_bisa_bayar_di_muka(p_toko uuid) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT EXISTS (SELECT 1 FROM toko t WHERE t.id = p_toko AND t.status = 'aktif')
     AND (EXISTS (SELECT 1 FROM qris_toko q WHERE q.toko_id = p_toko) OR EXISTS (SELECT 1 FROM rekening_toko r WHERE r.toko_id = p_toko))
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION toko_bisa_bayar_di_muka(uuid) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION toko_bisa_bayar_di_muka(uuid) TO bakulanku_app;
