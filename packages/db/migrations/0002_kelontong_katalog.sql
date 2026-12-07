CREATE TYPE "public"."jenis_produk" AS ENUM('timbang', 'satuan', 'kemasan');--> statement-breakpoint
CREATE TABLE "kategori" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"toko_id" uuid NOT NULL,
	"nama" text NOT NULL,
	"urutan" integer DEFAULT 0 NOT NULL,
	"tembakau" boolean DEFAULT false NOT NULL,
	"dibuat_pada" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "kategori_id_toko" UNIQUE("id","toko_id"),
	CONSTRAINT "kategori_nama_diisi" CHECK (length(trim("kategori"."nama")) > 0)
);
--> statement-breakpoint
CREATE TABLE "produk_satuan" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"toko_id" uuid NOT NULL,
	"produk_id" uuid NOT NULL,
	"nama" text NOT NULL,
	"isi" numeric(12, 3) NOT NULL,
	"harga" bigint,
	"harga_grosir" bigint,
	"min_grosir" numeric(10, 3),
	"dasar" boolean DEFAULT false NOT NULL,
	"aktif" boolean DEFAULT true NOT NULL,
	"dibuat_pada" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "produk_satuan_id_toko" UNIQUE("id","toko_id"),
	CONSTRAINT "produk_satuan_nama" UNIQUE("produk_id","nama"),
	CONSTRAINT "satuan_nama_rapi" CHECK ("produk_satuan"."nama" = lower(trim("produk_satuan"."nama")) AND length("produk_satuan"."nama") BETWEEN 1 AND 20),
	CONSTRAINT "satuan_isi_positif" CHECK ("produk_satuan"."isi" > 0),
	CONSTRAINT "satuan_dasar_utuh" CHECK (NOT "produk_satuan"."dasar" OR ("produk_satuan"."isi" = 1 AND "produk_satuan"."aktif")),
	CONSTRAINT "satuan_tambahan_berharga" CHECK ("produk_satuan"."dasar" OR "produk_satuan"."harga" IS NOT NULL),
	CONSTRAINT "satuan_harga_positif" CHECK (("produk_satuan"."harga" IS NULL OR "produk_satuan"."harga" > 0) AND ("produk_satuan"."harga_grosir" IS NULL OR "produk_satuan"."harga_grosir" > 0)),
	CONSTRAINT "satuan_grosir_lengkap" CHECK (("produk_satuan"."harga_grosir" IS NULL) = ("produk_satuan"."min_grosir" IS NULL)
    AND ("produk_satuan"."min_grosir" IS NULL OR "produk_satuan"."min_grosir" > 0))
);
--> statement-breakpoint
ALTER TABLE "item_pesanan" ALTER COLUMN "satuan" SET DATA TYPE text;--> statement-breakpoint
ALTER TABLE "produk" ALTER COLUMN "kategori" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "produk" ALTER COLUMN "satuan" SET DATA TYPE text;--> statement-breakpoint
ALTER TABLE "produk" ADD COLUMN "kategori_id" uuid;--> statement-breakpoint
ALTER TABLE "produk" ADD COLUMN "jenis" "jenis_produk";--> statement-breakpoint
ALTER TABLE "produk" ADD COLUMN "barcode" text;--> statement-breakpoint
ALTER TABLE "produk" ADD COLUMN "tembakau" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "produk" ADD COLUMN "lacak_stok" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "kategori" ADD CONSTRAINT "kategori_toko_id_toko_id_fk" FOREIGN KEY ("toko_id") REFERENCES "public"."toko"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "produk_satuan" ADD CONSTRAINT "produk_satuan_toko_id_toko_id_fk" FOREIGN KEY ("toko_id") REFERENCES "public"."toko"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "produk_satuan" ADD CONSTRAINT "produk_satuan_produk_fk" FOREIGN KEY ("produk_id","toko_id") REFERENCES "public"."produk"("id","toko_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "kategori_nama_unik" ON "kategori" USING btree ("toko_id",lower("nama"));--> statement-breakpoint
CREATE UNIQUE INDEX "produk_satuan_satu_dasar" ON "produk_satuan" USING btree ("produk_id") WHERE dasar;--> statement-breakpoint
ALTER TABLE "produk" ADD CONSTRAINT "produk_kategori_fk" FOREIGN KEY ("kategori_id","toko_id") REFERENCES "public"."kategori"("id","toko_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "produk_barcode_per_toko" ON "produk" USING btree ("toko_id","barcode") WHERE barcode IS NOT NULL;--> statement-breakpoint
ALTER TABLE "produk" ADD CONSTRAINT "produk_satuan_rapi" CHECK ("produk"."satuan" = lower(trim("produk"."satuan")) AND length("produk"."satuan") BETWEEN 1 AND 20);--> statement-breakpoint
ALTER TABLE "produk" ADD CONSTRAINT "kemasan_lacak_stok" CHECK ("produk"."jenis" <> 'kemasan' OR "produk"."lacak_stok");--> statement-breakpoint
--> statement-breakpoint
-- Everything below is hand-written: backfill, Row-Level Security, grants, triggers and functions.

-- Same list as DEFAULT_CATEGORIES in packages/shared; a test compares them.
CREATE FUNCTION buat_kategori_bawaan(p_toko uuid) RETURNS void
LANGUAGE sql SET search_path = public, pg_temp AS $$
  INSERT INTO kategori (toko_id, nama, urutan, tembakau)
  SELECT p_toko, bawaan.nama, bawaan.urutan, bawaan.nama = 'Rokok'
  FROM unnest(ARRAY['Sayur & buah', 'Daging, ayam & ikan', 'Bumbu & rempah', 'Telur', 'Beras & tepung', 'Minyak & gula',
    'Mi & makanan instan', 'Kopi, teh & minuman', 'Sabun & perawatan diri', 'Kebutuhan rumah tangga', 'Rokok', 'Lainnya'])
    WITH ORDINALITY AS bawaan(nama, urutan)
  ON CONFLICT DO NOTHING
$$;
REVOKE ALL ON FUNCTION buat_kategori_bawaan(uuid) FROM PUBLIC;
--> statement-breakpoint
------------------------------------------------------------ existing data
UPDATE produk SET jenis = CASE WHEN satuan = 'kg' THEN 'timbang' ELSE 'satuan' END::jenis_produk;
SELECT buat_kategori_bawaan(id) FROM toko;
--> statement-breakpoint
-- Cigarettes first, so their old category text does not become a category of its own.
-- Each one is reported: a wrong guess (an ashtray, say) must be fixed by hand before C07 locks the flag.
DO $$
DECLARE baris record;
BEGIN
  FOR baris IN
    UPDATE produk p SET tembakau = true, kategori_id = k.id
    FROM kategori k, toko t
    WHERE k.toko_id = p.toko_id AND k.tembakau AND t.id = p.toko_id
      AND concat_ws(' ', p.nama, p.kategori) ~* '(rokok|tembakau)'
    RETURNING p.id, p.toko_id, p.nama, t.slug
  LOOP
    RAISE WARNING 'Produk ditandai tembakau, mohon periksa: "%" di toko %', baris.nama, baris.slug;
    INSERT INTO audit_log (peran_pelaku, aksi, kategori, toko_id, objek_tipe, objek_id, alasan)
    VALUES ('sistem', 'produk.ditandai_tembakau', 'pengaturan', baris.toko_id, 'produk', baris.id::text,
            'Migrasi CR-01: nama atau kategori lama menyebut rokok/tembakau');
  END LOOP;
END $$;
--> statement-breakpoint
-- Old category text without a matching default becomes the store's own category.
INSERT INTO kategori (toko_id, nama, urutan)
SELECT toko_id, (array_agg(trim(kategori) ORDER BY trim(kategori) COLLATE "C"))[1], 100
FROM produk
WHERE kategori_id IS NULL AND trim(coalesce(kategori, '')) <> ''
GROUP BY toko_id, lower(trim(kategori))
ON CONFLICT DO NOTHING;

UPDATE produk p SET kategori_id = k.id FROM kategori k
WHERE p.kategori_id IS NULL AND k.toko_id = p.toko_id
  AND lower(k.nama) = lower(coalesce(nullif(trim(p.kategori), ''), 'Lainnya'));

INSERT INTO produk_satuan (toko_id, produk_id, nama, isi, dasar)
SELECT toko_id, id, satuan, 1, true FROM produk;
--> statement-breakpoint
ALTER TABLE "produk" ALTER COLUMN "jenis" SET NOT NULL;
--> statement-breakpoint
DROP TYPE "public"."satuan";
--> statement-breakpoint
------------------------------------------------------------ base unit
-- Every product has exactly one base unit, named like produk.satuan.
CREATE FUNCTION selaraskan_satuan_dasar() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO produk_satuan (toko_id, produk_id, nama, isi, dasar) VALUES (NEW.toko_id, NEW.id, NEW.satuan, 1, true);
  ELSIF NEW.satuan IS DISTINCT FROM OLD.satuan THEN
    UPDATE produk_satuan SET nama = NEW.satuan WHERE produk_id = NEW.id AND dasar;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER produk_satuan_dasar AFTER INSERT OR UPDATE OF satuan ON produk
  FOR EACH ROW EXECUTE FUNCTION selaraskan_satuan_dasar();

CREATE FUNCTION cek_nama_satuan_dasar() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.nama IS DISTINCT FROM (SELECT satuan FROM produk WHERE id = NEW.produk_id) THEN
    RAISE EXCEPTION 'the base unit is named by produk.satuan';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER satuan_dasar_senama BEFORE INSERT OR UPDATE OF nama ON produk_satuan
  FOR EACH ROW WHEN (NEW.dasar) EXECUTE FUNCTION cek_nama_satuan_dasar();
--> statement-breakpoint
------------------------------------------------------------ access
GRANT SELECT, INSERT ON kategori, produk_satuan TO bakulanku_app;
-- `tembakau` and `dasar` are deliberately not updatable.
GRANT UPDATE (nama, urutan) ON kategori TO bakulanku_app;
GRANT UPDATE (nama, isi, harga, harga_grosir, min_grosir, aktif) ON produk_satuan TO bakulanku_app;
GRANT UPDATE (jenis, kategori_id, barcode, lacak_stok) ON produk TO bakulanku_app;

ALTER TABLE kategori ENABLE ROW LEVEL SECURITY;
CREATE POLICY baca ON kategori FOR SELECT USING (
  app_is_staff(toko_id)
  OR (NOT tembakau AND EXISTS (SELECT 1 FROM toko t WHERE t.id = kategori.toko_id AND t.status = 'aktif')));
CREATE POLICY buat ON kategori FOR INSERT WITH CHECK (app_staff_scope(toko_id));
CREATE POLICY ubah ON kategori FOR UPDATE USING (app_staff_scope(toko_id));

ALTER TABLE produk_satuan ENABLE ROW LEVEL SECURITY;
-- The subquery is itself filtered by the policies on produk (and so by the store's status).
CREATE POLICY baca ON produk_satuan FOR SELECT USING (
  app_is_staff(toko_id) OR (aktif AND EXISTS (SELECT 1 FROM produk p WHERE p.id = produk_satuan.produk_id)));
CREATE POLICY buat ON produk_satuan FOR INSERT WITH CHECK (app_staff_scope(toko_id));
CREATE POLICY ubah ON produk_satuan FOR UPDATE USING (app_staff_scope(toko_id));
--> statement-breakpoint
-- Same as in 0001, plus the default categories. Grants are kept by CREATE OR REPLACE.
CREATE OR REPLACE FUNCTION setujui_pendaftaran(p_id uuid, p_slug text) RETURNS uuid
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
  PERFORM buat_kategori_bawaan(v_toko);
  INSERT INTO langganan (toko_id, uji_coba_sampai) VALUES (v_toko, now() + interval '30 days');
  UPDATE pendaftaran_pedagang
    SET status = 'disetujui', toko_id = v_toko, diproses_oleh = app_user_id(), diproses_pada = now()
    WHERE id = p_id;
  INSERT INTO audit_log (pelaku_user_id, peran_pelaku, aksi, kategori, toko_id, objek_tipe, objek_id)
    VALUES (app_user_id(), 'admin_platform', 'pendaftaran.disetujui', 'akun', v_toko, 'pendaftaran_pedagang', p_id::text);
  RETURN v_toko;
END $$;
