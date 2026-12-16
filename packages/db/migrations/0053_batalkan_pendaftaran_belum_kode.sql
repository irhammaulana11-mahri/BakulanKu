-- Admin boleh membatalkan pendaftaran yang tidak pernah memasukkan kode WhatsApp (macet di "menunggu_otp").
-- Hanya dari status itu ke 'ditolak', dengan admin pelakunya tercatat. Pendaftaran yang sudah memasukkan kode tetap
-- diputuskan lewat setujui/tolak (policy "tolak"); kolom yang boleh diubah sudah dibatasi GRANT di 0001.
CREATE POLICY batalkan_belum_kode ON pendaftaran_pedagang FOR UPDATE
  USING (app_is_admin() AND status = 'menunggu_otp')
  WITH CHECK (status = 'ditolak' AND diproses_oleh = app_user_id());
