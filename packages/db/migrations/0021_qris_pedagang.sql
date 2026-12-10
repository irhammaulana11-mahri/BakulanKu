CREATE TABLE "qris_toko" (
	"toko_id" uuid PRIMARY KEY NOT NULL,
	"payload" text NOT NULL,
	"nama_merchant" text NOT NULL,
	"diubah_oleh" uuid NOT NULL,
	"diubah_pada" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "qris_payload_panjang" CHECK (char_length("qris_toko"."payload") between 40 and 600)
);
--> statement-breakpoint
ALTER TABLE "qris_toko" ADD CONSTRAINT "qris_toko_toko_id_toko_id_fk" FOREIGN KEY ("toko_id") REFERENCES "public"."toko"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "qris_toko" ADD CONSTRAINT "qris_toko_diubah_oleh_pengguna_id_fk" FOREIGN KEY ("diubah_oleh") REFERENCES "public"."pengguna"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
-- Feature 7, option A (approved by the PO on 10 Dec 2026): the merchant's own static QRIS. Only the owner reads and changes it
-- (and support under an access grant, read only). Buyers get it through `qris_toko_publik`, which the API calls only for an
-- order the buyer can already see.
GRANT SELECT, INSERT, DELETE ON qris_toko TO bakulanku_app;
GRANT UPDATE (payload, nama_merchant, diubah_oleh, diubah_pada) ON qris_toko TO bakulanku_app;
ALTER TABLE qris_toko ENABLE ROW LEVEL SECURITY;
CREATE POLICY baca ON qris_toko FOR SELECT USING (app_owner_scope(toko_id) OR app_support_access(toko_id));
CREATE POLICY buat ON qris_toko FOR INSERT WITH CHECK (app_owner_scope(toko_id));
CREATE POLICY ubah ON qris_toko FOR UPDATE USING (app_owner_scope(toko_id));
CREATE POLICY hapus ON qris_toko FOR DELETE USING (app_owner_scope(toko_id));
CREATE FUNCTION qris_toko_publik(p_toko uuid) RETURNS TABLE (payload text, nama_merchant text)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT q.payload, q.nama_merchant FROM qris_toko q JOIN toko t ON t.id = q.toko_id AND t.status = 'aktif' WHERE q.toko_id = p_toko
$$;
REVOKE ALL ON FUNCTION qris_toko_publik(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION qris_toko_publik(uuid) TO bakulanku_app;
