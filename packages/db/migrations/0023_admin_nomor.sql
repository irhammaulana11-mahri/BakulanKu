-- Platform admins sign in with e-mail, password and authenticator code, never with a WhatsApp code (PO decision 10 Dec 2026).
-- The login by phone number must know whether a number is an admin's before it sends or accepts a code. SECURITY DEFINER because
-- the application role cannot read other users' rows; it answers a yes or no and nothing else.
CREATE FUNCTION nomor_admin_platform(p_nomor text) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT EXISTS (SELECT 1 FROM pengguna WHERE no_wa = p_nomor AND admin_platform)
$$;
REVOKE ALL ON FUNCTION nomor_admin_platform(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION nomor_admin_platform(text) TO bakulanku_app;
