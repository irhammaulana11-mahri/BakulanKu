/**
 * The MVP API. Implementing a route means adding its handler; the shape here is the agreement.
 */
import { OTP_MAX_REQUESTS_PER_HOUR, apiSchema as s, type Feature, type Permission } from '@bakulanku/shared';
import type { z } from 'zod';

export interface RouteContract {
  method: 'GET' | 'POST' | 'PUT' | 'PATCH';
  url: string;
  tag: string;
  summary: string;
  /** public: anyone. session: logged in. orderToken: session or the secret order link. admin: platform admin. */
  auth: 'public' | 'session' | 'orderToken' | 'admin';
  permission?: Permission;
  /** Plan feature checked with canUse(). */
  feature?: Feature;
  params?: z.ZodType;
  query?: z.ZodType;
  headers?: z.ZodType;
  body?: z.ZodType;
  success: { status: 200 | 201 | 204; schema?: z.ZodType };
  /** Per-IP limit on top of the global one. Per-phone limits are enforced in the handler. */
  rateLimit?: { max: number; timeWindow: string };
}

const ok = (schema: z.ZodType) => ({ status: 200 as const, schema });
const created = (schema: z.ZodType) => ({ status: 201 as const, schema });
const noContent = { status: 204 as const };
const otpLimit = { max: OTP_MAX_REQUESTS_PER_HOUR, timeWindow: '1 hour' };
const verifyLimit = { max: 10, timeWindow: '15 minutes' };
const M = '/v1/merchant/stores/:storeId';

