# Audit Keamanan Ulang Backend — BakulanKu

- **Target:** `/media/data/PROJECT/BakulanKu-bayar` (branch `fix/e2e-specs-2`, commit `90b8692`)
- **Sifat audit:** Review statis *read-only* (tanpa menjalankan perintah shell, migrasi, atau pengujian runtime)
- **Acuan kriteria:** Aturan 1–17 pada `CLAUDE.md` serta daftar periksa keamanan backend (otorisasi, aksi sensitif, validasi input & aritmetika, token/OTP/TOTP/sesi, unggahan berkas, gateway WA & kunci tersegel, logging, idempotensi & transaksi tunggal, endpoint publik, skrip deploy, dan aturan tembakau).

---

## 1. Ruang Lingkup dan Berkas yang Dibaca

Audit ini membaca langsung kode sumber dan konfigurasi berikut:

- **Aturan proyek:** `CLAUDE.md`
- **API (`apps/api/src/`):** `app.ts`, `server.ts`, `config.ts`, `guard.ts`, `session.ts`, `totp.ts`, `admin-password.ts`, `audit.ts`, `db-errors.ts`, `store-plan.ts`, `otp.ts`, `order-gate.ts`, `photo-storage.ts`, `proof-storage.ts`, `notifications.ts`
- **Rute API (`apps/api/src/routes/`):** `contract.ts`, `errors.ts`, `otp-replies.ts`, `store-scope.ts`, `auth.ts`, `admin-login.ts`, `admin-totp.ts`, `admin.ts`, `admin-common.ts`, `admin-stores.ts`, `admin-support.ts`, `admin-audit.ts`, `admin-summary.ts`, `admin-backups.ts`, `admin-subscription.ts`, `admin-billing.ts`, `platform-settings.ts`, `wa-gateway.ts`, `registration.ts`, `public-store.ts`, `buyer-orders.ts`, `merchant-orders.ts`, `order-payments.ts`, `pickups.ts`, `pos-sales.ts`, `catalog.ts`, `product-photos.ts`, `stock.ts`, `stock-takes.ts`, `expenses.ts`, `cash-book.ts`, `profit.ts`, `purchases.ts`, `customers.ts`, `stalls.ts`, `staff.ts`, `blocked-numbers.ts`, `billing.ts`, `plan-requests.ts`, `store-settings.ts`, `bank-account.ts`, `qris.ts`, `wa-settings.ts`
- **Shared (`packages/shared/src/`):** `index.ts`, `constants.ts`, `permissions.ts`, `plans.ts`, `money.ts`, `quantity.ts`, `pricing.ts`, `stock-cost.ts`, `wa-gateway-config.ts`, `api.ts`
- **Database & migrasi (`packages/db/`):** `src/index.ts`, `src/context.ts`, `src/sealed-key.ts`, `src/log-safe.ts`, `src/order-quota.ts`, `migrations/meta/_journal.json`, serta migrasi kritis `0001_security.sql`, `0005_tembakau.sql`, `0010_sesi_kebijakan.sql`, `0013_sesi_kebijakan_wajib.sql`, `0016_pengaturan_wa_toko.sql`, `0025_gateway_wa.sql`, `0027_gateway_wa_generik.sql`, `0028_gateway_wa_fonnte_watzap.sql`, `0029_produk_foto.sql`, `0033_bukti_bayar_pesanan.sql`, `0034_keamanan_pesanan.sql`, `0036_cari_pesanan_nomor.sql`, `0041_bukti_pendaftaran.sql`, `0046_harga_paket_publik.sql`, `0047_cadangan_database.sql`
- **Worker & WA (`apps/worker/src/`, `packages/wa/src/`):** `main.ts`, `config.ts`, `platform-sender.ts`, `store-sender.ts`, `wa-report.ts`, `jobs/notification.ts`, `jobs/wa-test.ts`, `jobs/scheduled.ts`, `packages/wa/src/index.ts`, `guarded-fetch.ts`, `wazap.ts`, `starsender.ts`, `fonnte.ts`, `watzap.ts`
- **Deploy (`deploy/`):** `lib.sh`, `setup.sh`, `update.sh`, `backup.sh`, `backup-request.sh`, `restore-test.sh`, `check.sh`, `roles.sql`, `nginx/bakulanku.conf`

---

## 2. Tabel Temuan

