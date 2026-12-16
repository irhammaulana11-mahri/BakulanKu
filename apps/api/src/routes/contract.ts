/**
 * The MVP API. Implementing a route means adding its handler; the shape here is the agreement.
 */
import { OTP_MAX_REQUESTS_PER_HOUR, apiSchema as s, type Feature, type Permission } from '@bakulanku/shared';
import type { z } from 'zod';

export interface RouteContract {
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  url: string;
  tag: string;
  summary: string;
  /** public: anyone. session: logged in. orderToken: session or the secret order link. admin: platform admin. */
  auth: 'public' | 'session' | 'orderToken' | 'admin';
  /** Admin routes also need the authenticator code (TOTP), except the ones that ask for it. */
  beforeTotp?: boolean;
  permission?: Permission;
  /** Plan feature checked with canUse(). */
  feature?: Feature;
  /** Features checked with canUse() only when the request uses the matching fields. */
  fieldFeatures?: Feature[];
  params?: z.ZodType;
  query?: z.ZodType;
  headers?: z.ZodType;
  body?: z.ZodType;
  /** `file`: the answer is a download of this media type, not JSON (so there is no schema to check). */
  success: { status: 200 | 201 | 202 | 204; schema?: z.ZodType; file?: { contentType: string } };
  /** Largest request body in bytes; the app-wide limit when absent. */
  bodyLimit?: number;
  /** Per-IP limit on top of the global one. Per-phone limits are enforced in the handler. */
  rateLimit?: { max: number; timeWindow: string };
}

const ok = (schema: z.ZodType) => ({ status: 200 as const, schema });
const created = (schema: z.ZodType) => ({ status: 201 as const, schema });
const accepted = (schema: z.ZodType) => ({ status: 202 as const, schema });
const noContent = { status: 204 as const };
export const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const xlsxFile = { status: 200 as const, file: { contentType: XLSX_TYPE } };
const otpLimit = { max: OTP_MAX_REQUESTS_PER_HOUR, timeWindow: '1 hour' };
const verifyLimit = { max: 10, timeWindow: '15 minutes' };
const M = '/v1/merchant/stores/:storeId';

