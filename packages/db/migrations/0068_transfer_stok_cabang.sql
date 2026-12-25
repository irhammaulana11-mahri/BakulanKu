-- Keputusan PO, 25 Des 2026 (docs/superpowers/specs/2026-12-24-transfer-stok-cabang-design.md, RSP-2): pemilik memindahkan stok antar lapaknya
-- dalam satu transaksi. Aturan RLS tidak dilonggarkan: tabel dan saldo stok tetap hanya terlihat dari lapaknya sendiri. Pemindahan dan
-- pembatalannya dikerjakan fungsi SECURITY DEFINER yang memeriksa sendiri bahwa pemanggil pemilik kedua lapak dalam satu grup (lapak
-- utama dan cabangnya). Paket Juragan ditegakkan API (canUse), bukan di sini. Buku kas tidak disentuh: tidak ada uang yang keluar.
CREATE TABLE transfer_stok (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  induk_toko_id uuid NOT NULL REFERENCES toko(id),
  dari_toko_id uuid NOT NULL REFERENCES toko(id),
  ke_toko_id uuid NOT NULL REFERENCES toko(id),
  nomor integer NOT NULL,
  catatan text,
  status text NOT NULL DEFAULT 'selesai',
  dibuat_oleh uuid NOT NULL REFERENCES pengguna(id),
  dibatalkan_pada timestamptz,
  dibatalkan_oleh uuid REFERENCES pengguna(id),
  alasan_batal text,
  idempotency_key text,
  dibuat_pada timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT transfer_stok_beda_lapak CHECK (dari_toko_id <> ke_toko_id),
  CONSTRAINT transfer_stok_status CHECK (status IN ('selesai', 'dibatalkan')),
  CONSTRAINT transfer_stok_catatan_panjang CHECK (catatan IS NULL OR char_length(catatan) <= 300),
  CONSTRAINT transfer_stok_batal_lengkap CHECK (
    (status = 'selesai' AND dibatalkan_pada IS NULL AND dibatalkan_oleh IS NULL AND alasan_batal IS NULL)
    OR (status = 'dibatalkan' AND dibatalkan_pada IS NOT NULL AND dibatalkan_oleh IS NOT NULL AND btrim(coalesce(alasan_batal, '')) <> '')),
  CONSTRAINT transfer_stok_nomor UNIQUE (induk_toko_id, nomor),
  CONSTRAINT transfer_stok_idempotensi UNIQUE (dari_toko_id, idempotency_key)
);
--> statement-breakpoint
CREATE INDEX transfer_stok_riwayat_idx ON transfer_stok (induk_toko_id, dibuat_pada DESC);
--> statement-breakpoint
CREATE TABLE transfer_stok_item (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  transfer_id uuid NOT NULL REFERENCES transfer_stok(id),
  dari_toko_id uuid NOT NULL REFERENCES toko(id),
  ke_toko_id uuid NOT NULL REFERENCES toko(id),
  dari_produk_id uuid NOT NULL,
  ke_produk_id uuid NOT NULL,
  jumlah numeric(12, 3) NOT NULL,
  nilai_hpp bigint NOT NULL DEFAULT 0,
  CONSTRAINT transfer_item_jumlah CHECK (jumlah > 0),
  CONSTRAINT transfer_item_nilai CHECK (nilai_hpp >= 0),
  CONSTRAINT transfer_item_dari_fk FOREIGN KEY (dari_produk_id, dari_toko_id) REFERENCES produk(id, toko_id),
  CONSTRAINT transfer_item_ke_fk FOREIGN KEY (ke_produk_id, ke_toko_id) REFERENCES produk(id, toko_id)
);
--> statement-breakpoint
CREATE INDEX transfer_stok_item_idx ON transfer_stok_item (transfer_id);
--> statement-breakpoint
ALTER TABLE stok_mutasi ADD COLUMN transfer_id uuid REFERENCES transfer_stok(id);
--> statement-breakpoint
CREATE INDEX mutasi_transfer_idx ON stok_mutasi (transfer_id) WHERE transfer_id IS NOT NULL;
--> statement-breakpoint
-- A transfer is a record: only its cancellation may be written, once, and nothing is ever deleted. Its lines never change.
CREATE FUNCTION transfer_stok_jaga() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'transfer stok tidak boleh dihapus' USING ERRCODE = 'check_violation'; END IF;
  IF OLD.status = 'dibatalkan' THEN RAISE EXCEPTION 'transfer yang sudah dibatalkan tidak boleh diubah' USING ERRCODE = 'check_violation'; END IF;
  IF NEW.id <> OLD.id OR NEW.induk_toko_id <> OLD.induk_toko_id OR NEW.dari_toko_id <> OLD.dari_toko_id OR NEW.ke_toko_id <> OLD.ke_toko_id
     OR NEW.nomor <> OLD.nomor OR NEW.dibuat_oleh <> OLD.dibuat_oleh OR NEW.dibuat_pada <> OLD.dibuat_pada
     OR NEW.catatan IS DISTINCT FROM OLD.catatan OR NEW.idempotency_key IS DISTINCT FROM OLD.idempotency_key THEN
    RAISE EXCEPTION 'isi transfer stok tidak boleh diubah' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER transfer_stok_jaga BEFORE UPDATE OR DELETE ON transfer_stok FOR EACH ROW EXECUTE FUNCTION transfer_stok_jaga();
