/** Sign-in and merchant registration. */
import { apiSchema as s } from '@bakulanku/shared';
import { type RouteContract, ok, created, noContent, otpLimit, verifyLimit } from './contract-base';

export const authRoutes: RouteContract[] = [
  /* auth */
  { method: 'POST', url: '/v1/auth/otp/request', tag: 'Auth', summary: 'Kirim kode OTP lewat WhatsApp', auth: 'public',
    body: s.otpRequestBody, success: ok(s.otpSent), rateLimit: otpLimit },
  { method: 'POST', url: '/v1/auth/otp/verify', tag: 'Auth', summary: 'Verifikasi OTP dan buat sesi (cookie)', auth: 'public',
    body: s.otpVerifyBody, success: ok(s.sessionResponse), rateLimit: verifyLimit },
  /* re-authentication for sensitive actions (rule 4, W-17d): a WhatsApp code to the signed-in user's own phone */
  { method: 'POST', url: '/v1/auth/reauth/request', tag: 'Auth', summary: 'Kirim kode OTP untuk konfirmasi aksi sensitif ke nomor Anda sendiri', auth: 'session',
    success: ok(s.otpSent), rateLimit: otpLimit },
  { method: 'POST', url: '/v1/auth/reauth/verify', tag: 'Auth', summary: 'Konfirmasi kode: aksi sensitif dibuka beberapa menit untuk sesi ini', auth: 'session',
    body: s.reauthBody, success: ok(s.reauthDone), rateLimit: verifyLimit },
  { method: 'POST', url: '/v1/auth/logout', tag: 'Auth', summary: 'Akhiri sesi', auth: 'session', success: noContent },
  { method: 'POST', url: '/v1/auth/logout-all', tag: 'Auth', summary: 'Akhiri sesi di semua perangkat', auth: 'session',
    success: noContent },
  { method: 'GET', url: '/v1/auth/sessions', tag: 'Auth', summary: 'Perangkat yang sedang masuk dengan akun ini (paling banyak 20)', auth: 'session',
    success: ok(s.signedInDeviceList) },
  { method: 'DELETE', url: '/v1/auth/sessions/:sessionId', tag: 'Auth', summary: 'Akhiri satu perangkat yang masuk (diaudit; sesi yang sedang dipakai sama dengan keluar)', auth: 'session',
    params: s.params.sessionId, success: noContent, rateLimit: { max: 20, timeWindow: '1 minute' } },
  { method: 'GET', url: '/v1/me', tag: 'Auth', summary: 'Profil, toko, dan izin pengguna', auth: 'session', success: ok(s.meResponse) },
  { method: 'PATCH', url: '/v1/me', tag: 'Auth', summary: 'Ubah nama profil pengguna (tanpa nomor HP)', auth: 'session',
    body: s.userProfileBody, success: ok(s.userSchema) },

  /* merchant registration */
  { method: 'GET', url: '/v1/markets', tag: 'Pendaftaran', summary: 'Daftar lokasi (pasar atau kawasan)', auth: 'public', success: ok(s.marketList) },
  { method: 'POST', url: '/v1/merchant-registrations', tag: 'Pendaftaran', summary: 'Daftar sebagai pedagang', auth: 'public',
    body: s.registrationBody, success: created(s.registrationCreated), rateLimit: otpLimit },
  { method: 'POST', url: '/v1/merchant-registrations/:registrationId/otp', tag: 'Pendaftaran', summary: 'Kirim kode OTP ke nomor pendaftar (setelah foto lapak diterima; juga untuk kirim ulang)', auth: 'public',
    params: s.params.registrationId, success: ok(s.otpSent), rateLimit: otpLimit },
  { method: 'POST', url: '/v1/merchant-registrations/:registrationId/photo', tag: 'Pendaftaran', summary: 'Kirim satu foto lapak (JPEG, PNG atau WebP, maksimal 5 MB; hanya dilihat admin)', auth: 'public',
    params: s.params.registrationId, body: s.stallPhotoBody, success: noContent, bodyLimit: 7 * 1024 * 1024, rateLimit: { max: 10, timeWindow: '10 minutes' } },
  { method: 'POST', url: '/v1/merchant-registrations/:registrationId/verify', tag: 'Pendaftaran', summary: 'Verifikasi nomor pendaftar',
    auth: 'public', params: s.params.registrationId, body: s.registrationVerifyBody, success: ok(s.registrationStatus), rateLimit: verifyLimit },
  { method: 'GET', url: '/v1/merchant-registrations/:registrationId', tag: 'Pendaftaran', summary: 'Status pendaftaran', auth: 'public',
    params: s.params.registrationId, success: ok(s.registrationStatus) },

  { method: 'POST', url: '/v1/admin/auth/login', tag: 'Admin', summary: 'Masuk admin platform: surel, kata sandi, dan kode authenticator (tanpa nomor HP)', auth: 'public',
    body: s.adminLoginBody, success: ok(s.sessionResponse), rateLimit: { max: 10, timeWindow: '15 minutes' } },
];
