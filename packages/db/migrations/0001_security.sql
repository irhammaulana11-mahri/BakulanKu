-- Roles, Row-Level Security, grants, immutability triggers and privileged functions.
-- The application logs in as a member of `bakulanku_app`, which owns nothing.

-- On a server the role is made beforehand (deploy/roles.sql) and the table owner may not create roles; PostgreSQL
-- checks that right before noticing the role exists, so it is looked up first.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'bakulanku_app') THEN
    CREATE ROLE bakulanku_app NOLOGIN;
  END IF;
EXCEPTION WHEN duplicate_object OR unique_violation THEN NULL;
END $$;

---------------------------------------------------------------- context helpers
CREATE FUNCTION app_setting(name text) RETURNS text LANGUAGE sql STABLE AS
$$ SELECT nullif(current_setting('app.' || name, true), '') $$;

CREATE FUNCTION app_user_id() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT app_setting('user_id')::uuid $$;
CREATE FUNCTION app_store_id() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT app_setting('toko_id')::uuid $$;

-- SECURITY DEFINER so policies can consult memberships without recursing into their own RLS.
CREATE FUNCTION app_is_admin() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS
$$ SELECT EXISTS (SELECT 1 FROM pengguna WHERE id = app_user_id() AND admin_platform) $$;

CREATE FUNCTION app_is_staff(store uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS
$$ SELECT EXISTS (SELECT 1 FROM anggota_toko
                  WHERE toko_id = store AND user_id = app_user_id() AND peran IN ('pemilik', 'karyawan')) $$;

CREATE FUNCTION app_is_owner(store uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS
$$ SELECT EXISTS (SELECT 1 FROM anggota_toko WHERE toko_id = store AND user_id = app_user_id() AND peran = 'pemilik') $$;

-- Both halves matter: the row is in the request's store AND the user really works there.
CREATE FUNCTION app_staff_scope(store uuid) RETURNS boolean LANGUAGE sql STABLE AS
$$ SELECT store = app_store_id() AND app_is_staff(store) $$;
CREATE FUNCTION app_owner_scope(store uuid) RETURNS boolean LANGUAGE sql STABLE AS
$$ SELECT store = app_store_id() AND app_is_owner(store) $$;

CREATE FUNCTION app_support_access(store uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS
$$ SELECT app_is_admin() AND EXISTS (SELECT 1 FROM akses_support
                                     WHERE toko_id = store AND admin_user_id = app_user_id() AND kedaluwarsa_pada > now()) $$;

----------------------------------------------------------------------- grants
GRANT USAGE ON SCHEMA public TO bakulanku_app;
GRANT USAGE ON SEQUENCE pesanan_nomor_seq TO bakulanku_app;

GRANT SELECT ON pengguna, sesi, pasar, toko, rekening_toko, anggota_toko, pendaftaran_pedagang, produk, harga_harian,
  pesanan, item_pesanan, pembayaran, pengeluaran, kas, piutang, langganan, tagihan, akses_support, audit_log,
  webhook_event, riwayat_pesanan TO bakulanku_app;
GRANT INSERT ON sesi, pasar, rekening_toko, anggota_toko, pendaftaran_pedagang, produk, harga_harian, pesanan,
  item_pesanan, pembayaran, pengeluaran, kas, piutang, akses_support, audit_log, webhook_event TO bakulanku_app;

-- Column-level UPDATE: identity, tenancy, money history and privilege columns cannot be rewritten.
GRANT UPDATE (nama) ON pengguna TO bakulanku_app;
GRANT UPDATE (dicabut_pada, kedaluwarsa_pada) ON sesi TO bakulanku_app;
GRANT UPDATE (nama, kota, koordinator_user_id, kode_referral) ON pasar TO bakulanku_app;
GRANT UPDATE (nama, los, jenis_dagangan, no_wa, terima_pesanan_online, jam_buka, pasar_id) ON toko TO bakulanku_app;
GRANT UPDATE (bank, nomor_rekening, nama_pemilik, akun_gateway_id, diubah_pada) ON rekening_toko TO bakulanku_app;
GRANT UPDATE (peran, izin), DELETE ON anggota_toko TO bakulanku_app;
GRANT UPDATE (status, otp_terverifikasi_pada, diproses_oleh, diproses_pada, alasan_ditolak) ON pendaftaran_pedagang TO bakulanku_app;
GRANT UPDATE (nama, kategori, satuan, aktif, stok_tersedia, urutan) ON produk TO bakulanku_app;
GRANT UPDATE (harga, dibuat_oleh) ON harga_harian TO bakulanku_app;
GRANT UPDATE (status, metode_bayar, waktu_ambil, catatan, total_final, kode_ambil, percobaan_kode, alasan_batal,
  dibatalkan_oleh, diperbarui_pada, selesai_pada) ON pesanan TO bakulanku_app;
GRANT UPDATE (jumlah_final, subtotal_final, status, produk_id, nama_produk, satuan, harga_satuan) ON item_pesanan TO bakulanku_app;
GRANT UPDATE (status, dibayar_pada, referensi_penyedia) ON pembayaran TO bakulanku_app;
GRANT UPDATE (dibatalkan_pada, dibatalkan_oleh) ON pengeluaran TO bakulanku_app;
GRANT DELETE ON webhook_event TO bakulanku_app;

------------------------------------------------------------ row level security
ALTER TABLE pengguna ENABLE ROW LEVEL SECURITY;
CREATE POLICY baca ON pengguna FOR SELECT USING (
  id = app_user_id() OR app_is_admin() OR EXISTS (
    SELECT 1 FROM anggota_toko a WHERE a.user_id = pengguna.id AND app_staff_scope(a.toko_id)));
CREATE POLICY ubah ON pengguna FOR UPDATE USING (id = app_user_id());

ALTER TABLE sesi ENABLE ROW LEVEL SECURITY;
CREATE POLICY baca ON sesi FOR SELECT USING (token_hash = app_setting('sesi_hash') OR user_id = app_user_id());
CREATE POLICY buat ON sesi FOR INSERT WITH CHECK (user_id = app_user_id());
CREATE POLICY ubah ON sesi FOR UPDATE USING (user_id = app_user_id());

ALTER TABLE pasar ENABLE ROW LEVEL SECURITY;
CREATE POLICY baca ON pasar FOR SELECT USING (true);
CREATE POLICY buat ON pasar FOR INSERT WITH CHECK (app_is_admin());
CREATE POLICY ubah ON pasar FOR UPDATE USING (app_is_admin());

ALTER TABLE toko ENABLE ROW LEVEL SECURITY;
CREATE POLICY baca ON toko FOR SELECT USING (status = 'aktif' OR app_is_staff(id) OR app_is_admin());
CREATE POLICY ubah ON toko FOR UPDATE USING (app_owner_scope(id));

ALTER TABLE rekening_toko ENABLE ROW LEVEL SECURITY;
CREATE POLICY baca ON rekening_toko FOR SELECT USING (app_owner_scope(toko_id) OR app_support_access(toko_id));
CREATE POLICY buat ON rekening_toko FOR INSERT WITH CHECK (app_owner_scope(toko_id));
CREATE POLICY ubah ON rekening_toko FOR UPDATE USING (app_owner_scope(toko_id));

ALTER TABLE anggota_toko ENABLE ROW LEVEL SECURITY;
CREATE POLICY baca ON anggota_toko FOR SELECT USING (user_id = app_user_id() OR app_staff_scope(toko_id) OR app_is_admin());
CREATE POLICY buat ON anggota_toko FOR INSERT WITH CHECK (app_owner_scope(toko_id));
CREATE POLICY ubah ON anggota_toko FOR UPDATE USING (app_owner_scope(toko_id));
CREATE POLICY hapus ON anggota_toko FOR DELETE USING (app_owner_scope(toko_id) AND user_id <> app_user_id());

ALTER TABLE pendaftaran_pedagang ENABLE ROW LEVEL SECURITY;
CREATE POLICY baca ON pendaftaran_pedagang FOR SELECT USING (id::text = app_setting('pendaftaran_id') OR app_is_admin());
CREATE POLICY buat ON pendaftaran_pedagang FOR INSERT WITH CHECK (
  id::text = app_setting('pendaftaran_id') AND status = 'menunggu_otp' AND diproses_oleh IS NULL AND toko_id IS NULL);
CREATE POLICY verifikasi_otp ON pendaftaran_pedagang FOR UPDATE
  USING (id::text = app_setting('pendaftaran_id') AND status = 'menunggu_otp')
  WITH CHECK (status IN ('menunggu_otp', 'menunggu_verifikasi') AND diproses_oleh IS NULL);
CREATE POLICY tolak ON pendaftaran_pedagang FOR UPDATE
  USING (app_is_admin() AND status = 'menunggu_verifikasi')
  WITH CHECK (status = 'ditolak' AND diproses_oleh = app_user_id());

ALTER TABLE produk ENABLE ROW LEVEL SECURITY;
CREATE POLICY baca ON produk FOR SELECT USING (
  app_is_staff(toko_id) OR (aktif AND EXISTS (SELECT 1 FROM toko t WHERE t.id = produk.toko_id AND t.status = 'aktif')));
CREATE POLICY buat ON produk FOR INSERT WITH CHECK (app_staff_scope(toko_id));
CREATE POLICY ubah ON produk FOR UPDATE USING (app_staff_scope(toko_id));

ALTER TABLE harga_harian ENABLE ROW LEVEL SECURITY;
CREATE POLICY baca ON harga_harian FOR SELECT USING (
  app_is_staff(toko_id) OR EXISTS (SELECT 1 FROM produk p WHERE p.id = harga_harian.produk_id));
CREATE POLICY buat ON harga_harian FOR INSERT WITH CHECK (app_staff_scope(toko_id));
CREATE POLICY ubah ON harga_harian FOR UPDATE USING (app_staff_scope(toko_id));

ALTER TABLE pesanan ENABLE ROW LEVEL SECURITY;
CREATE POLICY baca ON pesanan FOR SELECT USING (
  app_staff_scope(toko_id) OR app_support_access(toko_id)
  OR pembeli_user_id = app_user_id() OR token_lacak_hash = app_setting('token_lacak_hash'));
CREATE POLICY buat_toko ON pesanan FOR INSERT WITH CHECK (app_staff_scope(toko_id));
CREATE POLICY buat_pembeli ON pesanan FOR INSERT WITH CHECK (
  token_lacak_hash = app_setting('token_lacak_hash')
  AND status = 'baru' AND sumber <> 'kasir' AND total_final IS NULL AND kode_ambil IS NULL AND percobaan_kode = 0
  AND dibatalkan_oleh IS NULL AND selesai_pada IS NULL
  AND (pembeli_user_id IS NULL OR pembeli_user_id = app_user_id())
  AND EXISTS (SELECT 1 FROM toko t WHERE t.id = pesanan.toko_id AND t.status = 'aktif' AND t.terima_pesanan_online));
CREATE POLICY ubah ON pesanan FOR UPDATE USING (app_staff_scope(toko_id));

ALTER TABLE item_pesanan ENABLE ROW LEVEL SECURITY;
-- The subquery is itself filtered by the policies on pesanan.
CREATE POLICY baca ON item_pesanan FOR SELECT USING (EXISTS (SELECT 1 FROM pesanan p WHERE p.id = item_pesanan.pesanan_id));
CREATE POLICY buat_toko ON item_pesanan FOR INSERT WITH CHECK (app_staff_scope(toko_id));
CREATE POLICY buat_pembeli ON item_pesanan FOR INSERT WITH CHECK (
  jumlah_final IS NULL AND subtotal_final IS NULL AND status = 'tersedia' AND EXISTS (
    SELECT 1 FROM pesanan p WHERE p.id = item_pesanan.pesanan_id AND p.status = 'baru'
      AND p.token_lacak_hash = app_setting('token_lacak_hash')));
CREATE POLICY ubah ON item_pesanan FOR UPDATE USING (app_staff_scope(toko_id));

ALTER TABLE pembayaran ENABLE ROW LEVEL SECURITY;
CREATE POLICY baca ON pembayaran FOR SELECT USING (
  app_staff_scope(toko_id) OR app_support_access(toko_id) OR EXISTS (
    SELECT 1 FROM pesanan p WHERE p.id = pembayaran.pesanan_id
      AND (p.pembeli_user_id = app_user_id() OR p.token_lacak_hash = app_setting('token_lacak_hash'))));
CREATE POLICY buat ON pembayaran FOR INSERT WITH CHECK (app_staff_scope(toko_id));
CREATE POLICY ubah ON pembayaran FOR UPDATE USING (app_staff_scope(toko_id));

ALTER TABLE pengeluaran ENABLE ROW LEVEL SECURITY;
CREATE POLICY baca ON pengeluaran FOR SELECT USING (app_staff_scope(toko_id) OR app_support_access(toko_id));
CREATE POLICY buat ON pengeluaran FOR INSERT WITH CHECK (app_staff_scope(toko_id) AND dicatat_oleh = app_user_id());
CREATE POLICY ubah ON pengeluaran FOR UPDATE USING (app_staff_scope(toko_id));

ALTER TABLE kas ENABLE ROW LEVEL SECURITY;
CREATE POLICY baca ON kas FOR SELECT USING (app_staff_scope(toko_id) OR app_support_access(toko_id));
CREATE POLICY buat ON kas FOR INSERT WITH CHECK (
  app_staff_scope(toko_id) AND (dicatat_oleh IS NULL OR dicatat_oleh = app_user_id()));

ALTER TABLE piutang ENABLE ROW LEVEL SECURITY;
CREATE POLICY baca ON piutang FOR SELECT USING (
  app_staff_scope(toko_id) OR app_support_access(toko_id) OR pelanggan_user_id = app_user_id());
CREATE POLICY buat ON piutang FOR INSERT WITH CHECK (app_staff_scope(toko_id) AND dicatat_oleh = app_user_id());

-- Billing is between the store and the platform, so admins see it without a support grant.
ALTER TABLE langganan ENABLE ROW LEVEL SECURITY;
CREATE POLICY baca ON langganan FOR SELECT USING (app_staff_scope(toko_id) OR app_is_admin());
ALTER TABLE tagihan ENABLE ROW LEVEL SECURITY;
CREATE POLICY baca ON tagihan FOR SELECT USING (app_owner_scope(toko_id) OR app_is_admin());

ALTER TABLE akses_support ENABLE ROW LEVEL SECURITY;
CREATE POLICY baca ON akses_support FOR SELECT USING (app_is_admin() OR app_owner_scope(toko_id));
CREATE POLICY buat ON akses_support FOR INSERT WITH CHECK (app_is_admin() AND admin_user_id = app_user_id());

ALTER TABLE audit_log ENABLE ROW LEVEL SECURITY;
CREATE POLICY baca ON audit_log FOR SELECT USING (app_is_admin() OR app_owner_scope(toko_id));
CREATE POLICY buat ON audit_log FOR INSERT WITH CHECK (pelaku_user_id IS NOT DISTINCT FROM app_user_id());

ALTER TABLE riwayat_pesanan ENABLE ROW LEVEL SECURITY;
CREATE POLICY baca ON riwayat_pesanan FOR SELECT USING (EXISTS (SELECT 1 FROM pesanan p WHERE p.id = riwayat_pesanan.pesanan_id));

----------------------------------------------------------------- immutability
CREATE FUNCTION tolak_perubahan() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION '% is append-only', TG_TABLE_NAME; END $$;

CREATE TRIGGER kas_tetap BEFORE UPDATE OR DELETE ON kas FOR EACH ROW EXECUTE FUNCTION tolak_perubahan();
CREATE TRIGGER kas_tanpa_truncate BEFORE TRUNCATE ON kas FOR EACH STATEMENT EXECUTE FUNCTION tolak_perubahan();
CREATE TRIGGER piutang_tetap BEFORE UPDATE OR DELETE ON piutang FOR EACH ROW EXECUTE FUNCTION tolak_perubahan();
CREATE TRIGGER piutang_tanpa_truncate BEFORE TRUNCATE ON piutang FOR EACH STATEMENT EXECUTE FUNCTION tolak_perubahan();
CREATE TRIGGER audit_tetap BEFORE UPDATE OR DELETE ON audit_log FOR EACH ROW EXECUTE FUNCTION tolak_perubahan();
CREATE TRIGGER audit_tanpa_truncate BEFORE TRUNCATE ON audit_log FOR EACH STATEMENT EXECUTE FUNCTION tolak_perubahan();
CREATE TRIGGER akses_support_tetap BEFORE UPDATE OR DELETE ON akses_support FOR EACH ROW EXECUTE FUNCTION tolak_perubahan();

CREATE FUNCTION cek_pembalik_kas() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM kas k WHERE k.id = NEW.membalik_id AND k.toko_id = NEW.toko_id
                 AND k.jumlah = NEW.jumlah AND k.arah <> NEW.arah AND k.membalik_id IS NULL) THEN
    RAISE EXCEPTION 'invalid reversal: it must mirror an original entry of the same store and amount';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER kas_pembalik BEFORE INSERT ON kas FOR EACH ROW WHEN (NEW.membalik_id IS NOT NULL)
  EXECUTE FUNCTION cek_pembalik_kas();

CREATE FUNCTION cek_pembalik_piutang() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM piutang p WHERE p.id = NEW.membalik_id AND p.toko_id = NEW.toko_id
                 AND p.jumlah = NEW.jumlah AND p.jenis <> NEW.jenis AND p.membalik_id IS NULL) THEN
    RAISE EXCEPTION 'invalid reversal: it must mirror an original entry of the same store and amount';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER piutang_pembalik BEFORE INSERT ON piutang FOR EACH ROW WHEN (NEW.membalik_id IS NOT NULL)
  EXECUTE FUNCTION cek_pembalik_piutang();

CREATE FUNCTION cek_batal_pengeluaran() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'pengeluaran cannot be deleted'; END IF;
  IF OLD.dibatalkan_pada IS NOT NULL THEN RAISE EXCEPTION 'expense is already voided'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER pengeluaran_batal BEFORE UPDATE OR DELETE ON pengeluaran FOR EACH ROW EXECUTE FUNCTION cek_batal_pengeluaran();

CREATE FUNCTION catat_akses_support() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  INSERT INTO audit_log (pelaku_user_id, peran_pelaku, aksi, kategori, toko_id, objek_tipe, objek_id, alasan, nomor_tiket)
  VALUES (NEW.admin_user_id, 'admin_platform', 'keuangan.dibuka_support', 'akses_support', NEW.toko_id,
          'akses_support', NEW.id::text, NEW.alasan, NEW.nomor_tiket);
  RETURN NEW;
END $$;
CREATE TRIGGER akses_support_tercatat AFTER INSERT ON akses_support FOR EACH ROW EXECUTE FUNCTION catat_akses_support();

CREATE FUNCTION catat_riwayat_pesanan() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'INSERT' OR NEW.status IS DISTINCT FROM OLD.status THEN
    INSERT INTO riwayat_pesanan (pesanan_id, toko_id, status, diubah_oleh)
    VALUES (NEW.id, NEW.toko_id, NEW.status, app_user_id());
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER pesanan_riwayat AFTER INSERT OR UPDATE ON pesanan FOR EACH ROW EXECUTE FUNCTION catat_riwayat_pesanan();

---------------------------------------------------------- privileged actions
-- Used after the OTP has been verified by the API.
CREATE FUNCTION auth_cari_atau_buat_pengguna(p_no_wa text, p_nama text) RETURNS uuid
LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$
  INSERT INTO pengguna (no_wa, nama) VALUES (p_no_wa, p_nama)
  ON CONFLICT (no_wa) DO UPDATE SET no_wa = excluded.no_wa
  RETURNING id
$$;

CREATE FUNCTION setujui_pendaftaran(p_id uuid, p_slug text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  daftar pendaftaran_pedagang%ROWTYPE;
  v_user uuid;
  v_toko uuid;
BEGIN
  IF NOT app_is_admin() THEN RAISE EXCEPTION 'only a platform admin can approve'; END IF;
  SELECT * INTO daftar FROM pendaftaran_pedagang WHERE id = p_id FOR UPDATE;
  IF daftar.status IS DISTINCT FROM 'menunggu_verifikasi' THEN
    RAISE EXCEPTION 'registration is not awaiting verification';
  END IF;

  v_user := auth_cari_atau_buat_pengguna(daftar.no_wa, daftar.nama);
  INSERT INTO toko (slug, nama, pasar_id, jenis_dagangan, no_wa)
    VALUES (p_slug, daftar.nama_toko, daftar.pasar_id, daftar.jenis_dagangan, daftar.no_wa) RETURNING id INTO v_toko;
  INSERT INTO anggota_toko (user_id, toko_id, peran) VALUES (v_user, v_toko, 'pemilik');
  INSERT INTO langganan (toko_id, uji_coba_sampai) VALUES (v_toko, now() + interval '30 days');
  UPDATE pendaftaran_pedagang
    SET status = 'disetujui', toko_id = v_toko, diproses_oleh = app_user_id(), diproses_pada = now()
    WHERE id = p_id;
  INSERT INTO audit_log (pelaku_user_id, peran_pelaku, aksi, kategori, toko_id, objek_tipe, objek_id)
    VALUES (app_user_id(), 'admin_platform', 'pendaftaran.disetujui', 'akun', v_toko, 'pendaftaran_pedagang', p_id::text);
  RETURN v_toko;
END $$;

-- Buyers get no UPDATE policy; cancelling is the one change they may make.
-- The status list is checked against packages/shared by the RLS tests.
CREATE FUNCTION batalkan_pesanan_pembeli(p_id uuid, p_alasan text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_status status_pesanan;
BEGIN
  SELECT status INTO v_status FROM pesanan
    WHERE id = p_id AND (token_lacak_hash = app_setting('token_lacak_hash') OR pembeli_user_id = app_user_id())
    FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'order not found'; END IF;
  IF v_status NOT IN ('baru', 'konfirmasi_harga', 'menunggu_bayar', 'bayar_saat_ambil') THEN
    RAISE EXCEPTION 'order cannot be cancelled by the buyer';
  END IF;
  UPDATE pesanan SET status = 'dibatalkan', dibatalkan_oleh = 'pembeli', alasan_batal = p_alasan, diperbarui_pada = now()
    WHERE id = p_id;
END $$;

REVOKE ALL ON FUNCTION auth_cari_atau_buat_pengguna(text, text), setujui_pendaftaran(uuid, text),
  batalkan_pesanan_pembeli(uuid, text), catat_akses_support(), catat_riwayat_pesanan() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION auth_cari_atau_buat_pengguna(text, text), setujui_pendaftaran(uuid, text),
  batalkan_pesanan_pembeli(uuid, text) TO bakulanku_app;
