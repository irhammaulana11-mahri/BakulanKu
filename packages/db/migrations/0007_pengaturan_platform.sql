CREATE TABLE "pengaturan_platform" (
	"id" boolean PRIMARY KEY DEFAULT true NOT NULL,
	"no_wa_bantuan" text,
	"diubah_pada" timestamp with time zone DEFAULT now() NOT NULL,
	"diubah_oleh" uuid,
	CONSTRAINT "pengaturan_satu_baris" CHECK ("pengaturan_platform"."id"),
	CONSTRAINT "pengaturan_nomor_valid" CHECK ("pengaturan_platform"."no_wa_bantuan" ~ '^\+628[0-9]{7,12}$')
);
--> statement-breakpoint
ALTER TABLE "pengaturan_platform" ADD CONSTRAINT "pengaturan_platform_diubah_oleh_pengguna_id_fk" FOREIGN KEY ("diubah_oleh") REFERENCES "public"."pengguna"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
-- T31: the one row. The application can read and change it, never add or remove it.
INSERT INTO pengaturan_platform DEFAULT VALUES;
GRANT SELECT ON pengaturan_platform TO bakulanku_app;
GRANT UPDATE (no_wa_bantuan, diubah_pada, diubah_oleh) ON pengaturan_platform TO bakulanku_app;
ALTER TABLE pengaturan_platform ENABLE ROW LEVEL SECURITY;
CREATE POLICY baca ON pengaturan_platform FOR SELECT USING (true);
CREATE POLICY ubah ON pengaturan_platform FOR UPDATE USING (app_is_admin())
  WITH CHECK (app_is_admin() AND diubah_oleh = app_user_id());
--> statement-breakpoint
CREATE FUNCTION catat_pengaturan_platform() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  INSERT INTO audit_log (pelaku_user_id, peran_pelaku, aksi, kategori, objek_tipe, detail)
  VALUES (app_user_id(), 'admin_platform', 'platform.nomor_bantuan_diubah', 'pengaturan', 'pengaturan_platform',
          jsonb_build_object('sebelum', OLD.no_wa_bantuan, 'sesudah', NEW.no_wa_bantuan));
  RETURN NEW;
END $$;
CREATE TRIGGER pengaturan_tercatat AFTER UPDATE ON pengaturan_platform FOR EACH ROW
  WHEN (OLD.no_wa_bantuan IS DISTINCT FROM NEW.no_wa_bantuan) EXECUTE FUNCTION catat_pengaturan_platform();