CREATE TRIGGER transfer_stok_tanpa_truncate BEFORE TRUNCATE ON transfer_stok FOR EACH STATEMENT EXECUTE FUNCTION tolak_perubahan();
CREATE TRIGGER transfer_stok_item_tetap BEFORE UPDATE OR DELETE ON transfer_stok_item FOR EACH ROW EXECUTE FUNCTION tolak_perubahan();
CREATE TRIGGER transfer_stok_item_tanpa_truncate BEFORE TRUNCATE ON transfer_stok_item FOR EACH STATEMENT EXECUTE FUNCTION tolak_perubahan();
--> statement-breakpoint
-- The app may only read, and only as the owner of the group (the main stall's owner). It never writes: the two functions below do.
ALTER TABLE transfer_stok ENABLE ROW LEVEL SECURITY;
ALTER TABLE transfer_stok_item ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON transfer_stok, transfer_stok_item FROM PUBLIC, bakulanku_app;
GRANT SELECT ON transfer_stok, transfer_stok_item TO bakulanku_app;
--> statement-breakpoint
CREATE POLICY baca ON transfer_stok FOR SELECT USING (app_is_owner(induk_toko_id));
CREATE POLICY baca ON transfer_stok_item FOR SELECT USING (
  EXISTS (SELECT 1 FROM transfer_stok t WHERE t.id = transfer_id AND app_is_owner(t.induk_toko_id)));
--> statement-breakpoint
-- Moves stock between two stalls of the caller in one transaction. `p_item` is a list of {dari_produk, ke_produk, jumlah}, in the base unit.
-- The cost that leaves the source is the weighted average (the value of the whole stock times the share moved, rounded half up, like
-- costOfStock in the app) and arrives at the destination unchanged. Every refusal is 'transfer_stok:<kode>[:<detail>]' for the API to map.
CREATE FUNCTION buat_transfer_stok(p_dari uuid, p_ke uuid, p_catatan text, p_kunci text, p_item jsonb) RETURNS uuid
  LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_user uuid := app_user_id();
  v_induk uuid; v_induk_ke uuid; v_status_dari text; v_status_ke text;
  v_id uuid; v_nomor int; v_ada record;
  e jsonb; v_dp uuid; v_kp uuid; v_q numeric; v_nilai bigint;
  a record; b record;
  v_dipakai_dari uuid[] := ARRAY[]::uuid[]; v_dipakai_ke uuid[] := ARRAY[]::uuid[];
  v_catatan text := nullif(btrim(coalesce(p_catatan, '')), '');
BEGIN
  IF v_user IS NULL THEN RAISE EXCEPTION 'transfer_stok:tidak_diizinkan'; END IF;
  IF p_dari = p_ke THEN RAISE EXCEPTION 'transfer_stok:lapak_sama'; END IF;
  SELECT coalesce(induk_id, id), status INTO v_induk, v_status_dari FROM toko WHERE id = p_dari;
  IF NOT FOUND THEN RAISE EXCEPTION 'transfer_stok:tidak_diizinkan'; END IF;
  SELECT coalesce(induk_id, id), status INTO v_induk_ke, v_status_ke FROM toko WHERE id = p_ke;
  IF NOT FOUND THEN RAISE EXCEPTION 'transfer_stok:tidak_diizinkan'; END IF;
  -- Owner of both stalls first (a stranger learns nothing about whether they share a group), then the group, then the state.
  IF NOT (EXISTS (SELECT 1 FROM anggota_toko WHERE toko_id = p_dari AND user_id = v_user AND peran = 'pemilik')
          AND EXISTS (SELECT 1 FROM anggota_toko WHERE toko_id = p_ke AND user_id = v_user AND peran = 'pemilik')) THEN
    RAISE EXCEPTION 'transfer_stok:tidak_diizinkan';
  END IF;
  IF v_induk <> v_induk_ke THEN RAISE EXCEPTION 'transfer_stok:beda_grup'; END IF;
  IF v_status_dari <> 'aktif' OR v_status_ke <> 'aktif' THEN RAISE EXCEPTION 'transfer_stok:lapak_nonaktif'; END IF;
  IF p_item IS NULL OR jsonb_typeof(p_item) <> 'array' OR jsonb_array_length(p_item) NOT BETWEEN 1 AND 50 THEN
    RAISE EXCEPTION 'transfer_stok:item_kosong';
  END IF;

  -- The same key at the same moment waits, then finds the first one's transfer.
  PERFORM pg_advisory_xact_lock(hashtextextended('transfer:' || p_dari::text || ':' || coalesce(p_kunci, gen_random_uuid()::text), 0));
  IF p_kunci IS NOT NULL THEN
    SELECT id, ke_toko_id, dibuat_oleh INTO v_ada FROM transfer_stok WHERE dari_toko_id = p_dari AND idempotency_key = p_kunci;
    IF FOUND THEN
      IF v_ada.ke_toko_id <> p_ke OR v_ada.dibuat_oleh <> v_user THEN RAISE EXCEPTION 'transfer_stok:kunci_dipakai'; END IF;
      RETURN v_ada.id;
    END IF;
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('transfer-nomor:' || v_induk::text, 0));
  SELECT coalesce(max(nomor), 0) + 1 INTO v_nomor FROM transfer_stok WHERE induk_toko_id = v_induk;
  INSERT INTO transfer_stok (induk_toko_id, dari_toko_id, ke_toko_id, nomor, catatan, dibuat_oleh, idempotency_key)
    VALUES (v_induk, p_dari, p_ke, v_nomor, v_catatan, v_user, p_kunci) RETURNING id INTO v_id;

  -- Sorted by source product, so two transfers at once lock stock rows in the same order.
  FOR e IN SELECT x FROM jsonb_array_elements(p_item) x ORDER BY x->>'dari_produk', x->>'ke_produk' LOOP
    v_dp := (e->>'dari_produk')::uuid;
    v_kp := (e->>'ke_produk')::uuid;
    v_q := (e->>'jumlah')::numeric;
    IF v_q IS NULL OR v_q <= 0 OR v_q <> round(v_q, 3) THEN RAISE EXCEPTION 'transfer_stok:jumlah_tidak_valid'; END IF;
    IF v_dp = ANY (v_dipakai_dari) OR v_kp = ANY (v_dipakai_ke) THEN RAISE EXCEPTION 'transfer_stok:produk_dobel'; END IF;
    v_dipakai_dari := v_dipakai_dari || v_dp;
    v_dipakai_ke := v_dipakai_ke || v_kp;

    SELECT p.nama, p.satuan, p.jenis, p.lacak_stok, p.tembakau, s.stok, s.nilai_stok INTO a
      FROM produk p JOIN produk_stok s ON s.produk_id = p.id AND s.toko_id = p.toko_id
     WHERE p.id = v_dp AND p.toko_id = p_dari FOR UPDATE OF s;
    IF NOT FOUND THEN RAISE EXCEPTION 'transfer_stok:produk_tidak_ada'; END IF;
    SELECT p.nama, p.satuan, p.lacak_stok, p.tembakau INTO b
      FROM produk p JOIN produk_stok s ON s.produk_id = p.id AND s.toko_id = p.toko_id
     WHERE p.id = v_kp AND p.toko_id = p_ke FOR UPDATE OF s;
    IF NOT FOUND THEN RAISE EXCEPTION 'transfer_stok:produk_tidak_ada'; END IF;

    IF NOT (a.lacak_stok AND b.lacak_stok) THEN RAISE EXCEPTION 'transfer_stok:produk_tak_dilacak:%', a.nama; END IF;
    IF a.satuan <> b.satuan THEN RAISE EXCEPTION 'transfer_stok:satuan_beda:%', a.nama; END IF;
    IF a.tembakau <> b.tembakau THEN RAISE EXCEPTION 'transfer_stok:tembakau_beda:%', a.nama; END IF;
    IF a.jenis <> 'timbang' AND v_q <> trunc(v_q) THEN RAISE EXCEPTION 'transfer_stok:jumlah_bulat:%', a.nama; END IF;
    IF a.stok < v_q THEN RAISE EXCEPTION 'transfer_stok:stok_kurang:%', a.nama; END IF;

    v_nilai := CASE WHEN a.stok <= 0 OR a.nilai_stok <= 0 THEN 0
                    ELSE floor((a.nilai_stok::numeric * v_q * 2 + a.stok) / (2 * a.stok))::bigint END;
    INSERT INTO transfer_stok_item (transfer_id, dari_toko_id, ke_toko_id, dari_produk_id, ke_produk_id, jumlah, nilai_hpp)
      VALUES (v_id, p_dari, p_ke, v_dp, v_kp, v_q, v_nilai);
    INSERT INTO stok_mutasi (toko_id, produk_id, jenis, jumlah, nilai, alasan, dicatat_oleh, transfer_id)
      VALUES (p_dari, v_dp, 'keluar', -v_q, -v_nilai, 'Transfer #' || v_nomor || ' ke lapak lain', v_user, v_id);
    INSERT INTO stok_mutasi (toko_id, produk_id, jenis, jumlah, nilai, alasan, dicatat_oleh, transfer_id)
      VALUES (p_ke, v_kp, 'masuk', v_q, v_nilai, 'Transfer #' || v_nomor || ' dari lapak lain', v_user, v_id);
  END LOOP;

  INSERT INTO audit_log (pelaku_user_id, peran_pelaku, aksi, kategori, hasil, toko_id, objek_tipe, objek_id, detail)
    VALUES (v_user, 'pemilik', 'transfer_stok.buat', 'keuangan', 'berhasil', v_induk, 'transfer_stok', v_id::text,
            jsonb_build_object('nomor', v_nomor, 'dari', p_dari, 'ke', p_ke, 'jumlah_barang', jsonb_array_length(p_item)));
  RETURN v_id;