export const contract: RouteContract[] = [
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
  { method: 'GET', url: '/v1/me', tag: 'Auth', summary: 'Profil, toko, dan izin pengguna', auth: 'session', success: ok(s.meResponse) },
  { method: 'PATCH', url: '/v1/me', tag: 'Auth', summary: 'Ubah nama profil pengguna (tanpa nomor HP)', auth: 'session',
    body: s.userProfileBody, success: ok(s.userSchema) },

  /* merchant registration */
  { method: 'GET', url: '/v1/markets', tag: 'Pendaftaran', summary: 'Daftar pasar', auth: 'public', success: ok(s.marketList) },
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
  /* admin verification */
  { method: 'GET', url: '/v1/admin/totp', tag: 'Admin', summary: 'Apakah kode authenticator sudah dimasukkan', auth: 'admin',
    beforeTotp: true, success: ok(s.totpState) },
  { method: 'POST', url: '/v1/admin/totp/verify', tag: 'Admin', summary: 'Masukkan kode authenticator (berlaku selama sesi admin: paling lama 8 jam)',
    auth: 'admin', beforeTotp: true, body: s.totpVerifyBody, success: noContent, rateLimit: verifyLimit },
  { method: 'GET', url: '/v1/admin/merchant-registrations', tag: 'Admin', summary: 'Antrean verifikasi pedagang', auth: 'admin',
    query: s.adminRegistrationQuery, success: ok(s.adminRegistrationList) },
  { method: 'GET', url: '/v1/admin/merchant-registrations/:registrationId/photo', tag: 'Admin', summary: 'Foto lapak dari pendaftar (tidak pernah publik)', auth: 'admin',
    params: s.params.registrationId, success: { status: 200 as const, file: { contentType: 'image/jpeg' } } },
  { method: 'GET', url: '/v1/admin/merchant-registrations/:registrationId/slug-suggestions', tag: 'Admin', summary: 'Link toko yang masih bebas untuk sebuah pendaftaran, terbaik dulu', auth: 'admin',
    params: s.params.registrationId, success: ok(s.slugSuggestions) },
  { method: 'POST', url: '/v1/admin/merchant-registrations/:registrationId/approve', tag: 'Admin',
    summary: 'Setujui: buat toko, pemilik, uji coba 30 hari, kirim link onboarding', auth: 'admin',
    params: s.params.registrationId, body: s.approveBody, success: ok(s.approveResponse) },
  { method: 'POST', url: '/v1/admin/merchant-registrations/:registrationId/reject', tag: 'Admin', summary: 'Tolak pendaftaran',
    auth: 'admin', params: s.params.registrationId, body: s.reasonBody, success: noContent },

  /* admin: stores and users (W-07a). Read only; phone numbers masked, also in the detail (PO, 8 Dec 2026); opening a detail
     is written to audit_log without personal data; no finance data (rule 5). */
  { method: 'GET', url: '/v1/admin/stores', tag: 'Admin', summary: 'Daftar toko, bisa dicari dan disaring', auth: 'admin',
    query: s.adminStoreQuery, success: ok(s.adminStoreList) },
  { method: 'GET', url: '/v1/admin/stores/:targetStoreId', tag: 'Admin', summary: 'Detail toko tanpa data keuangan (pembukaan dicatat di audit)', auth: 'admin',
    params: s.params.adminStoreId, success: ok(s.adminStore) },
  { method: 'POST', url: '/v1/admin/stores/:targetStoreId/status', tag: 'Admin',
    summary: 'Nonaktifkan atau aktifkan toko (alasan wajib, diaudit, pemilik dikabari lewat WhatsApp)', auth: 'admin',
    params: s.params.adminStoreId, body: s.storeStatusBody, success: ok(s.adminStore), rateLimit: { max: 20, timeWindow: '10 minutes' } },
  { method: 'GET', url: '/v1/admin/stores/:targetStoreId/reviews', tag: 'Admin', summary: 'Rating & ulasan toko, nomor pembeli disamarkan (moderasi)', auth: 'admin',
    params: s.params.adminStoreId, query: s.storeReviewQuery, success: ok(s.adminStoreReviewList) },
  { method: 'DELETE', url: '/v1/admin/stores/:targetStoreId/reviews/:reviewId', tag: 'Admin', summary: 'Hapus ulasan tidak pantas (alasan wajib, diaudit)', auth: 'admin',
    params: s.params.adminStoreReview, body: s.reasonBody, success: noContent, rateLimit: { max: 20, timeWindow: '10 minutes' } },
  { method: 'GET', url: '/v1/admin/users', tag: 'Admin', summary: 'Daftar pengguna, bisa dicari', auth: 'admin',
    query: s.adminUserQuery, success: ok(s.adminUserList) },
  { method: 'GET', url: '/v1/admin/users/:userId', tag: 'Admin', summary: 'Detail pengguna dan toko tempatnya bekerja (pembukaan dicatat di audit)', auth: 'admin',
    params: s.params.adminUserId, success: ok(s.adminUser) },

  /* admin: support access (rule 5). Opening one needs a ticket and a reason, lasts at most 8 hours, and is audit-logged,
     refused attempts too. While it lasts the admin may read the order counts of that one store, and nothing else of its finance. */
  { method: 'POST', url: '/v1/admin/stores/:targetStoreId/support-access', tag: 'Admin', summary: 'Buka akses bantuan ke satu toko (tiket dan alasan wajib, maksimal 8 jam, tercatat di audit)', auth: 'admin',
    params: s.params.adminStoreId, body: s.supportAccessBody, success: created(s.supportAccess), rateLimit: { max: 10, timeWindow: '10 minutes' } },
  { method: 'GET', url: '/v1/admin/stores/:targetStoreId/support-access', tag: 'Admin', summary: 'Akses bantuan yang sedang berlaku untuk toko ini', auth: 'admin',
    params: s.params.adminStoreId, success: ok(s.supportAccessState) },
  { method: 'GET', url: '/v1/admin/stores/:targetStoreId/orders-today', tag: 'Admin', summary: 'Jumlah pesanan hari ini per status, hanya saat akses bantuan berlaku (pembacaan dan penolakan dicatat di audit)', auth: 'admin',
    params: s.params.adminStoreId, success: ok(s.adminStoreOrdersToday) },

  /* admin: plan and billing of one store (W-07d, stage 1). Billing is between the store and the platform, so reading needs no
     support grant. A manual change needs a ticket and a reason, runs in one transaction with its audit row (refusals are
     audited too), and changes nothing but the four subscription fields. No payment is taken here (rule 16). */
  { method: 'GET', url: '/v1/admin/stores/:targetStoreId/subscription', tag: 'Admin', summary: 'Paket, masa berlaku, dan tagihan toko (hanya baca)', auth: 'admin',
    params: s.params.adminStoreId, success: ok(s.adminSubscription) },
  { method: 'POST', url: '/v1/admin/stores/:targetStoreId/subscription/change', tag: 'Admin', summary: 'Ubah paket toko secara manual (tiket dan alasan wajib, diaudit)', auth: 'admin',
    params: s.params.adminStoreId, body: s.subscriptionChangeBody, success: ok(s.adminSubscription), rateLimit: { max: 20, timeWindow: '10 minutes' } },

  /* admin: the queue of plan requests. Approving writes the paid invoice and moves the plan in one transaction with its audit row. */
  { method: 'GET', url: '/v1/admin/plan-requests', tag: 'Admin', summary: 'Antrean permohonan paket (yang menunggu diperiksa lebih dulu) dan jumlahnya', auth: 'admin',
    query: s.adminPlanRequestQuery, success: ok(s.adminPlanRequestList) },
  { method: 'GET', url: '/v1/admin/plan-requests/:requestId/proof/:proofId', tag: 'Admin', summary: 'Bukti transfer sebuah permohonan', auth: 'admin',
    params: s.params.adminPlanProof, success: { status: 200 as const, file: { contentType: 'image/jpeg' } } },
  { method: 'POST', url: '/v1/admin/plan-requests/:requestId/approve', tag: 'Admin', summary: 'Setujui: tagihan lunas dibuat dan paket toko berubah (diaudit)', auth: 'admin',
    params: s.params.adminPlanRequest, success: ok(s.adminPlanRequest), rateLimit: { max: 60, timeWindow: '10 minutes' } },
  { method: 'POST', url: '/v1/admin/plan-requests/:requestId/refuse', tag: 'Admin', summary: 'Tolak dengan alasan (diaudit); paket tidak berubah', auth: 'admin',
    params: s.params.adminPlanRequest, body: s.planRequestRefuseBody, success: ok(s.adminPlanRequest), rateLimit: { max: 60, timeWindow: '10 minutes' } },

  /* admin: prices, the platform bank account and manual invoices (W-07d, stage 3b). Every change needs a ticket and a reason, runs in
     one transaction with its audit row, and refusals are audited too. No payment is taken in the app: a transfer is confirmed by
     an admin (rule 16). */
  { method: 'GET', url: '/v1/admin/platform/prices', tag: 'Admin', summary: 'Harga paket per siklus (kosong = belum diatur, 0 = gratis)', auth: 'admin',
    success: ok(s.planPriceList) },
  { method: 'PUT', url: '/v1/admin/platform/prices', tag: 'Admin', summary: 'Atur harga paket per siklus (tiket dan alasan wajib, diaudit)', auth: 'admin',
    body: s.planPriceChangeBody, success: ok(s.planPriceList), rateLimit: { max: 20, timeWindow: '10 minutes' } },
  { method: 'GET', url: '/v1/admin/platform/bank-account', tag: 'Admin', summary: 'Rekening penerima langganan (nomor hanya empat angka terakhir)', auth: 'admin',
    success: ok(s.platformBankAccount) },
  { method: 'PUT', url: '/v1/admin/platform/bank-account', tag: 'Admin', summary: 'Ganti rekening penerima langganan (tiket dan alasan wajib, diaudit)', auth: 'admin',
    body: s.platformBankAccountBody, success: ok(s.platformBankAccount), rateLimit: { max: 10, timeWindow: '10 minutes' } },
  { method: 'POST', url: '/v1/admin/stores/:targetStoreId/invoices', tag: 'Admin', summary: 'Terbitkan tagihan langganan (jumlah dari tabel harga)', auth: 'admin',
    params: s.params.adminStoreId, body: s.invoiceCreateBody, success: created(s.adminSubscription), rateLimit: { max: 20, timeWindow: '10 minutes' } },
  { method: 'POST', url: '/v1/admin/stores/:targetStoreId/invoices/:invoiceId/mark-paid', tag: 'Admin',
    summary: 'Tandai tagihan lunas: paket dan masa berlaku toko ikut berubah dalam satu transaksi', auth: 'admin',
    params: s.params.adminInvoice, body: s.invoiceMarkPaidBody, success: ok(s.adminSubscription), rateLimit: { max: 20, timeWindow: '10 minutes' } },
  { method: 'POST', url: '/v1/admin/stores/:targetStoreId/invoices/:invoiceId/cancel', tag: 'Admin', summary: 'Batalkan tagihan yang belum dibayar', auth: 'admin',
    params: s.params.adminInvoice, body: s.invoiceCancelBody, success: ok(s.adminSubscription), rateLimit: { max: 20, timeWindow: '10 minutes' } },

  /* admin: audit log (W-07b). Read only; no `detail`, no phone numbers, no reasons of finance entries (rule 5). */
  { method: 'GET', url: '/v1/admin/audit', tag: 'Admin', summary: 'Catatan audit, bisa disaring menurut kategori, hasil, toko, dan tanggal', auth: 'admin',
    query: s.adminAuditQuery, success: ok(s.adminAuditList) },

  /* admin: database backups. History written by the server scripts; a request is carried out by the server, not the app. No download. */
  { method: 'GET', url: '/v1/admin/backups', tag: 'Admin', summary: 'Riwayat pencadangan database (60 terakhir)', auth: 'admin', success: ok(s.databaseBackupList) },
  { method: 'POST', url: '/v1/admin/backups', tag: 'Admin', summary: 'Minta pencadangan sekarang (satu per waktu, diaudit); dikerjakan oleh server', auth: 'admin',
    success: created(s.databaseBackup), rateLimit: { max: 10, timeWindow: '10 minutes' } },

  /* admin: summary (W-07c). Counts only: no finance, and no order counts (RLS: orders open to an admin only via akses_support). */
  { method: 'GET', url: '/v1/admin/summary', tag: 'Admin', summary: 'Ringkasan angka untuk halaman pertama admin (hari ini menurut WIB)', auth: 'admin',
    success: ok(s.adminSummary) },
  { method: 'GET', url: '/v1/admin/whatsapp-failures', tag: 'Admin', summary: 'Pesan WhatsApp yang terakhir gagal terkirim (waktu, jenis, toko, kode alasan; tanpa nomor dan isi)', auth: 'admin',
    success: ok(s.adminWaFailures) },

  /* platform settings */
  { method: 'GET', url: '/v1/support-contact', tag: 'Pengaturan platform', summary: 'Kontak bantuan dan profil footer (publik)', auth: 'public',
    success: ok(s.supportContact) },
  { method: 'GET', url: '/v1/plan-prices', tag: 'Pengaturan platform', summary: 'Harga paket yang diatur admin (publik; kosong = belum diatur, 0 = gratis)', auth: 'public',
    success: ok(s.publicPlanPrices) },
  { method: 'GET', url: '/v1/admin/settings', tag: 'Pengaturan platform', summary: 'Pengaturan platform', auth: 'admin',
    success: ok(s.platformSettings) },
  { method: 'PUT', url: '/v1/admin/settings', tag: 'Pengaturan platform', summary: 'Simpan nomor WhatsApp bantuan, nama aplikasi, deskripsi, dan email PIC (diaudit)',
    auth: 'admin', body: s.platformSettingsBody, success: ok(s.platformSettings) },

  /* platform WhatsApp gateways */
  { method: 'GET', url: '/v1/admin/wa-gateways', tag: 'Pengaturan platform', summary: 'Daftar gateway WhatsApp platform dan status ujinya', auth: 'admin',
    success: ok(s.waGatewayList) },
  { method: 'PUT', url: '/v1/admin/wa-gateways/:gatewayId', tag: 'Pengaturan platform', summary: 'Simpan alamat, ID sesi, dan kunci gateway (kunci disegel, tidak bisa dibaca lagi; perubahan mematikan gateway sampai diuji ulang; diaudit)',
    auth: 'admin', params: s.params.waGateway, body: s.waGatewayBody, success: ok(s.waGatewayList), rateLimit: { max: 20, timeWindow: '10 minutes' } },
  { method: 'POST', url: '/v1/admin/wa-gateways/:gatewayId/test', tag: 'Pengaturan platform', summary: 'Uji gateway: worker mengirim satu pesan ke nomor admin sendiri',
    auth: 'admin', params: s.params.waGateway, success: accepted(s.waTestQueued), rateLimit: { max: 5, timeWindow: '10 minutes' } },
  { method: 'POST', url: '/v1/admin/wa-gateways/:gatewayId/activate', tag: 'Pengaturan platform', summary: 'Pakai gateway ini untuk semua pesan WhatsApp (hanya setelah lolos uji; diaudit)',
    auth: 'admin', params: s.params.waGateway, success: ok(s.waGatewayList), rateLimit: { max: 20, timeWindow: '10 minutes' } },
  { method: 'POST', url: '/v1/admin/wa-gateways/deactivate', tag: 'Pengaturan platform', summary: 'Matikan gateway aktif: pesan kembali lewat pengaturan bawaan server (diaudit)',
    auth: 'admin', success: ok(s.waGatewayList), rateLimit: { max: 20, timeWindow: '10 minutes' } },

  /* public catalogue and buyer orders */
  { method: 'GET', url: '/v1/search/stores', tag: 'Toko publik', summary: 'Cari lapak menurut nama, pasar, atau barang yang dijual', auth: 'public',
    query: s.storeSearchQuery, success: ok(s.storeSearchResult), rateLimit: { max: 60, timeWindow: '1 minute' } },
  { method: 'GET', url: '/v1/stores/:slug', tag: 'Toko publik', summary: 'Profil toko', auth: 'public',
    params: s.params.slug, success: ok(s.publicStore), rateLimit: { max: 60, timeWindow: '1 minute' } },
  { method: 'GET', url: '/v1/stores/:slug/products', tag: 'Toko publik', summary: 'Katalog dengan harga terbaru', auth: 'public',
    params: s.params.slug, query: s.catalogQuery, success: ok(s.publicProductList), rateLimit: { max: 60, timeWindow: '1 minute' } },
  { method: 'GET', url: '/v1/stores/:slug/products/:productId/photo/:photoId', tag: 'Toko publik', summary: 'Foto produk di katalog (hanya produk yang tampil di katalog)',
    auth: 'public', params: s.params.publicProductPhoto, success: { status: 200 as const, file: { contentType: 'image/jpeg' } } },
  { method: 'GET', url: '/v1/stores/:slug/reviews', tag: 'Toko publik', summary: 'Rating & ulasan pembeli (tanpa nomor HP)', auth: 'public',
    params: s.params.slug, query: s.storeReviewQuery, success: ok(s.storeReviewList), rateLimit: { max: 60, timeWindow: '1 minute' } },
  { method: 'POST', url: '/v1/stores/:slug/orders', tag: 'Pesanan pembeli', summary: 'Buat pesanan tanpa login', auth: 'public',
    feature: 'online_orders', params: s.params.slug, headers: s.headers.idempotency, body: s.createOrderBody,
    success: created(s.orderCreated), rateLimit: { max: 10, timeWindow: '10 minutes' } },
  { method: 'POST', url: '/v1/orders/lookup', tag: 'Pesanan pembeli', summary: 'Lacak pesanan dengan kode dan nomor WhatsApp pemesan', auth: 'public',
    body: s.orderLookupBody, success: ok(s.orderLookup), rateLimit: { max: 30, timeWindow: '10 minutes' } },
  { method: 'POST', url: '/v1/orders/find/request', tag: 'Pesanan pembeli', summary: 'Kirim kode WhatsApp untuk mencari pesanan; jawabannya sama untuk nomor yang tidak punya pesanan', auth: 'public',
    body: s.findOrdersBody, success: ok(s.otpSent), rateLimit: otpLimit },
  { method: 'POST', url: '/v1/orders/find/verify', tag: 'Pesanan pembeli', summary: 'Tukar kode WhatsApp dengan daftar pesanan berjalan dan link-nya (tanpa sesi)', auth: 'public',
    body: s.findOrdersVerifyBody, success: ok(s.foundOrders), rateLimit: verifyLimit },
  { method: 'GET', url: '/v1/orders/:orderId', tag: 'Pesanan pembeli', summary: 'Status, total final, dan kode ambil', auth: 'orderToken',
    params: s.params.orderId, success: ok(s.order) },
  { method: 'POST', url: '/v1/orders/:orderId/cancel', tag: 'Pesanan pembeli', summary: 'Batalkan sebelum disiapkan', auth: 'orderToken',
    params: s.params.orderId, body: s.reasonBody, success: ok(s.order) },
  { method: 'POST', url: '/v1/orders/:orderId/confirm-phone', tag: 'Pesanan pembeli', summary: 'Pembeli menekan "Ya, ini pesanan saya": nomor terbukti milik pemesan', auth: 'orderToken',
    params: s.params.orderId, body: s.confirmPhoneBody, success: ok(s.order), rateLimit: { max: 30, timeWindow: '10 minutes' } },
  { method: 'POST', url: '/v1/orders/:orderId/resend-confirmation', tag: 'Pesanan pembeli', summary: 'Kirim ulang pesan konfirmasi ke WhatsApp pemesan (satu per menit, tiga kali)', auth: 'orderToken',
    params: s.params.orderId, success: ok(s.confirmationResent), rateLimit: { max: 10, timeWindow: '10 minutes' } },
  { method: 'POST', url: '/v1/orders/:orderId/add-on', tag: 'Pesanan pembeli', summary: 'Tambah barang ke pesanan yang belum siap: menjadi pesanan tambahan dengan kode sendiri', auth: 'orderToken',
    params: s.params.orderId, body: s.addOnBody, success: created(s.orderCreated), rateLimit: { max: 10, timeWindow: '10 minutes' } },
  { method: 'POST', url: '/v1/orders/:orderId/substitutions', tag: 'Pesanan pembeli', summary: 'Setujui atau tolak barang pengganti',
    auth: 'orderToken', params: s.params.orderId, body: s.substitutionBody, success: ok(s.order) },
  { method: 'POST', url: '/v1/orders/:orderId/review', tag: 'Pesanan pembeli', summary: 'Beri atau ubah rating untuk toko (hanya setelah pesanan selesai)', auth: 'orderToken',
    params: s.params.orderId, body: s.storeReviewBody, success: ok(s.order), rateLimit: { max: 20, timeWindow: '10 minutes' } },

  { method: 'POST', url: '/v1/orders/:orderId/proof', tag: 'Pesanan pembeli', summary: 'Kirim bukti bayar (pesanan bayar di muka; foto atau PDF, maksimal 5 MB)', auth: 'orderToken',
    params: s.params.orderId, body: s.proofBody, success: created(s.orderProofSaved), bodyLimit: 7 * 1024 * 1024, rateLimit: { max: 20, timeWindow: '10 minutes' } },
  { method: 'GET', url: '/v1/orders/:orderId/proof/:proofId', tag: 'Pesanan pembeli', summary: 'Bukti bayar yang dikirim pembeli (tidak pernah publik)', auth: 'orderToken',
    params: s.params.orderProof, success: { status: 200 as const, file: { contentType: 'image/jpeg' } } },

  /* merchant orders */
  { method: 'GET', url: `${M}/orders`, tag: 'Pesanan pedagang', summary: 'Papan pesanan', auth: 'session',
    permission: 'pesanan.lihat', params: s.params.storeId, query: s.orderQuery, success: ok(s.merchantOrderList) },
  { method: 'GET', url: `${M}/orders/:orderId`, tag: 'Pesanan pedagang', summary: 'Detail pesanan', auth: 'session',
    permission: 'pesanan.lihat', params: s.params.storeOrder, success: ok(s.merchantOrder) },
  { method: 'GET', url: `${M}/orders/:orderId/proof/:proofId`, tag: 'Pesanan pedagang', summary: 'Bukti bayar dari pembeli', auth: 'session',
    permission: 'pesanan.proses', params: s.params.storeOrderProof, success: { status: 200 as const, file: { contentType: 'image/jpeg' } } },
  { method: 'POST', url: `${M}/orders/:orderId/payment/accept`, tag: 'Pesanan pedagang',
    summary: 'Pembayaran masuk: uang dicatat (pembayaran dan buku kas) dan pesanan disiapkan, dalam satu transaksi', auth: 'session', permission: 'pesanan.proses',
    params: s.params.storeOrder, body: s.paymentAcceptBody, success: ok(s.merchantOrder), rateLimit: { max: 60, timeWindow: '10 minutes' } },
  { method: 'POST', url: `${M}/orders/:orderId/payment/refuse`, tag: 'Pesanan pedagang',
    summary: 'Pembayaran belum masuk: pembeli diberi tahu dan boleh mengirim bukti lagi', auth: 'session', permission: 'pesanan.proses',
    params: s.params.storeOrder, body: s.paymentRefuseBody, success: ok(s.merchantOrder), rateLimit: { max: 60, timeWindow: '10 minutes' } },
  { method: 'POST', url: `${M}/orders/:orderId/resend-message`, tag: 'Pesanan pedagang',
    summary: 'Kirim ulang pesan WhatsApp ke pembeli yang gagal terkirim', auth: 'session', permission: 'pesanan.proses',
    params: s.params.storeOrder, success: ok(s.merchantOrder), rateLimit: { max: 30, timeWindow: '10 minutes' } },
  { method: 'POST', url: `${M}/orders/:orderId/accept`, tag: 'Pesanan pedagang',
    summary: 'Terima langsung: semua barang kemasan dan stok cukup', auth: 'session', permission: 'pesanan.proses',
    params: s.params.storeOrder, success: ok(s.merchantOrder) },
  { method: 'POST', url: `${M}/orders/:orderId/items/:itemId/withdraw-substitute`, tag: 'Pesanan pedagang',
    summary: 'Tarik tawaran pengganti yang belum dijawab (barang jadi habis)', auth: 'session',
    permission: 'pesanan.konfirmasi_harga', feature: 'price_confirmation', params: s.params.storeOrderItem,
    success: ok(s.merchantOrder) },
  { method: 'POST', url: `${M}/orders/:orderId/confirm-price`, tag: 'Pesanan pedagang', summary: 'Timbang dan kirim total final',
    auth: 'session', permission: 'pesanan.konfirmasi_harga', feature: 'price_confirmation',
    params: s.params.storeOrder, body: s.confirmPriceBody, success: ok(s.merchantOrder) },
  { method: 'POST', url: `${M}/orders/:orderId/status`, tag: 'Pesanan pedagang', summary: 'Tandai disiapkan / siap diambil',
    auth: 'session', permission: 'pesanan.proses', params: s.params.storeOrder, body: s.orderStatusBody, success: ok(s.merchantOrder) },
  { method: 'POST', url: `${M}/orders/:orderId/cancel`, tag: 'Pesanan pedagang', summary: 'Batalkan dengan alasan (diaudit); `noShow` bila pembeli tidak datang. Pesanan yang sudah dibayar: kas dibalik',
    auth: 'session', permission: 'pesanan.batalkan', params: s.params.storeOrder, body: s.merchantCancelBody, success: ok(s.merchantOrder) },
  { method: 'GET', url: `${M}/blocked-numbers`, tag: 'Pengaturan toko', summary: 'Nomor yang tidak boleh memesan di toko ini', auth: 'session',
    permission: 'toko.pengaturan', params: s.params.storeId, success: ok(s.blockedNumberList) },
  { method: 'POST', url: `${M}/blocked-numbers`, tag: 'Pengaturan toko', summary: 'Blokir nomor (sensitif: kode WhatsApp, diaudit)', auth: 'session',
    permission: 'toko.blokir_nomor', params: s.params.storeId, body: s.blockNumberBody, success: created(s.blockedNumber) },
  { method: 'DELETE', url: `${M}/blocked-numbers/:blockedId`, tag: 'Pengaturan toko', summary: 'Buka blokir nomor (sensitif: kode WhatsApp, diaudit)', auth: 'session',
    permission: 'toko.blokir_nomor', params: s.params.storeBlocked, success: noContent },
  { method: 'POST', url: `${M}/pickups`, tag: 'Pesanan pedagang', summary: 'Scan kode ambil: selesai dan masuk buku kas',
    auth: 'session', permission: 'pesanan.proses', feature: 'pay_at_pickup', params: s.params.storeId, body: s.pickupBody,
    success: ok(s.merchantOrder), rateLimit: { max: 30, timeWindow: '10 minutes' } },
  { method: 'POST', url: `${M}/pos-sales`, tag: 'Kasir', summary: 'Jual langsung di lapak: selesai, dibayar, masuk kas, stok berkurang (satu transaksi)',
    auth: 'session', permission: 'kasir.transaksi', params: s.params.storeId, headers: s.headers.idempotency, body: s.posSaleBody,
    success: created(s.merchantOrder), rateLimit: { max: 120, timeWindow: '10 minutes' } },
  { method: 'GET', url: `${M}/pos-sales`, tag: 'Kasir', summary: 'Penjualan kasir pada satu hari (hari ini bila tanpa tanggal), terbaru dulu',
    auth: 'session', permission: 'kasir.transaksi', params: s.params.storeId, query: s.posSalesQuery, success: ok(s.posSaleList) },
  { method: 'POST', url: `${M}/pos-sales/:orderId/void`, tag: 'Kasir', summary: 'Batalkan penjualan kasir: barang kembali ke stok, uang dibalik di buku kas (pemilik, diaudit)',
    auth: 'session', permission: 'pesanan.batalkan', params: s.params.storeOrder, body: s.reasonBody, success: ok(s.merchantOrder) },

  /* categories, products, stock and daily prices */
  { method: 'GET', url: `${M}/categories`, tag: 'Kategori', summary: 'Daftar kategori', auth: 'session',
    permission: 'produk.lihat', params: s.params.storeId, success: ok(s.categoryList) },
  { method: 'POST', url: `${M}/categories`, tag: 'Kategori', summary: 'Tambah kategori', auth: 'session',
    permission: 'produk.ubah', params: s.params.storeId, body: s.categoryBody, success: created(s.category) },
  { method: 'PATCH', url: `${M}/categories/:categoryId`, tag: 'Kategori', summary: 'Ganti nama atau urutan kategori', auth: 'session',
    permission: 'produk.ubah', params: s.params.storeCategory, body: s.categoryPatchBody, success: ok(s.category) },
  { method: 'GET', url: `${M}/products`, tag: 'Produk', summary: 'Daftar produk, bisa dicari atau lewat barcode', auth: 'session',
    permission: 'produk.lihat', params: s.params.storeId, query: s.productQuery, success: ok(s.productList) },
  { method: 'POST', url: `${M}/products`, tag: 'Produk', summary: 'Tambah produk (paket Pemula maksimal 100)', auth: 'session',
    permission: 'produk.ubah', fieldFeatures: ['multi_unit', 'wholesale_price'], params: s.params.storeId,
    body: s.productBody, success: created(s.product) },
  { method: 'PATCH', url: `${M}/products/:productId`, tag: 'Produk', summary: 'Ubah produk dan satuannya', auth: 'session',
    permission: 'produk.ubah', fieldFeatures: ['multi_unit', 'wholesale_price'], params: s.params.storeProduct,
    body: s.productPatchBody, success: ok(s.product) },
  { method: 'PUT', url: `${M}/products/:productId/photo`, tag: 'Produk', summary: 'Pasang atau ganti foto produk (JPEG atau WebP, maksimal 400 KB, boleh tidak ada)',
    auth: 'session', permission: 'produk.ubah', params: s.params.storeProduct, body: s.productPhotoBody, success: ok(s.productPhotoSaved),
    bodyLimit: 640 * 1024, rateLimit: { max: 60, timeWindow: '10 minutes' } },
  { method: 'DELETE', url: `${M}/products/:productId/photo`, tag: 'Produk', summary: 'Hapus foto produk',
    auth: 'session', permission: 'produk.ubah', params: s.params.storeProduct, success: noContent },
  { method: 'GET', url: `${M}/products/:productId/photo/:photoId`, tag: 'Produk', summary: 'Foto produk (alamatnya berubah bila fotonya diganti)',
    auth: 'session', permission: 'produk.lihat', params: s.params.storeProductPhoto, success: { status: 200 as const, file: { contentType: 'image/jpeg' } } },
  { method: 'GET', url: `${M}/products/:productId/stock-movements`, tag: 'Stok', summary: 'Riwayat keluar masuk stok',
    auth: 'session', permission: 'stok.lihat', feature: 'basic_stock', params: s.params.storeProduct,
    query: s.stockMovementQuery, success: ok(s.stockMovementList) },
  { method: 'GET', url: `${M}/stock/report`, tag: 'Stok', summary: 'Laporan keluar masuk barang satu periode (maksimal 366 hari): stok awal, masuk, keluar, rusak, penyesuaian, stok akhir per produk',
    auth: 'session', permission: 'stok.lihat', feature: 'stock_report', params: s.params.storeId, query: s.cashReportQuery, success: ok(s.stockReport) },
  { method: 'GET', url: `${M}/stock/export`, tag: 'Stok', summary: 'Unduh laporan keluar masuk barang satu periode sebagai berkas Excel (.xlsx)',
    auth: 'session', permission: 'stok.lihat', feature: 'excel_export', params: s.params.storeId, query: s.cashReportQuery, success: xlsxFile,
    rateLimit: { max: 10, timeWindow: '10 minutes' } },
  { method: 'POST', url: `${M}/stock-adjustments`, tag: 'Stok',
    summary: 'Barang masuk, rusak, atau hitung ulang satu produk (diaudit)', auth: 'session', permission: 'stok.opname',
    feature: 'basic_stock', params: s.params.storeId, headers: s.headers.idempotency, body: s.stockAdjustmentBody,
    success: created(s.stockAdjustmentResult) },
  { method: 'GET', url: `${M}/settings`, tag: 'Pengaturan toko', summary: 'Pengaturan pesanan dan jam buka', auth: 'session',
    permission: 'toko.pengaturan', params: s.params.storeId, success: ok(s.storeSettings) },
  { method: 'PATCH', url: `${M}/settings`, tag: 'Pengaturan toko', summary: 'Ubah pesanan online, terima otomatis, dan jam buka', auth: 'session',
    permission: 'toko.pengaturan', params: s.params.storeId, body: s.storeSettingsBody, success: ok(s.storeSettings) },
  { method: 'GET', url: `${M}/profile`, tag: 'Pengaturan toko', summary: 'Profil lapak, pasar, los, dan titik koordinat peta', auth: 'session',
    permission: 'toko.pengaturan', params: s.params.storeId, success: ok(s.storeProfile) },
  { method: 'PATCH', url: `${M}/profile`, tag: 'Pengaturan toko', summary: 'Ubah nama lapak, pasar, los, kategori, dan titik koordinat (tanpa nomor HP)', auth: 'session',
    permission: 'toko.pengaturan', params: s.params.storeId, body: s.storeProfileBody, success: ok(s.storeProfile) },
  { method: 'POST', url: `${M}/reactivate`, tag: 'Pengaturan toko',
    summary: 'Aktifkan kembali toko yang nonaktif otomatis karena tidak ada transaksi 90 hari (bukan yang dinonaktifkan admin)', auth: 'session',
    permission: 'toko.pengaturan', params: s.params.storeId, success: ok(s.storeProfile) },
  { method: 'GET', url: `${M}/bank-account`, tag: 'Pengaturan toko', summary: 'Rekening toko (nomor hanya empat angka terakhir)', auth: 'session',
    permission: 'toko.pengaturan', params: s.params.storeId, success: ok(s.bankAccount) },
  { method: 'PUT', url: `${M}/bank-account`, tag: 'Pengaturan toko',
    summary: 'Ganti rekening toko. Aksi sensitif: wajib kode WhatsApp, diaudit, dan sesi lain berakhir', auth: 'session',
    permission: 'rekening.ubah', params: s.params.storeId, body: s.bankAccountBody, success: ok(s.bankAccount) },
  { method: 'GET', url: `${M}/qris`, tag: 'Pengaturan toko', summary: 'QRIS statis milik toko (kodenya juga terlihat pembeli yang memesan)', auth: 'session',
    permission: 'toko.pengaturan', params: s.params.storeId, success: ok(s.storeQris) },
  { method: 'PUT', url: `${M}/qris`, tag: 'Pengaturan toko',
    summary: 'Simpan QRIS statis toko. Aksi sensitif: autentikasi ulang dan diaudit. Kode dinamis atau bernominal ditolak', auth: 'session',
    permission: 'rekening.ubah', params: s.params.storeId, body: s.storeQrisBody, success: ok(s.storeQris) },
  { method: 'DELETE', url: `${M}/qris`, tag: 'Pengaturan toko', summary: 'Hapus QRIS toko (aksi sensitif, diaudit)', auth: 'session',
    permission: 'rekening.ubah', params: s.params.storeId, success: noContent },
  { method: 'GET', url: `${M}/wa-settings`, tag: 'Pengaturan toko', summary: 'WhatsApp lapak: sesi sendiri dan hasil uji terakhir (kunci tidak pernah ditampilkan)', auth: 'session',
    permission: 'toko.pengaturan', params: s.params.storeId, success: ok(s.waSettings) },
  { method: 'PUT', url: `${M}/wa-settings`, tag: 'Pengaturan toko',
    summary: 'Pasang atau ganti sesi WhatsApp lapak. Aksi sensitif: wajib kode WhatsApp dan diaudit. Status kembali ke belum_diuji', auth: 'session',
    permission: 'wa.ubah', params: s.params.storeId, body: s.waSettingsBody, success: ok(s.waSettings), rateLimit: { max: 10, timeWindow: '10 minutes' } },
  { method: 'DELETE', url: `${M}/wa-settings`, tag: 'Pengaturan toko',
    summary: 'Lepas sesi WhatsApp lapak (pesan kembali lewat sesi platform). Aksi sensitif: wajib kode WhatsApp dan diaudit', auth: 'session',
    permission: 'wa.ubah', params: s.params.storeId, success: ok(s.waSettings), rateLimit: { max: 10, timeWindow: '10 minutes' } },
  { method: 'POST', url: `${M}/wa-settings/test`, tag: 'Pengaturan toko',
    summary: 'Kirim satu pesan uji ke nomor pemilik lewat sesi lapak. Berjalan di worker: jawab 202, lalu baca statusnya', auth: 'session',
    permission: 'toko.pengaturan', params: s.params.storeId, success: accepted(s.waTestQueued), rateLimit: { max: 5, timeWindow: '10 minutes' } },
  { method: 'GET', url: `${M}/staff`, tag: 'Karyawan', summary: 'Daftar karyawan toko dan batas paketnya (tetap bisa dibaca setelah paket turun, supaya pemilik bisa mencabut). Hanya membaca, jadi tanpa kode WhatsApp', auth: 'session',
    permission: 'toko.pengaturan', params: s.params.storeId, success: ok(s.staffList) },
  { method: 'POST', url: `${M}/staff`, tag: 'Karyawan',
    summary: 'Tambah karyawan dengan nomor WhatsApp. Aksi sensitif: wajib kode WhatsApp dan diaudit. 409 batas_karyawan bila melebihi paket; 409 nomor_tidak_bisa_ditambahkan bila nomor itu pemilik, admin, atau sudah karyawan', auth: 'session',
    permission: 'karyawan.kelola', feature: 'employees', params: s.params.storeId, body: s.staffCreateBody, success: created(s.staffMember), rateLimit: { max: 10, timeWindow: '10 minutes' } },
  { method: 'PATCH', url: `${M}/staff/:staffUserId`, tag: 'Karyawan',
    summary: 'Ubah izin karyawan (hanya izin yang boleh diberikan). Aksi sensitif: wajib kode WhatsApp dan diaudit', auth: 'session',
    permission: 'karyawan.kelola', params: s.params.storeStaff, body: s.staffUpdateBody, success: ok(s.staffMember), rateLimit: { max: 20, timeWindow: '10 minutes' } },
  { method: 'DELETE', url: `${M}/staff/:staffUserId`, tag: 'Karyawan',
    summary: 'Cabut karyawan: keanggotaan di toko ini dihapus, jadi aksesnya hilang saat itu juga; riwayat pesanan, kas, dan audit tetap. Aksi sensitif: wajib kode WhatsApp dan diaudit', auth: 'session',
    permission: 'karyawan.kelola', params: s.params.storeStaff, success: noContent, rateLimit: { max: 20, timeWindow: '10 minutes' } },
  { method: 'GET', url: `${M}/billing`, tag: 'Pengaturan toko', summary: 'Paket, tagihan, dan rekening tujuan transfer (hanya saat ada tagihan belum dibayar)', auth: 'session',
    permission: 'langganan.kelola', params: s.params.storeId, success: ok(s.merchantBilling) },
  /* plan requests (PO decision, 12 Des 2026): the owner asks and uploads proof of the transfer, an admin approves or refuses, and only
     an approval changes the plan. Nothing is paid in the app (rule 16). */
  { method: 'GET', url: `${M}/billing/requests`, tag: 'Pengaturan toko', summary: 'Permohonan paket, harga yang bisa dipilih, dan rekening tujuan transfer', auth: 'session',
    permission: 'langganan.kelola', params: s.params.storeId, success: ok(s.planRequestList) },
  { method: 'POST', url: `${M}/billing/requests`, tag: 'Pengaturan toko', summary: 'Ajukan paket (harga dikunci dari harga platform; satu permohonan terbuka per toko)', auth: 'session',
    permission: 'langganan.kelola', params: s.params.storeId, body: s.planRequestCreateBody, success: created(s.planRequest), rateLimit: { max: 20, timeWindow: '10 minutes' } },
  { method: 'POST', url: `${M}/billing/requests/:requestId/proof`, tag: 'Pengaturan toko', summary: 'Unggah bukti transfer (foto atau PDF, maksimal 5 MB, sampai 5 berkas)', auth: 'session',
    permission: 'langganan.kelola', params: s.params.storePlanRequest, body: s.proofBody, success: created(s.proofSaved),
    bodyLimit: 7 * 1024 * 1024, rateLimit: { max: 30, timeWindow: '10 minutes' } },
  { method: 'POST', url: `${M}/billing/requests/:requestId/submit`, tag: 'Pengaturan toko', summary: 'Kirim permohonan ke admin untuk diperiksa (perlu minimal satu bukti)', auth: 'session',
    permission: 'langganan.kelola', params: s.params.storePlanRequest, success: ok(s.planRequest), rateLimit: { max: 20, timeWindow: '10 minutes' } },
  { method: 'POST', url: `${M}/billing/requests/:requestId/cancel`, tag: 'Pengaturan toko', summary: 'Batalkan permohonan yang masih terbuka', auth: 'session',
    permission: 'langganan.kelola', params: s.params.storePlanRequest, success: ok(s.planRequest), rateLimit: { max: 20, timeWindow: '10 minutes' } },
  { method: 'GET', url: `${M}/billing/requests/:requestId/proof/:proofId`, tag: 'Pengaturan toko', summary: 'Bukti transfer (hanya pemilik toko; tidak pernah publik)', auth: 'session',
    permission: 'langganan.kelola', params: s.params.storePlanProof, success: { status: 200 as const, file: { contentType: 'image/jpeg' } } },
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
  /* suppliers and purchases (feature 4) */
  { method: 'GET', url: `${M}/suppliers`, tag: 'Kulakan', summary: 'Daftar pemasok', auth: 'session', permission: 'kulakan.catat',
    feature: 'purchasing', params: s.params.storeId, query: s.supplierQuery, success: ok(s.supplierList) },
  { method: 'POST', url: `${M}/suppliers`, tag: 'Kulakan', summary: 'Tambah pemasok', auth: 'session', permission: 'kulakan.catat',
    feature: 'purchasing', params: s.params.storeId, body: s.supplierBody, success: created(s.supplier) },
  { method: 'PATCH', url: `${M}/suppliers/:supplierId`, tag: 'Kulakan', summary: 'Ubah atau nonaktifkan pemasok', auth: 'session',
    permission: 'kulakan.catat', feature: 'purchasing', params: s.params.storeSupplier, body: s.supplierPatchBody, success: ok(s.supplier) },
  { method: 'GET', url: `${M}/purchases`, tag: 'Kulakan', summary: 'Daftar kulakan', auth: 'session', permission: 'kulakan.catat',
    feature: 'purchasing', params: s.params.storeId, query: s.dateRangeQuery, success: ok(s.purchaseList) },
  { method: 'POST', url: `${M}/purchases`, tag: 'Kulakan', summary: 'Catat kulakan: stok masuk dengan modalnya, pengeluaran, dan kas dalam satu transaksi',
    auth: 'session', permission: 'kulakan.catat', feature: 'purchasing', params: s.params.storeId, headers: s.headers.idempotency,
    body: s.purchaseBody, success: created(s.purchase) },
  { method: 'GET', url: `${M}/purchases/:purchaseId`, tag: 'Kulakan', summary: 'Rincian kulakan', auth: 'session', permission: 'kulakan.catat',
    feature: 'purchasing', params: s.params.storePurchase, success: ok(s.purchase) },
  { method: 'POST', url: `${M}/purchases/:purchaseId/void`, tag: 'Kulakan', summary: 'Batalkan kulakan: stok, pengeluaran, dan kas dibalik (diaudit)',
    auth: 'session', permission: 'kulakan.batalkan', feature: 'purchasing', params: s.params.storePurchase, body: s.reasonBody, success: ok(s.purchase) },
  /* further stalls (feature 6) */
  { method: 'GET', url: `${M}/stalls`, tag: 'Lapak', summary: 'Lapak milik pemilik ini (lapak utama dan tambahan) dan batas paketnya', auth: 'session',
    permission: 'toko.pengaturan', params: s.params.storeId, success: ok(s.stallList) },
  { method: 'POST', url: `${M}/stalls`, tag: 'Lapak', summary: 'Tambah lapak (hanya dari lapak utama, paket Juragan, diaudit)', auth: 'session',
    permission: 'lapak.kelola', feature: 'multi_stall', params: s.params.storeId, body: s.stallBody, success: created(s.stallItem) },
  /* customer credit (feature 5) */
  { method: 'GET', url: `${M}/customers`, tag: 'Bon', summary: 'Daftar pelanggan bon dengan sisa utangnya', auth: 'session', permission: 'bon.lihat',
    feature: 'customer_credit', params: s.params.storeId, query: s.customerQuery, success: ok(s.customerList) },
  { method: 'POST', url: `${M}/customers`, tag: 'Bon', summary: 'Tambah pelanggan bon', auth: 'session', permission: 'bon.kelola',
    feature: 'customer_credit', params: s.params.storeId, body: s.customerBody, success: created(s.customer) },
  { method: 'GET', url: `${M}/customers/:customerId`, tag: 'Bon', summary: 'Rincian pelanggan bon', auth: 'session', permission: 'bon.lihat',
    feature: 'customer_credit', params: s.params.storeCustomer, success: ok(s.customer) },
  { method: 'PATCH', url: `${M}/customers/:customerId`, tag: 'Bon', summary: 'Ubah nama, nomor, batas bon, pengingat, atau nonaktifkan pelanggan', auth: 'session',
    permission: 'bon.kelola', feature: 'customer_credit', params: s.params.storeCustomer, body: s.customerPatchBody, success: ok(s.customer) },
  { method: 'GET', url: `${M}/customers/:customerId/entries`, tag: 'Bon', summary: 'Riwayat bon dan pembayaran satu pelanggan', auth: 'session', permission: 'bon.lihat',
    feature: 'customer_credit', params: s.params.storeCustomer, query: s.creditEntryQuery, success: ok(s.creditEntryList) },
  { method: 'POST', url: `${M}/customers/:customerId/debts`, tag: 'Bon', summary: 'Catat bon: barang dibawa, dibayar nanti', auth: 'session', permission: 'bon.kelola',
    feature: 'customer_credit', params: s.params.storeCustomer, headers: s.headers.idempotency, body: s.debtBody, success: created(s.customer) },
  { method: 'POST', url: `${M}/customers/:customerId/payments`, tag: 'Bon', summary: 'Catat bayar bon (uang masuk di buku kas, boleh dicicil)', auth: 'session', permission: 'bon.kelola',
    feature: 'customer_credit', params: s.params.storeCustomer, headers: s.headers.idempotency, body: s.paymentBody, success: created(s.customer) },
  { method: 'POST', url: `${M}/customers/:customerId/entries/:entryId/reverse`, tag: 'Bon', summary: 'Batalkan catatan bon atau bayar dengan transaksi pembalik (diaudit)',
    auth: 'session', permission: 'kas.koreksi', feature: 'customer_credit', params: s.params.customerEntry, body: s.reasonBody, success: ok(s.customer) },
  /* stock count (feature 4) */
  { method: 'GET', url: `${M}/stock-takes`, tag: 'Stok', summary: 'Daftar stok opname', auth: 'session', permission: 'stok.opname',
    feature: 'stock_opname', params: s.params.storeId, query: s.dateRangeQuery, success: ok(s.stockTakeList) },
  { method: 'POST', url: `${M}/stock-takes`, tag: 'Stok', summary: 'Mulai stok opname: semua barang berstok dicatat jumlah di buku saat ini',
    auth: 'session', permission: 'stok.opname', feature: 'stock_opname', params: s.params.storeId, body: s.stockTakeBody, success: created(s.stockTake) },
  { method: 'GET', url: `${M}/stock-takes/:stockTakeId`, tag: 'Stok', summary: 'Rincian stok opname', auth: 'session', permission: 'stok.opname',
    feature: 'stock_opname', params: s.params.storeStockTake, success: ok(s.stockTake) },
  { method: 'PATCH', url: `${M}/stock-takes/:stockTakeId/counts`, tag: 'Stok', summary: 'Isi hasil hitung barang', auth: 'session',
    permission: 'stok.opname', feature: 'stock_opname', params: s.params.storeStockTake, body: s.stockTakeCountBody, success: ok(s.stockTake) },
  { method: 'POST', url: `${M}/stock-takes/:stockTakeId/finish`, tag: 'Stok',
    summary: 'Selesaikan stok opname: selisih tiap barang yang sudah dihitung dicatat sebagai penyesuaian, diaudit', auth: 'session',
    permission: 'stok.opname', feature: 'stock_opname', params: s.params.storeStockTake, success: ok(s.stockTake) },
  { method: 'GET', url: `${M}/cash/report`, tag: 'Pengeluaran & kas', summary: 'Laporan uang masuk dan keluar per periode (maksimal 366 hari)', auth: 'session',
    permission: 'kas.lihat_laporan', feature: 'cashbook', params: s.params.storeId, query: s.cashReportQuery, success: ok(s.cashReport) },
  { method: 'GET', url: `${M}/profit/report`, tag: 'Pengeluaran & kas', summary: 'Laporan untung rugi per periode (maksimal 366 hari): penjualan, modal barang, biaya', auth: 'session',
    permission: 'kas.lihat_laporan', feature: 'profit_report', params: s.params.storeId, query: s.cashReportQuery, success: ok(s.profitReport) },
  { method: 'GET', url: `${M}/cash/export`, tag: 'Pengeluaran & kas', summary: 'Unduh laporan kas satu periode sebagai berkas Excel (.xlsx), tanpa data pribadi pembeli', auth: 'session',
    permission: 'kas.lihat_laporan', feature: 'excel_export', params: s.params.storeId, query: s.cashReportQuery, success: xlsxFile,
    rateLimit: { max: 10, timeWindow: '10 minutes' } },
  { method: 'POST', url: `${M}/cash/entries/:entryId/reverse`, tag: 'Pengeluaran & kas', summary: 'Koreksi dengan transaksi pembalik (diaudit)',
    auth: 'session', permission: 'kas.koreksi', feature: 'cashbook', params: s.params.storeCashEntry, body: s.reasonBody, success: created(s.cashEntry) },
];
