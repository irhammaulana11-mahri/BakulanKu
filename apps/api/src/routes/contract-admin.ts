/** The platform admin: verification, stores and users, support access, billing, audit log, backups, summary, settings and WhatsApp gateways. */
import { apiSchema as s } from '@bakulanku/shared';
import { type RouteContract, ok, created, accepted, noContent, verifyLimit } from './contract-base';

export const adminRoutes: RouteContract[] = [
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
  { method: 'POST', url: '/v1/admin/merchant-registrations/:registrationId/cancel', tag: 'Admin',
    summary: 'Batalkan pendaftaran yang tidak pernah memasukkan kode WhatsApp (tanpa pesan ke nomornya, diaudit)', auth: 'admin',
    params: s.params.registrationId, body: s.reasonBody, success: noContent },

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
  { method: 'GET', url: '/v1/admin/backups/settings', tag: 'Admin', summary: 'Jadwal dan batas simpan pencadangan', auth: 'admin', success: ok(s.backupSettings) },
  { method: 'PUT', url: '/v1/admin/backups/settings', tag: 'Admin', summary: 'Ubah jadwal (jam WIB) dan batas simpan pencadangan; diaudit, dijalankan oleh server', auth: 'admin',
    body: s.backupSettingsBody, success: ok(s.backupSettings), rateLimit: { max: 20, timeWindow: '10 minutes' } },
  { method: 'POST', url: '/v1/admin/backups/:backupId/verify', tag: 'Admin', summary: 'Minta pemeriksaan keutuhan satu pencadangan (satu per waktu, diaudit); dikerjakan oleh server',
    auth: 'admin', params: s.params.adminBackup, success: accepted(s.databaseBackup), rateLimit: { max: 10, timeWindow: '10 minutes' } },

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
];
