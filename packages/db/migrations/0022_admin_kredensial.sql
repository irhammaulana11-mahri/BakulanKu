CREATE TABLE "admin_kredensial" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"surel" text NOT NULL,
	"hash_sandi" text NOT NULL,
	"sandi_diubah_pada" timestamp with time zone DEFAULT now() NOT NULL,
	"gagal_berturut" integer DEFAULT 0 NOT NULL,
	"terkunci_sampai" timestamp with time zone,
	"dibuat_pada" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "admin_kredensial_surel_unique" UNIQUE("surel"),
	CONSTRAINT "admin_surel_kecil" CHECK ("admin_kredensial"."surel" = lower("admin_kredensial"."surel") AND "admin_kredensial"."surel" LIKE '%_@_%.__%')
);
--> statement-breakpoint
ALTER TABLE "admin_kredensial" ADD CONSTRAINT "admin_kredensial_user_id_pengguna_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."pengguna"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
-- Login of a platform admin with e-mail, password and authenticator code (PO decision 10 Dec 2026). The table is closed to the
-- application role: it can only call the two functions below.
ALTER TABLE admin_kredensial ENABLE ROW LEVEL SECURITY;
CREATE FUNCTION admin_ambil_kredensial(p_surel text)
  RETURNS TABLE (user_id uuid, hash_sandi text, terkunci_sampai timestamptz)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT k.user_id, k.hash_sandi, k.terkunci_sampai
    FROM admin_kredensial k JOIN pengguna p ON p.id = k.user_id
   WHERE k.surel = lower(p_surel) AND p.admin_platform
$$;
-- Records one attempt. A failure counts; the fifth in a row locks the account for 15 minutes and starts the count again.
-- A success clears the count. Returns when the account is locked until (null when it is not).
CREATE FUNCTION admin_catat_login(p_user uuid, p_berhasil boolean, p_kapan timestamptz)
  RETURNS timestamptz LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_kunci timestamptz;
BEGIN
  IF p_berhasil THEN
    UPDATE admin_kredensial SET gagal_berturut = 0, terkunci_sampai = NULL WHERE user_id = p_user;
    RETURN NULL;
  END IF;
  UPDATE admin_kredensial
     SET gagal_berturut = CASE WHEN gagal_berturut + 1 >= 5 THEN 0 ELSE gagal_berturut + 1 END,
         terkunci_sampai = CASE WHEN gagal_berturut + 1 >= 5 THEN p_kapan + interval '15 minutes' ELSE terkunci_sampai END
   WHERE user_id = p_user
  RETURNING terkunci_sampai INTO v_kunci;
  RETURN v_kunci;
END $$;
REVOKE ALL ON FUNCTION admin_ambil_kredensial(text), admin_catat_login(uuid, boolean, timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION admin_ambil_kredensial(text), admin_catat_login(uuid, boolean, timestamptz) TO bakulanku_app;
