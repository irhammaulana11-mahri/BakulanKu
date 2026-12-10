ALTER TABLE "pengaturan_platform" ADD COLUMN "nama_aplikasi" text;--> statement-breakpoint
ALTER TABLE "pengaturan_platform" ADD COLUMN "deskripsi" text;--> statement-breakpoint
ALTER TABLE "pengaturan_platform" ADD COLUMN "email_pic" text;--> statement-breakpoint
ALTER TABLE "pengaturan_platform" ADD CONSTRAINT "pengaturan_nama_valid" CHECK (char_length("pengaturan_platform"."nama_aplikasi") BETWEEN 2 AND 60);--> statement-breakpoint
ALTER TABLE "pengaturan_platform" ADD CONSTRAINT "pengaturan_deskripsi_valid" CHECK (char_length("pengaturan_platform"."deskripsi") BETWEEN 10 AND 200);--> statement-breakpoint
ALTER TABLE "pengaturan_platform" ADD CONSTRAINT "pengaturan_email_valid" CHECK ("pengaturan_platform"."email_pic" ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' AND char_length("pengaturan_platform"."email_pic") <= 120);--> statement-breakpoint
-- The three new settings are shown in the public footer. The application may change them (an admin only, by the policy of 0007) and never anything else of the row.
GRANT UPDATE (nama_aplikasi, deskripsi, email_pic) ON pengaturan_platform TO bakulanku_app;
--> statement-breakpoint
CREATE FUNCTION catat_profil_platform() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  INSERT INTO audit_log (pelaku_user_id, peran_pelaku, aksi, kategori, objek_tipe, detail)
  VALUES (app_user_id(), 'admin_platform', 'platform.profil_diubah', 'pengaturan', 'pengaturan_platform',
          jsonb_build_object(
            'sebelum', jsonb_build_object('nama_aplikasi', OLD.nama_aplikasi, 'deskripsi', OLD.deskripsi, 'email_pic', OLD.email_pic),
            'sesudah', jsonb_build_object('nama_aplikasi', NEW.nama_aplikasi, 'deskripsi', NEW.deskripsi, 'email_pic', NEW.email_pic)));
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER profil_tercatat AFTER UPDATE ON pengaturan_platform FOR EACH ROW
  WHEN (OLD.nama_aplikasi IS DISTINCT FROM NEW.nama_aplikasi OR OLD.deskripsi IS DISTINCT FROM NEW.deskripsi
        OR OLD.email_pic IS DISTINCT FROM NEW.email_pic) EXECUTE FUNCTION catat_profil_platform();