export const contract: RouteContract[] = [
  /* auth */
  { method: 'POST', url: '/v1/auth/otp/request', tag: 'Auth', summary: 'Kirim kode OTP lewat WhatsApp', auth: 'public',
    body: s.otpRequestBody, success: ok(s.otpSent), rateLimit: otpLimit },
  { method: 'POST', url: '/v1/auth/otp/verify', tag: 'Auth', summary: 'Verifikasi OTP dan buat sesi (cookie)', auth: 'public',
    body: s.otpVerifyBody, success: ok(s.sessionResponse), rateLimit: verifyLimit },
  { method: 'POST', url: '/v1/auth/logout', tag: 'Auth', summary: 'Akhiri sesi', auth: 'session', success: noContent },
  { method: 'GET', url: '/v1/me', tag: 'Auth', summary: 'Profil, toko, dan izin pengguna', auth: 'session', success: ok(s.meResponse) },

  /* merchant registration */
  { method: 'GET', url: '/v1/markets', tag: 'Pendaftaran', summary: 'Daftar pasar', auth: 'public', success: ok(s.marketList) },
  { method: 'POST', url: '/v1/merchant-registrations', tag: 'Pendaftaran', summary: 'Daftar sebagai pedagang', auth: 'public',
    body: s.registrationBody, success: created(s.registrationCreated), rateLimit: otpLimit },
  { method: 'POST', url: '/v1/merchant-registrations/:registrationId/otp', tag: 'Pendaftaran', summary: 'Kirim ulang OTP', auth: 'public',
    params: s.params.registrationId, success: ok(s.otpSent), rateLimit: otpLimit },
  { method: 'POST', url: '/v1/merchant-registrations/:registrationId/verify', tag: 'Pendaftaran', summary: 'Verifikasi nomor pendaftar',
    auth: 'public', params: s.params.registrationId, body: s.registrationVerifyBody, success: ok(s.registrationStatus), rateLimit: verifyLimit },
  { method: 'GET', url: '/v1/merchant-registrations/:registrationId', tag: 'Pendaftaran', summary: 'Status pendaftaran', auth: 'public',
    params: s.params.registrationId, success: ok(s.registrationStatus) },

  /* admin verification */
  { method: 'GET', url: '/v1/admin/merchant-registrations', tag: 'Admin', summary: 'Antrean verifikasi pedagang', auth: 'admin',
    query: s.adminRegistrationQuery, success: ok(s.adminRegistrationList) },
  { method: 'POST', url: '/v1/admin/merchant-registrations/:registrationId/approve', tag: 'Admin',
    summary: 'Setujui: buat toko, pemilik, uji coba 30 hari, kirim link onboarding', auth: 'admin',
    params: s.params.registrationId, body: s.approveBody, success: ok(s.approveResponse) },
  { method: 'POST', url: '/v1/admin/merchant-registrations/:registrationId/reject', tag: 'Admin', summary: 'Tolak pendaftaran',
    auth: 'admin', params: s.params.registrationId, body: s.reasonBody, success: noContent },

  /* public catalogue and buyer orders */
  { method: 'GET', url: '/v1/stores/:slug', tag: 'Toko publik', summary: 'Profil toko', auth: 'public',
    params: s.params.slug, success: ok(s.publicStore) },
  { method: 'GET', url: '/v1/stores/:slug/products', tag: 'Toko publik', summary: 'Katalog dengan harga terbaru', auth: 'public',
    params: s.params.slug, success: ok(s.publicProductList) },
  { method: 'POST', url: '/v1/stores/:slug/orders', tag: 'Pesanan pembeli', summary: 'Buat pesanan tanpa login', auth: 'public',
    feature: 'online_orders', params: s.params.slug, headers: s.headers.idempotency, body: s.createOrderBody,
    success: created(s.orderCreated), rateLimit: { max: 10, timeWindow: '10 minutes' } },
  { method: 'GET', url: '/v1/orders/:orderId', tag: 'Pesanan pembeli', summary: 'Status, total final, dan kode ambil', auth: 'orderToken',
    params: s.params.orderId, success: ok(s.order) },
  { method: 'POST', url: '/v1/orders/:orderId/cancel', tag: 'Pesanan pembeli', summary: 'Batalkan sebelum disiapkan', auth: 'orderToken',
    params: s.params.orderId, body: s.reasonBody, success: ok(s.order) },

  /* merchant orders */
  { method: 'GET', url: `${M}/orders`, tag: 'Pesanan pedagang', summary: 'Papan pesanan', auth: 'session',
    permission: 'pesanan.lihat', params: s.params.storeId, query: s.orderQuery, success: ok(s.merchantOrderList) },
  { method: 'GET', url: `${M}/orders/:orderId`, tag: 'Pesanan pedagang', summary: 'Detail pesanan', auth: 'session',
    permission: 'pesanan.lihat', params: s.params.storeOrder, success: ok(s.merchantOrder) },
  { method: 'POST', url: `${M}/orders/:orderId/confirm-price`, tag: 'Pesanan pedagang', summary: 'Timbang dan kirim total final',
    auth: 'session', permission: 'pesanan.konfirmasi_harga', feature: 'price_confirmation',
    params: s.params.storeOrder, body: s.confirmPriceBody, success: ok(s.merchantOrder) },
  { method: 'POST', url: `${M}/orders/:orderId/status`, tag: 'Pesanan pedagang', summary: 'Tandai disiapkan / siap diambil',
    auth: 'session', permission: 'pesanan.proses', params: s.params.storeOrder, body: s.orderStatusBody, success: ok(s.merchantOrder) },
  { method: 'POST', url: `${M}/orders/:orderId/cancel`, tag: 'Pesanan pedagang', summary: 'Batalkan dengan alasan (diaudit)',
    auth: 'session', permission: 'pesanan.batalkan', params: s.params.storeOrder, body: s.reasonBody, success: ok(s.merchantOrder) },
  { method: 'POST', url: `${M}/pickups`, tag: 'Pesanan pedagang', summary: 'Scan kode ambil: selesai dan masuk buku kas',
    auth: 'session', permission: 'pesanan.proses', feature: 'pay_at_pickup', params: s.params.storeId, body: s.pickupBody,
    success: ok(s.merchantOrder), rateLimit: { max: 30, timeWindow: '10 minutes' } },

  /* products and daily prices */
  { method: 'GET', url: `${M}/products`, tag: 'Produk', summary: 'Daftar produk', auth: 'session',
    permission: 'produk.lihat', params: s.params.storeId, success: ok(s.productList) },
  { method: 'POST', url: `${M}/products`, tag: 'Produk', summary: 'Tambah produk', auth: 'session',
    permission: 'produk.ubah', params: s.params.storeId, body: s.productBody, success: created(s.product) },
  { method: 'PATCH', url: `${M}/products/:productId`, tag: 'Produk', summary: 'Ubah produk', auth: 'session',
    permission: 'produk.ubah', params: s.params.storeProduct, body: s.productPatchBody, success: ok(s.product) },
  { method: 'GET', url: `${M}/daily-prices`, tag: 'Harga harian', summary: 'Harga hari ini dan kemarin', auth: 'session',
    permission: 'produk.lihat', params: s.params.storeId, query: s.dateQuery, success: ok(s.dailyPriceList) },
  { method: 'PUT', url: `${M}/daily-prices`, tag: 'Harga harian', summary: 'Simpan harga hari ini (banyak sekaligus)', auth: 'session',
    permission: 'produk.ubah', params: s.params.storeId, body: s.dailyPriceBody, success: ok(s.dailyPriceList) },

  /* expenses and cash book */
  { method: 'GET', url: `${M}/expenses`, tag: 'Pengeluaran & kas', summary: 'Daftar pengeluaran', auth: 'session',
    permission: 'pengeluaran.catat', feature: 'cashbook', params: s.params.storeId, query: s.dateRangeQuery, success: ok(s.expenseList) },
  { method: 'POST', url: `${M}/expenses`, tag: 'Pengeluaran & kas', summary: 'Catat pengeluaran (otomatis masuk kas)', auth: 'session',
    permission: 'pengeluaran.catat', feature: 'cashbook', params: s.params.storeId, headers: s.headers.idempotency,
    body: s.expenseBody, success: created(s.expense) },
  { method: 'POST', url: `${M}/expenses/:expenseId/void`, tag: 'Pengeluaran & kas', summary: 'Batalkan pengeluaran dengan transaksi pembalik (diaudit)',
    auth: 'session', permission: 'kas.koreksi', feature: 'cashbook', params: s.params.storeExpense, body: s.reasonBody, success: ok(s.expense) },
  { method: 'GET', url: `${M}/cash/entries`, tag: 'Pengeluaran & kas', summary: 'Buku kas', auth: 'session',
    permission: 'kas.lihat_laporan', feature: 'cashbook', params: s.params.storeId, query: s.dateRangeQuery, success: ok(s.cashEntryList) },
  { method: 'GET', url: `${M}/cash/summary`, tag: 'Pengeluaran & kas', summary: 'Uang masuk dan keluar per hari', auth: 'session',
    permission: 'kas.lihat_laporan', feature: 'cashbook', params: s.params.storeId, query: s.dateQuery, success: ok(s.cashSummary) },
  { method: 'POST', url: `${M}/cash/entries/:entryId/reverse`, tag: 'Pengeluaran & kas', summary: 'Koreksi dengan transaksi pembalik (diaudit)',
    auth: 'session', permission: 'kas.koreksi', feature: 'cashbook', params: s.params.storeCashEntry, body: s.reasonBody, success: created(s.cashEntry) },
];