| ID | Tingkat | Lokasi (`file:line`) | Deskripsi | Dampak / Mengapa Penting | Saran Perbaikan |
|---|---|---|---|---|---|
| **BE-01** | **Sedang** | `apps/api/src/routes/contract.ts:253-258`, `packages/shared/src/permissions.ts:26-38`, `apps/api/src/routes/blocked-numbers.ts:23,40`, `packages/db/migrations/0034_keamanan_pesanan.sql:114-118` | Pemblokiran & buka blokir nomor (`POST/DELETE .../blocked-numbers`) memakai izin `toko.pengaturan` yang tidak terdaftar di `SENSITIVE_PERMISSIONS`. Akibatnya: (1) `guard.ts:111` tidak mewajibkan autentikasi ulang (`reauthIsFresh`), (2) `guard.ts:93` tidak mencatat percobaan ditolak ke `audit_log`, (3) `blocked-numbers.ts:23,40` melempar `Refused` tanpa menulis `audit_log` saat gagal (`sudah_diblokir`/`tidak_ditemukan`), dan (4) RLS `nomor_diblokir` memakai `app_staff_scope` bukan `app_owner_scope`. | Sesuai aturan 4, pengelolaan daftar blokir nomor termasuk aksi sensitif pemilik. Tanpa re-auth, sesi pemilik yang tertinggal dapat memblokir/membuka blokir pembeli; penolakan tidak tercatat di audit; dan di level DB, karyawan masih diizinkan oleh RLS untuk menyentuh `nomor_diblokir` jika lapisan API terlewati. | Pisahkan izin khusus (mis. `nomor.blokir` di `SENSITIVE_PERMISSIONS`, hanya pemilik), kembalikan `Refused` setelah mencatat `audit_log` pada kegagalan bisnis di `blocked-numbers.ts`, dan perketat RLS `nomor_diblokir` menjadi `app_owner_scope(toko_id)` pada migrasi baru. |
| **BE-02** | **Rendah** | `apps/api/src/routes/merchant-orders.ts:475-507`, `apps/api/src/routes/stock.ts:175-184` | Pada `POST .../orders/:orderId/cancel` (`pesanan.batalkan`) dan `POST .../stock-adjustments` (`stok.opname`), penolakan izin di `guard.ts` memang tercatat di `audit_log`, namun penolakan aturan bisnis di dalam handler (mis. `wrongStatus()`, `bukan_tidak_diambil`, `sudah_dibayar`, `pakai_kulakan`, `stok_tidak_dicatat`, `jumlah_pecahan`) melempar `Refused` sehingga transaksi di-rollback tanpa menulis baris `audit_log` dengan `result: 'ditolak'`. | Berbeda dengan `pos-sales.ts`, `expenses.ts`, `cash-book.ts`, `purchases.ts`, `customers.ts`, dan `stock-takes.ts` yang mengembalikan `Refused` setelah menulis `audit_log` penolakan agar tetap tersimpan saat transaksi commit. Penolakan bisnis pada pembatalan pesanan atau koreksi stok tidak meninggalkan jejak audit. | Ubah handler pembatalan pesanan dan `stock-adjustments` agar mencatat `audit_log` (`result: 'ditolak'`) lalu mengembalikan `Refused` (tanpa menulis perubahan data lain) sebelum melempar ke `fail()`. |
| **BE-03** | **Rendah** | `apps/worker/src/platform-sender.ts:57,95-96` | Pada `createPlatformSender`, adapter `starsender`, `fonnte`, dan `watzap` menerima `fetch: guarded` (`createGuardedFetch`), sedangkan `buildWazap` (`platform-sender.ts:57,96`) tidak meneruskan `fetch: guarded` sehingga memakai `fetch` global untuk alamat `baseUrl` WAZAP yang diisi admin di `/v1/admin/wa-gateways/wazap`. | Meskipun `isSafeGatewayUrl` memvalidasi teks URL saat disimpan (menolak literal IP dan TLD internal), tanpa `createGuardedFetch` tidak ada pemeriksaan resolusi DNS terhadap IP privat/internal (SSRF via DNS atau DNS rebinding) jika admin salah/jahat mengisi domain yang mengarah ke jaringan lokal. | Teruskan `fetch: guarded` pada `buildWazap` di `apps/worker/src/platform-sender.ts` (serupa dengan `store-sender.ts:93`). |
| **BE-04** | **Info** | `deploy/nginx/bakulanku.conf:7`, `apps/api/src/routes/contract.ts:68,219,355` | Konfigurasi nginx menetapkan `client_max_body_size 1m;`, sedangkan rute unggah foto pendaftaran, bukti bayar pesanan, dan bukti transfer paket di `contract.ts` mengizinkan berkas hingga 5 MB (~6,7 MB base64, `bodyLimit: 7 * 1024 * 1024`). | Bukan kerentanan keamanan, melainkan ketidaksesuaian batas yang akan menyebabkan unggahan bukti/foto di atas ~750 KB ditolak nginx (`413 Request Entity Too Large`) di produksi. | Sesuaikan `client_max_body_size` (mis. `8m` hanya pada lokasi API unggah atau server block sesuai kebutuhan) dengan persetujuan PO saat peninjauan deploy. |

---

