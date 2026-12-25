-- Keputusan PO, 24-25 Des 2026 (docs/superpowers/specs/2026-12-24-analitik-shift-stok-menipis-design.md, RSP-3C): tutup shift kasir.
-- 1) Pengeluaran tahu dari mana uangnya keluar, supaya yang dibayar lewat transfer atau QRIS tidak mengurangi uang tunai di laci.
--    Semua pengeluaran lama dianggap tunai, dan bawaannya tetap tunai agar mencatat tetap cepat.
ALTER TABLE pengeluaran ADD COLUMN kanal text NOT NULL DEFAULT 'tunai';
--> statement-breakpoint
ALTER TABLE pengeluaran ADD CONSTRAINT pengeluaran_kanal CHECK (kanal IN ('tunai', 'non_tunai'));
--> statement-breakpoint
-- 2) Shift kasir: satu shift buka per lapak. Kasir membuka dengan modal awal laci, lalu menutup dengan uang yang dihitungnya. Sistem
--    menghitung uang tunai yang seharusnya ada, dan selisihnya dicatat atas nama kasir itu. Penutupan tidak menulis buku kas.
CREATE TABLE shift_kasir (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  toko_id uuid NOT NULL REFERENCES toko(id),
  kasir_id uuid NOT NULL REFERENCES pengguna(id),
  dibuka_pada timestamptz NOT NULL DEFAULT now(),
  ditutup_pada timestamptz,
  ditutup_oleh uuid REFERENCES pengguna(id),
  modal_awal bigint NOT NULL DEFAULT 0,
  tunai_sistem bigint,
  tunai_fisik bigint,
  selisih bigint,
  ringkasan_nontunai jsonb,
  catatan text,
  status text NOT NULL DEFAULT 'buka',
  idempotency_key text,
  CONSTRAINT shift_kasir_id_toko UNIQUE (id, toko_id),
  CONSTRAINT shift_kasir_idempotensi UNIQUE (toko_id, idempotency_key),
  CONSTRAINT shift_status CHECK (status IN ('buka', 'tutup')),
  CONSTRAINT shift_modal_wajar CHECK (modal_awal >= 0),
  CONSTRAINT shift_fisik_wajar CHECK (tunai_fisik IS NULL OR tunai_fisik >= 0),
  CONSTRAINT shift_catatan_panjang CHECK (catatan IS NULL OR char_length(catatan) <= 300),
  -- A shift is either open (nothing about the close yet) or closed (all of it, and the difference is exactly what was counted minus expected).
  CONSTRAINT shift_tutup_lengkap CHECK (
    (status = 'buka' AND ditutup_pada IS NULL AND ditutup_oleh IS NULL AND tunai_sistem IS NULL AND tunai_fisik IS NULL AND selisih IS NULL AND ringkasan_nontunai IS NULL)
    OR (status = 'tutup' AND ditutup_pada IS NOT NULL AND ditutup_oleh IS NOT NULL AND tunai_sistem IS NOT NULL AND tunai_fisik IS NOT NULL
        AND selisih IS NOT NULL AND ringkasan_nontunai IS NOT NULL AND selisih = tunai_fisik - tunai_sistem AND ditutup_pada >= dibuka_pada)),
  -- A difference must be explained.
  CONSTRAINT shift_selisih_dijelaskan CHECK (status = 'buka' OR selisih = 0 OR (catatan IS NOT NULL AND btrim(catatan) <> ''))
);
--> statement-breakpoint
CREATE UNIQUE INDEX shift_kasir_satu_buka ON shift_kasir (toko_id) WHERE status = 'buka';
--> statement-breakpoint
CREATE INDEX shift_kasir_riwayat_idx ON shift_kasir (toko_id, dibuka_pada DESC);
--> statement-breakpoint
-- A closed shift is a record of what happened: it is never changed again, and no shift is ever deleted.
CREATE FUNCTION shift_kasir_jaga() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'shift kasir tidak boleh dihapus' USING ERRCODE = 'check_violation';
  END IF;
  IF OLD.status = 'tutup' THEN
    RAISE EXCEPTION 'shift yang sudah ditutup tidak boleh diubah' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.id <> OLD.id OR NEW.toko_id <> OLD.toko_id OR NEW.kasir_id <> OLD.kasir_id OR NEW.dibuka_pada <> OLD.dibuka_pada OR NEW.modal_awal <> OLD.modal_awal THEN
    RAISE EXCEPTION 'siapa, kapan, dan modal awal shift tidak boleh diubah' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER shift_kasir_jaga BEFORE UPDATE OR DELETE ON shift_kasir FOR EACH ROW EXECUTE FUNCTION shift_kasir_jaga();
CREATE TRIGGER shift_kasir_tanpa_truncate BEFORE TRUNCATE ON shift_kasir FOR EACH STATEMENT EXECUTE FUNCTION tolak_perubahan();
--> statement-breakpoint
ALTER TABLE shift_kasir ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON shift_kasir FROM PUBLIC, bakulanku_app;
GRANT SELECT, INSERT ON shift_kasir TO bakulanku_app;
GRANT UPDATE (ditutup_pada, ditutup_oleh, tunai_sistem, tunai_fisik, selisih, ringkasan_nontunai, catatan, status) ON shift_kasir TO bakulanku_app;
--> statement-breakpoint
-- Who may open or close is decided by the API (kasir.transaksi); the database keeps a shift inside its own store and in the opener's name.
CREATE POLICY baca ON shift_kasir FOR SELECT USING (app_staff_scope(toko_id) OR app_support_access(toko_id));
CREATE POLICY buat ON shift_kasir FOR INSERT WITH CHECK (app_staff_scope(toko_id) AND kasir_id = app_user_id());
CREATE POLICY ubah ON shift_kasir FOR UPDATE USING (app_staff_scope(toko_id)) WITH CHECK (app_staff_scope(toko_id));
