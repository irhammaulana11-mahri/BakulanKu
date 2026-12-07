CREATE TYPE "public"."persetujuan_pengganti" AS ENUM('menunggu', 'disetujui', 'ditolak');--> statement-breakpoint
CREATE TABLE "item_pesanan_modal" (
	"item_pesanan_id" uuid PRIMARY KEY NOT NULL,
	"toko_id" uuid NOT NULL,
	"hpp" bigint,
	CONSTRAINT "modal_tidak_negatif" CHECK ("item_pesanan_modal"."hpp" IS NULL OR "item_pesanan_modal"."hpp" >= 0)
);
--> statement-breakpoint
ALTER TABLE "item_pesanan" ADD COLUMN "produk_satuan_id" uuid;--> statement-breakpoint
ALTER TABLE "item_pesanan" ADD COLUMN "isi_dasar" numeric(12, 3) DEFAULT '1' NOT NULL;--> statement-breakpoint
ALTER TABLE "item_pesanan" ADD COLUMN "boleh_diganti" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "item_pesanan" ADD COLUMN "menggantikan_item_id" uuid;--> statement-breakpoint
ALTER TABLE "item_pesanan" ADD COLUMN "persetujuan" "persetujuan_pengganti";--> statement-breakpoint
ALTER TABLE "toko" ADD COLUMN "terima_otomatis" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "item_pesanan_modal" ADD CONSTRAINT "item_pesanan_modal_toko_id_toko_id_fk" FOREIGN KEY ("toko_id") REFERENCES "public"."toko"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "item_pesanan_modal" ADD CONSTRAINT "modal_item_fk" FOREIGN KEY ("item_pesanan_id","toko_id") REFERENCES "public"."item_pesanan"("id","toko_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "item_pesanan" ADD CONSTRAINT "item_satuan_fk" FOREIGN KEY ("produk_satuan_id","toko_id") REFERENCES "public"."produk_satuan"("id","toko_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "item_pesanan" ADD CONSTRAINT "item_pengganti_fk" FOREIGN KEY ("menggantikan_item_id","toko_id") REFERENCES "public"."item_pesanan"("id","toko_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "item_satu_pengganti" ON "item_pesanan" USING btree ("menggantikan_item_id") WHERE menggantikan_item_id IS NOT NULL;--> statement-breakpoint
CREATE INDEX "item_produk_idx" ON "item_pesanan" USING btree ("produk_id");--> statement-breakpoint
ALTER TABLE "item_pesanan" ADD CONSTRAINT "item_isi_positif" CHECK ("item_pesanan"."isi_dasar" > 0);--> statement-breakpoint
ALTER TABLE "item_pesanan" ADD CONSTRAINT "pengganti_berpasangan" CHECK (("item_pesanan"."menggantikan_item_id" IS NULL) = ("item_pesanan"."persetujuan" IS NULL));--> statement-breakpoint
ALTER TABLE "item_pesanan" ADD CONSTRAINT "pengganti_ditolak_gratis" CHECK ("item_pesanan"."persetujuan" IS DISTINCT FROM 'ditolak' OR "item_pesanan"."subtotal_final" = 0);
--> statement-breakpoint
-- Everything below is hand-written: triggers, functions, grants and Row-Level Security.
-- The conversion on a line comes from the unit itself, never from the caller.
CREATE FUNCTION salin_isi_satuan() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.produk_satuan_id IS NULL THEN
    NEW.isi_dasar := 1;
  ELSE
    SELECT isi INTO NEW.isi_dasar FROM produk_satuan WHERE id = NEW.produk_satuan_id AND produk_id = NEW.produk_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'the sale unit does not belong to the product'; END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER item_isi_satuan BEFORE INSERT ON item_pesanan FOR EACH ROW EXECUTE FUNCTION salin_isi_satuan();

-- AFTER, so that Row-Level Security has already refused anyone who may not insert at all.
CREATE FUNCTION cek_pengganti_baru() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.persetujuan IS DISTINCT FROM 'menunggu' THEN RAISE EXCEPTION 'a substitute starts unanswered'; END IF;
  IF NEW.jumlah_final IS NULL OR NEW.subtotal_final IS NULL THEN
    RAISE EXCEPTION 'a substitute needs a final quantity and price';
  END IF;
  PERFORM 1 FROM item_pesanan
    WHERE id = NEW.menggantikan_item_id AND pesanan_id = NEW.pesanan_id AND boleh_diganti AND menggantikan_item_id IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'the buyer did not allow a substitute for this line'; END IF;
  -- Locked, so the order cannot move on while the offer is being added.
  PERFORM 1 FROM pesanan WHERE id = NEW.pesanan_id AND status IN ('baru', 'konfirmasi_harga') FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'a substitute can no longer be offered for this order'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER item_pengganti_baru AFTER INSERT ON item_pesanan FOR EACH ROW
  WHEN (NEW.menggantikan_item_id IS NOT NULL OR NEW.persetujuan IS NOT NULL) EXECUTE FUNCTION cek_pengganti_baru();

-- What the buyer saw is what is charged. Approval only comes from jawab_pengganti, which runs as
-- the table owner; staff may withdraw an offer or zero a line that turns out to be unavailable.
CREATE FUNCTION jaga_pengganti() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.persetujuan IS DISTINCT FROM OLD.persetujuan THEN
    IF OLD.persetujuan <> 'menunggu' THEN RAISE EXCEPTION 'substitute is already answered'; END IF;
    IF NEW.persetujuan = 'disetujui'
       AND current_user <> (SELECT pg_get_userbyid(relowner) FROM pg_class WHERE oid = TG_RELID) THEN
      RAISE EXCEPTION 'only the buyer can approve a substitute';
    END IF;
  END IF;
  IF NEW.harga_satuan IS DISTINCT FROM OLD.harga_satuan
     OR (NEW.jumlah_final IS DISTINCT FROM OLD.jumlah_final AND NEW.jumlah_final IS DISTINCT FROM 0)
     OR (NEW.subtotal_final IS DISTINCT FROM OLD.subtotal_final AND NEW.subtotal_final IS DISTINCT FROM 0) THEN
    RAISE EXCEPTION 'an offered substitute cannot be repriced';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER item_pengganti_tetap BEFORE UPDATE ON item_pesanan FOR EACH ROW
  WHEN (OLD.persetujuan IS NOT NULL) EXECUTE FUNCTION jaga_pengganti();

CREATE FUNCTION cek_pengganti_terjawab() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM item_pesanan WHERE pesanan_id = NEW.id AND persetujuan = 'menunggu') THEN
    RAISE EXCEPTION 'order is still waiting for the buyer to answer a substitute';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER pesanan_tunggu_pengganti BEFORE UPDATE OF status ON pesanan FOR EACH ROW
  WHEN (NEW.status IS DISTINCT FROM OLD.status AND NEW.status NOT IN ('baru', 'konfirmasi_harga', 'dibatalkan'))
  EXECUTE FUNCTION cek_pengganti_terjawab();
--> statement-breakpoint
-- Buyers have no UPDATE policy. Answering recalculates the total and, after the last answer,
-- moves the order on, all in one transaction (transitions as in packages/shared).
CREATE FUNCTION jawab_pengganti(p_item uuid, p_setuju boolean) RETURNS status_pesanan
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_pesanan pesanan%ROWTYPE;
  v_item item_pesanan%ROWTYPE;
  v_status status_pesanan;
BEGIN
  IF p_setuju IS NULL THEN RAISE EXCEPTION 'an answer is required'; END IF;
  SELECT p.* INTO v_pesanan FROM pesanan p JOIN item_pesanan i ON i.pesanan_id = p.id
    WHERE i.id = p_item AND i.menggantikan_item_id IS NOT NULL
      AND (p.token_lacak_hash = app_setting('token_lacak_hash') OR p.pembeli_user_id = app_user_id())
    FOR UPDATE OF p;
  IF NOT FOUND THEN RAISE EXCEPTION 'substitute not found'; END IF;
  IF v_pesanan.status <> 'konfirmasi_harga' THEN RAISE EXCEPTION 'order is not waiting for an answer'; END IF;
  SELECT * INTO v_item FROM item_pesanan WHERE id = p_item FOR UPDATE;
  IF v_item.persetujuan <> 'menunggu' THEN RAISE EXCEPTION 'substitute is already answered'; END IF;

  IF p_setuju THEN
    UPDATE item_pesanan SET persetujuan = 'disetujui' WHERE id = p_item;
  ELSE
    UPDATE item_pesanan SET persetujuan = 'ditolak', status = 'habis', jumlah_final = 0, subtotal_final = 0
      WHERE id = p_item;
    UPDATE item_pesanan SET status = 'habis', jumlah_final = 0, subtotal_final = 0
      WHERE id = v_item.menggantikan_item_id;
  END IF;

  IF EXISTS (SELECT 1 FROM item_pesanan WHERE pesanan_id = v_pesanan.id AND subtotal_final IS NULL) THEN
    RAISE EXCEPTION 'order is not fully priced';
  END IF;

  v_status := CASE
    WHEN EXISTS (SELECT 1 FROM item_pesanan WHERE pesanan_id = v_pesanan.id AND persetujuan = 'menunggu')
      THEN 'konfirmasi_harga'
    WHEN NOT EXISTS (SELECT 1 FROM item_pesanan WHERE pesanan_id = v_pesanan.id AND status = 'tersedia' AND jumlah_final > 0)
      THEN 'dibatalkan'
    WHEN v_pesanan.metode_bayar = 'qris' THEN 'menunggu_bayar'
    ELSE 'bayar_saat_ambil'
  END::status_pesanan;

  UPDATE pesanan SET
    status = v_status,
    total_final = (SELECT sum(subtotal_final) FROM item_pesanan WHERE pesanan_id = v_pesanan.id),
    dibatalkan_oleh = CASE WHEN v_status = 'dibatalkan' THEN 'sistem'::pelaku_pesanan END,
    alasan_batal = CASE WHEN v_status = 'dibatalkan' THEN 'Semua barang habis atau pengganti ditolak' END,
    diperbarui_pada = now()
  WHERE id = v_pesanan.id;
  RETURN v_status;
END $$;
--> statement-breakpoint
-- Same statuses as STOCK_RESERVING_STATUSES in packages/shared; a test compares them.
CREATE FUNCTION stok_dicadangkan(p_produk uuid) RETURNS numeric LANGUAGE sql STABLE SET search_path = public, pg_temp AS $$
  SELECT coalesce(sum(coalesce(i.jumlah_final, i.jumlah_diminta) * i.isi_dasar), 0)
  FROM item_pesanan i JOIN pesanan p ON p.id = i.pesanan_id
  WHERE i.produk_id = p_produk AND i.status = 'tersedia'
    AND p.status IN ('menunggu_bayar', 'bayar_saat_ambil', 'disiapkan', 'siap_diambil')
$$;

-- For the public catalog: yes or no per sale unit, never a stock figure.
CREATE FUNCTION ketersediaan_produk(p_toko uuid)
RETURNS TABLE (produk_id uuid, produk_satuan_id uuid, tersedia boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT p.id, u.id, p.stok_tersedia AND (NOT p.lacak_stok OR CASE
      WHEN p.jenis = 'timbang' AND u.dasar THEN b.stok - stok_dicadangkan(p.id) > 0
      ELSE b.stok - stok_dicadangkan(p.id) >= u.isi
    END)
  FROM produk p
  JOIN toko t ON t.id = p.toko_id AND t.status = 'aktif'
  JOIN produk_satuan u ON u.produk_id = p.id AND u.aktif
  JOIN produk_stok b ON b.produk_id = p.id
  WHERE p.toko_id = p_toko AND p.aktif AND NOT p.tembakau
$$;

REVOKE ALL ON FUNCTION jawab_pengganti(uuid, boolean), stok_dicadangkan(uuid), ketersediaan_produk(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION jawab_pengganti(uuid, boolean), ketersediaan_produk(uuid) TO bakulanku_app;
--> statement-breakpoint
GRANT SELECT, INSERT ON item_pesanan_modal TO bakulanku_app;
GRANT UPDATE (terima_otomatis) ON toko TO bakulanku_app;
-- A substitute is a new line, so what the buyer asked for can no longer be overwritten.
REVOKE UPDATE (produk_id, nama_produk, satuan) ON item_pesanan FROM bakulanku_app;
GRANT UPDATE (persetujuan) ON item_pesanan TO bakulanku_app;

ALTER TABLE item_pesanan_modal ENABLE ROW LEVEL SECURITY;
CREATE POLICY baca ON item_pesanan_modal FOR SELECT USING (app_staff_scope(toko_id));
CREATE POLICY buat ON item_pesanan_modal FOR INSERT WITH CHECK (app_staff_scope(toko_id));

DROP POLICY buat_pembeli ON item_pesanan;
CREATE POLICY buat_pembeli ON item_pesanan FOR INSERT WITH CHECK (
  jumlah_final IS NULL AND subtotal_final IS NULL AND status = 'tersedia'
  AND menggantikan_item_id IS NULL AND persetujuan IS NULL AND EXISTS (
    SELECT 1 FROM pesanan p WHERE p.id = item_pesanan.pesanan_id AND p.status = 'baru'
      AND p.token_lacak_hash = app_setting('token_lacak_hash')));