## 3. Hal yang Diperiksa dan Dinyatakan Baik

1. **Otorisasi, Isolasi Tenant, & RLS:**
   - `apps/api/src/guard.ts:44-52,84-101` memverifikasi keanggotaan `pemilik`/`karyawan` per `:storeId` melalui `withContext` (mengembalikan `404 toko_tidak_ditemukan` untuk mencegah enumerasi toko) dan memeriksa izin menggunakan `hasPermission(access, route.permission)` (`packages/shared/src/permissions.ts:57-71`), bukan nama peran.
   - `GRANTABLE_PERMISSIONS` (`permissions.ts:18-20`) hanya memuat 4 izin non-sensitif; `hasPermission` mengabaikan kunci izin lain meskipun baris DB dimodifikasi.
   - Seluruh query di handler toko memfilter `storeId` dan berjalan di dalam `withContext(db, { userId, storeId })` (`store-scope.ts:21-42`), diperkuat RLS PostgreSQL (`0001_security.sql:32-35`).
   - Kasir (`pos-sales.ts:173-178`) memverifikasi izin `bon.kelola` dan fitur paket `customer_credit` secara eksplisit saat `paymentChannel === 'bon'` sehingga karyawan kasir tidak dapat mencatat bon.
   - Admin tidak dapat melihat data keuangan toko tanpa `akses_support` (`admin-stores.ts`, `admin-summary.ts`, `admin-audit.ts:53`, `admin-support.ts:79-112`), dan seluruh akses/pembacaan/penolakan `orders-today` dicatat ke `audit_log` dalam transaksi yang sama.

2. **Aksi Sensitif (Aturan 4) selain BE-01 & BE-02:**
   - `PUT /bank-account` (`bank-account.ts:33-65`), `PUT/DELETE /qris` (`qris.ts:27-64`), `PUT/DELETE /wa-settings` (`wa-settings.ts:54-99`), `POST/PATCH/DELETE /staff` (`staff.ts:59-155`), `POST /pos-sales/:orderId/void` (`pos-sales.ts:89-162`), `POST /expenses/:expenseId/void` (`expenses.ts:44-88`), `POST /cash/entries/:entryId/reverse` (`cash-book.ts:132-177`), `POST /purchases/:purchaseId/void` (`purchases.ts:148-199`), `POST /customers/:customerId/entries/:entryId/reverse` (`customers.ts:75-126`), `stock-takes.ts`, dan `stalls.ts` semuanya memakai izin di `SENSITIVE_PERMISSIONS`, mewajibkan `reauthIsFresh`, memeriksa `sessionIsLive` di bawah kunci baris transaksi (`bank-account.ts:41`, `qris.ts:36`, `wa-settings.ts:46`), dan menulis `audit_log` dalam transaksi yang sama. `PUT /bank-account` juga mencabut seluruh sesi lain pemilik (`revokeOtherSessions`).

3. **Validasi Input, Uang, Berat, & Stok (Aturan 1, 11–13):**
   - Seluruh skema body di `packages/shared/src/api.ts` menggunakan `z.strictObject(...)` dan divalidasi oleh `fastify-type-provider-zod` (`app.ts:114-121`).
   - Nominal uang memakai `rupiahSchema` (`z.int().min(0)`) serta `sumRupiah`/`assertRupiah` (`money.ts:4-18`).
   - Kuantitas & stok memakai string desimal (`quantitySchema`, `stockQuantitySchema`) yang dihitung dalam `BigInt` perseribu (`quantity.ts:14-39`, `stock-cost.ts:10-16`), tanpa aritmetika *floating-point*.
   - `kas`, `piutang`, `audit_log`, dan `akses_support` dijaga *append-only* oleh trigger DB (`0001_security.sql:187-196`).

4. **Token Pesanan, OTP, TOTP, Sesi, & Rate Limit (Aturan 6, 17):**
   - Token sesi (`session.ts:13-14`) 256-bit acak, disimpan sebagai hash SHA-256, cookie `__Host-bk_session` (`HttpOnly; Secure; SameSite=Lax`). Kebijakan idle/maks per peran (`constants.ts:138-143`) dan penolakan sesi lama saat peran naik (`session.ts:83-84`) sudah sesuai aturan 17.
   - OTP (`otp.ts:63-131`) dieksekusi atomik via skrip Lua Redis dengan HMAC-SHA256 untuk nomor dan kode, dilengkapi jeda 45 detik, batas 5x/jam, dan maks 5 salah percobaan. Nomor admin diblokir dari login OTP dengan respons identik untuk mencegah enumerasi (`auth.ts:91,105`).
   - Login admin (`admin-login.ts`, `admin-password.ts`) memakai `scrypt` (`N=2^17, r=8, p=1`), `timingSafeEqual`, dummy hash untuk email tak dikenal, pembatasan konkurensi (maks 2 slot), dan penguncian akun 15 menit setelah 5 gagal.
   - TOTP (`totp.ts`) memakai `timingSafeEqual`, pemajuan `lastStep` untuk anti-replay, pembatasan 5 percobaan per 15 menit di Redis, dan enkripsi kunci AES-256-GCM.
   - `confirmToken` pada `/confirm-phone` dibandingkan dengan `timingSafeEqual` (`buyer-orders.ts:449`).

