-- T28 (O-4): personal data that has done its job is removed. The periods are fixed here, not passed in, so the
-- application cannot be made to delete anything younger.
CREATE FUNCTION bersihkan_data_kedaluwarsa() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  sesi_dihapus integer;
  pendaftaran_dihapus integer;
BEGIN
  -- Sessions: 30 days after they expired or were signed out.
  DELETE FROM sesi WHERE least(kedaluwarsa_pada, coalesce(dicabut_pada, kedaluwarsa_pada)) < now() - interval '30 days';
  GET DIAGNOSTICS sesi_dihapus = ROW_COUNT;
  -- Sign-ups whose number was never proven: 7 days.
  DELETE FROM pendaftaran_pedagang WHERE status = 'menunggu_otp' AND dibuat_pada < now() - interval '7 days';
  GET DIAGNOSTICS pendaftaran_dihapus = ROW_COUNT;
  RETURN jsonb_build_object('sesi', sesi_dihapus, 'pendaftaran', pendaftaran_dihapus);
END $$;
REVOKE ALL ON FUNCTION bersihkan_data_kedaluwarsa() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION bersihkan_data_kedaluwarsa() TO bakulanku_app;