END $$;
--> statement-breakpoint
-- Undoes a transfer when the destination still holds what came in: the same quantity goes back, carrying the cost that the destination's
-- weighted average gives now (so the value is moved, never made or lost). The original lines stay as they were.
CREATE FUNCTION batalkan_transfer_stok(p_transfer uuid, p_alasan text) RETURNS void
  LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_user uuid := app_user_id();
  t record; i record; b record; v_nilai bigint;
  v_alasan text := btrim(coalesce(p_alasan, ''));
BEGIN
  IF v_user IS NULL THEN RAISE EXCEPTION 'transfer_stok:tidak_diizinkan'; END IF;
  SELECT * INTO t FROM transfer_stok WHERE id = p_transfer FOR UPDATE;
  IF NOT FOUND OR NOT EXISTS (SELECT 1 FROM anggota_toko WHERE toko_id = t.induk_toko_id AND user_id = v_user AND peran = 'pemilik') THEN
    RAISE EXCEPTION 'transfer_stok:tidak_ada';
  END IF;
  IF NOT (EXISTS (SELECT 1 FROM anggota_toko WHERE toko_id = t.dari_toko_id AND user_id = v_user AND peran = 'pemilik')
          AND EXISTS (SELECT 1 FROM anggota_toko WHERE toko_id = t.ke_toko_id AND user_id = v_user AND peran = 'pemilik')) THEN
    RAISE EXCEPTION 'transfer_stok:tidak_diizinkan';
  END IF;
  IF t.status = 'dibatalkan' THEN RAISE EXCEPTION 'transfer_stok:sudah_dibatalkan'; END IF;
  IF v_alasan = '' THEN RAISE EXCEPTION 'transfer_stok:alasan_wajib'; END IF;

  FOR i IN SELECT * FROM transfer_stok_item WHERE transfer_id = p_transfer ORDER BY ke_produk_id LOOP
    SELECT p.nama, s.stok, s.nilai_stok INTO b
      FROM produk p JOIN produk_stok s ON s.produk_id = p.id AND s.toko_id = p.toko_id
     WHERE p.id = i.ke_produk_id AND p.toko_id = i.ke_toko_id FOR UPDATE OF s;
    IF b.stok < i.jumlah THEN RAISE EXCEPTION 'transfer_stok:stok_tujuan_kurang:%', b.nama; END IF;
    v_nilai := CASE WHEN b.stok <= 0 OR b.nilai_stok <= 0 THEN 0
                    ELSE floor((b.nilai_stok::numeric * i.jumlah * 2 + b.stok) / (2 * b.stok))::bigint END;
    INSERT INTO stok_mutasi (toko_id, produk_id, jenis, jumlah, nilai, alasan, dicatat_oleh, transfer_id)
      VALUES (i.ke_toko_id, i.ke_produk_id, 'keluar', -i.jumlah, -v_nilai, 'Pembatalan transfer #' || t.nomor, v_user, p_transfer);
    INSERT INTO stok_mutasi (toko_id, produk_id, jenis, jumlah, nilai, alasan, dicatat_oleh, transfer_id)
      VALUES (i.dari_toko_id, i.dari_produk_id, 'masuk', i.jumlah, v_nilai, 'Pembatalan transfer #' || t.nomor, v_user, p_transfer);
  END LOOP;

  UPDATE transfer_stok SET status = 'dibatalkan', dibatalkan_pada = now(), dibatalkan_oleh = v_user, alasan_batal = v_alasan WHERE id = p_transfer;
  INSERT INTO audit_log (pelaku_user_id, peran_pelaku, aksi, kategori, hasil, toko_id, objek_tipe, objek_id, alasan, detail)
    VALUES (v_user, 'pemilik', 'transfer_stok.batal', 'keuangan', 'berhasil', t.induk_toko_id, 'transfer_stok', p_transfer::text, v_alasan,
            jsonb_build_object('nomor', t.nomor));
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION buat_transfer_stok(uuid, uuid, text, text, jsonb), batalkan_transfer_stok(uuid, text) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION buat_transfer_stok(uuid, uuid, text, text, jsonb), batalkan_transfer_stok(uuid, text) TO bakulanku_app;