5. **Unggahan Berkas:**
   - `photo-storage.ts` dan `proof-storage.ts` memvalidasi `storeId` dan `id` dengan regex UUID ketat serta ekstensi dari allowlist (tanpa path dari input pengguna), memeriksa *magic bytes* (`sniffPhotoType`, `sniffProofType`) dan round-trip base64, serta menyajikan respons dengan `Content-Security-Policy: default-src 'none'; sandbox` dan `X-Content-Type-Options: nosniff`.

6. **Kunci Tersegel WhatsApp & SSRF:**
   - Penyegelan kunci (`packages/db/src/sealed-key.ts`) memakai RSA-OAEP SHA-256 (>= 2048-bit) + AES-256-GCM dengan konteks `storeId` dan `version` terikat pada OAEP label dan GCM AAD.
   - Role `bakulanku_app` tidak memiliki hak `SELECT` pada kolom `kunci_tersegel` (`0016_pengaturan_wa_toko.sql:31`, `0025_gateway_wa.sql:39`), dan hanya role worker (`bakulanku_worker_fn`) yang dapat memanggil fungsi dekripsi/kirim (`deploy/roles.sql:3-11`).

7. **Logging (Aturan 10):**
   - `app.ts:109-111` menyensor header sensitif dan tidak mencatat body; `loggableError` (`packages/db/src/log-safe.ts`) membuang nilai parameter query/detail PostgreSQL; worker (`notification.ts`, `wa-test.ts`, `scheduled.ts`) dan adapter WA (`packages/wa/src/*.ts`) tidak pernah mencatat nomor HP, OTP, token, atau isi pesan.

8. **Idempotensi & Transaksi Tunggal (Aturan 12):**
   - Operasi tulis kritis (`orders`, `pos-sales`, `expenses`, `purchases`, `stock-adjustments`, `debts`, `payments`) memakai `idempotency-key` dengan `pg_advisory_xact_lock` dan verifikasi kesamaan payload.
   - Pengurangan stok, pencatatan pembayaran/kas, HPP, dan perubahan status pada `pos-sales`, `pickups`, `payment/accept`, dan `purchases` berjalan dalam satu transaksi DB.

9. **Endpoint Publik & Aturan Tembakau (Aturan 15):**
   - Endpoint publik (`/v1/plan-prices`, `/v1/support-contact`, `/v1/markets`, `/v1/search/stores`, `/v1/stores/:slug*`, `/v1/merchant-registrations/:registrationId`) hanya mengembalikan kolom publik yang diperlukan dan dilindungi fungsi `SECURITY DEFINER` atau RLS.
   - Aturan tembakau ditegakkan berlapis: filter API (`public-store.ts:43`, `buyer-orders.ts:96`, `merchant-orders.ts:219`) dan DB (`0005_tembakau.sql`: RLS `produk`, trigger `produk_tembakau`, `satuan_tembakau`, `item_tembakau`, `pesanan_tembakau`, serta allowlist satuan `bungkus`/`slop`/`dus`).

10. **Skrip Deploy (`deploy/*.sh`):**
    - Pemisahan hak istimewa (`bakulanku` vs `bakulanku-worker` vs `bakulanku-build`), `umask 077` untuk berkas env rahasia, tidak ada rahasia di argumen baris perintah (`roles.sql` via stdin, `check.sh` via `curl -K` dan stdin), tidak ada berkas sementara tidak aman di `/tmp`, serta alur `backup-request.sh` -> `backup.sh` memvalidasi UUID dengan regex dan memakai variabel `psql` (`:'rid'`).

---

## 4. Hal yang Tidak Dapat Diperiksa

Karena review ini bersifat statis (*read-only*, tanpa menjalankan perintah shell):
- Eksekusi aktual seluruh test suite (`pnpm test`, `pnpm check`, `test:e2e:full`), termasuk verifikasi runtime kebijakan RLS dan trigger pada PostgreSQL 16 serta skrip Lua pada Redis.
- Kinerja dan perilaku aktual `deploy/*.sh` pada lingkungan server/systemd nyata (termasuk izin direktori `/etc/bakulanku` dan `/srv/data/bakulanku` di host produksi).
- Perilaku gateway WhatsApp pihak ketiga (WAZAP, StarSender, Fonnte, WatZap) secara langsung di jaringan produksi.
