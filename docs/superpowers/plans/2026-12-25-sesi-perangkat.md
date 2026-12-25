# Sesi per Perangkat Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make a stolen or forgotten session easy to find and end: one live session for admin and karyawan/kasir, a "devices signed in" list the owner can end one by one, and a WhatsApp notice to the owner when their account is opened from a device not seen before.

**Architecture:** Three new nullable/optional columns on `sesi` (device hash, device label, reason a session was ended) plus a long-lived device cookie. `createSession` ends the user's other live sessions in the same transaction when the policy is `admin` or `karyawan`. Two new session-authenticated routes list and end the signed-in user's own sessions. After a login of an owner from an unseen device the API queues one WhatsApp message through the existing notification queue (new kind `keamanan`). Nothing in the cookie, token, idle/maximum-age, TOTP or re-authentication rules changes.

**Tech Stack:** Fastify 5 + zod (`apps/api`), Drizzle + PostgreSQL 16 (`packages/db`), Next.js App Router (`apps/web`), BullMQ worker (`apps/worker`), Vitest, Playwright.

**Spec:** `docs/audit/SESSION-POLICY.md` (W-17a, session policy already in force) and the decisions of the product owner of 25 Des 2026 quoted in "Keputusan yang sudah ada" below. There is no separate design document: this plan is the design.

## Keputusan yang sudah ada

- 25 Des 2026, PO: pilih tiga langkah: (1) satu sesi aktif untuk admin dan karyawan/kasir, masuk di perangkat baru mengakhiri sesi lama; (2) pemilik boleh beberapa perangkat dengan daftar perangkat aktif yang bisa diakhiri satu per satu; (3) pemberitahuan WhatsApp ke pemilik saat ada masuk dari perangkat baru.
- Kebijakan sesi lama tetap: admin 15 menit / 8 jam, pemilik 30 menit / 7 hari, karyawan/kasir 15 menit / 12 jam, pembeli 30 hari. Aksi sensitif tetap butuh autentikasi ulang.
- Pembeli tidak dibatasi.

## Jawaban PO (25 Des 2026)

PO menyetujui rencana ini. Dua pertanyaan dijawab eksplisit: **(2) cookie perangkat `__Host-bk_device` disetujui** dan **(3) hanya label perangkat, tanpa alamat IP, disetujui**. Atas pertanyaan "setuju dengan jawaban bawaan 7 pertanyaan?" PO menjawab "iya", jadi jawaban bawaan di kurung untuk pertanyaan 1, 4, 5, 6, dan 7 berlaku. Persetujuan ini untuk rencana; **migrasi 0070 dan tiap tahap tetap menunggu persetujuan PO sendiri** sebelum dikerjakan dan sebelum dijalankan di server.

## Pertanyaan untuk PO sebelum Tahap 1 (jawaban bawaan di kurung)

1. **Pemilik sekaligus karyawan di toko lain.** Kebijakan sesi sudah memakai peran terketat (`currentPolicy`), jadi orang ini mendapat kebijakan `karyawan` dan ikut aturan satu sesi. (Setuju: sama dengan kebijakan sesi yang berlaku.)
2. **Cookie perangkat baru.** Pemberitahuan "perangkat baru" perlu tahu perangkat yang sama. Usulan: cookie `__Host-bk_device` (acak, HttpOnly, Secure, SameSite=Lax, 1 tahun), hanya hash-nya disimpan. Alternatif tanpa cookie (hanya label browser) tidak bisa membedakan perangkat dan akan salah terus. Perlu satu kalimat di Kebijakan Privasi. (Pakai cookie.)
3. **Data yang disimpan tentang perangkat.** Hanya label seperti "Chrome di Android" dari User-Agent. Tidak menyimpan alamat IP mentah (UU PDP, aturan 10). (Tanpa IP.)
4. **Siapa yang diberi tahu lewat WhatsApp.** Pemilik saja. Admin masuk dengan surel/kata sandi/TOTP dan sudah satu sesi; karyawan tidak punya nomor yang perlu dijaga seketat itu. (Pemilik saja.)
5. **Sesi yang sudah hidup saat rilis.** Dibiarkan. Aturan satu sesi berlaku pada login berikutnya; tidak ada pencabutan massal. (Dibiarkan.)
6. **Berapa lama baris sesi disimpan.** "Perangkat dikenal" dibaca dari baris `sesi` lama. Bila ada pembersihan yang menghapus baris lama, perangkat lama dianggap baru lagi (aman: lebih banyak pemberitahuan, bukan lebih sedikit). Perlu dicek di `retention.test.ts` sebelum Tahap 4. (Tidak diubah.)
7. **Tablet kasir bersama.** Dua kasir yang berbagi satu tablet tidak terpengaruh. Satu kasir yang masuk di tablet lalu di HP sendiri akan keluar dari tablet; uji dengan pedagang pilot. (Diuji di pilot.)

## Global Constraints

- Setiap tahap adalah **PR tersendiri**, tidak dicampur UI atau skema lain, dan **wajib review keamanan** oleh pihak selain pelaksana (aturan 17 di `CLAUDE.md`). Perubahan skema, kode auth, dan kode deploy hanya jalan setelah PO menyetujui rencana ini **dan** tiap tahap.
- Hanya **satu PR kontrak** OpenAPI (`packages/shared/src/api.ts`, `routes/contract.ts`, `docs/openapi.json`) terbuka pada satu waktu. Hanya Tahap 3 menyentuh kontrak.
- Token sesi: 32 byte acak, hanya SHA-256 yang disimpan; **token, hash token, nomor HP, kode OTP, dan alamat IP tidak pernah ditulis ke log, ke jawaban API, ke audit, atau ke pesan WhatsApp**. Daftar perangkat memakai `sesi.id`, bukan hash token.
- Query selalu di dalam `withContext`; `sesi` tidak punya `toko_id`, isolasi per pengguna lewat RLS yang ada. Role `bakulanku_app` hanya mendapat `UPDATE` untuk kolom yang memang harus ditulis.
- Migrasi ditulis tangan (bukan `drizzle-kit generate`) dengan entri `_journal.json` yang `when`-nya lebih besar dari entri sebelumnya (`migration-journal.test.ts`).
- Sesi diakhiri dengan menandai `dicabut_pada`; barisnya dihapus oleh pembersihan malam `bersihkan_data_kedaluwarsa()` (migrasi 0009) 30 hari setelah berakhir atau keluar.
- Penegakan di API; UI hanya menampilkan. Gagalnya pengiriman WhatsApp tidak pernah menghalangi login.
- Teks yang dilihat pengguna: Bahasa Indonesia sehari-hari, "Anda". Kode dan komentar: bahasa Inggris.
- Satu cabang, satu PR kecil (<30 menit direview), `pnpm check` dan `scripts/check-local.sh --record` lulus, commit tanpa atribusi AI.

## Review Focus

- **Dua login bersamaan oleh satu karyawan** (dua OTP terverifikasi hampir serentak): tanpa kunci, keduanya melihat "tidak ada sesi lain" dan keduanya hidup. Harus ada tepat satu sesi hidup. Tes dengan dua `createSession` paralel.
- **Pemilik mengakhiri sesi milik orang lain** lewat `DELETE /v1/auth/sessions/:id` dengan id tebakan: harus 404 yang sama dengan id yang tidak ada, tanpa membedakan "ada tapi bukan milik Anda".
- **Pemilik mengakhiri sesinya sendiri yang sedang dipakai**: perilakunya sama dengan keluar (cookie dihapus), bukan galat.
- **Cookie perangkat hilang atau dihapus**: dianggap perangkat baru, pemilik dapat satu pemberitahuan lagi. Dapat diterima, tetapi tes memastikan tidak ada pemberitahuan berulang pada login berikutnya dengan cookie yang sama.
- **Login pertama seumur hidup** (pengguna baru, belum ada sesi sebelumnya): tidak boleh mengirim "perangkat baru", karena tidak ada perangkat lama yang dibandingkan.
- **WhatsApp mati atau antrean penuh**: login tetap berhasil, tidak ada galat 500, tidak ada percobaan ulang yang menahan respons.
- **Sesi pembeli yang akhirnya menjadi karyawan** sudah ditolak oleh `findSession` (peran lebih ketat); tes memastikan aturan satu sesi tidak melemahkan itu.

---

## Tahap 1: Skema dan cookie perangkat (tanpa perubahan perilaku)

Perlu persetujuan skema dari PO. Setelah tahap ini hidup, login berjalan seperti sekarang; hanya mencatat label dan hash perangkat.

### Task 1: Migrasi 0070 dan skema Drizzle

**Files:**
- Create: `packages/db/migrations/0070_sesi_perangkat.sql`
- Modify: `packages/db/migrations/meta/_journal.json`, `packages/db/src/schema.ts` (tabel `sessions`)
- Test: `packages/db/test/sesi-perangkat.test.ts`

**Interfaces:**
- Produces: kolom `sesi.perangkat_hash text` (null), `sesi.perangkat_label text` (null), `sesi.dicabut_alasan text` (null) dengan CHECK `dicabut_alasan IN ('keluar','semua_perangkat','perangkat_baru','diakhiri_pengguna','perubahan_sensitif')` atau null, dan CHECK bahwa `dicabut_alasan` terisi hanya bila `dicabut_pada` terisi; indeks `(user_id, perangkat_hash)`. Di Drizzle: `sessions.deviceHash`, `sessions.deviceLabel`, `sessions.revokedReason`.
- Produces: `GRANT UPDATE (dicabut_alasan) ON sesi TO bakulanku_app` (kolom `dicabut_pada` sudah ada izinnya). `perangkat_hash` dan `perangkat_label` hanya ditulis saat INSERT; tidak ada izin UPDATE.

- [ ] **Step 1: Write the failing test** `sesi-perangkat.test.ts`: (a) tiga kolom ada dan boleh null; (b) `dicabut_alasan` di luar daftar ditolak CHECK; (c) `dicabut_alasan` tanpa `dicabut_pada` ditolak; (d) `bakulanku_app` boleh `UPDATE sesi SET dicabut_pada, dicabut_alasan` untuk sesinya sendiri dan **tidak** boleh `UPDATE perangkat_hash` atau `perangkat_label` (galat izin); (e) pengguna lain tidak melihat baris sesi ini (RLS).
- [ ] **Step 2: Run** `pnpm --filter @bakulanku/db exec vitest run test/sesi-perangkat.test.ts` — Expected: FAIL (kolom belum ada).
- [ ] **Step 3: Write `0070_sesi_perangkat.sql`** (tiga `ALTER TABLE ... ADD COLUMN`, dua CHECK, satu indeks, satu GRANT) dan entri journal `idx: 70` dengan `when` lebih besar dari 0069; samakan `schema.ts`.
- [ ] **Step 4: Run** tes yang sama plus `migration-journal.test.ts` — Expected: PASS.
- [ ] **Step 5: Commit** `feat(db): kolom perangkat dan alasan cabut pada sesi (migrasi 0070)`.

### Task 2: Cookie perangkat dan pencatatan saat `createSession`

**Files:**
- Modify: `apps/api/src/session.ts`, `apps/api/src/routes/auth.ts`, `apps/api/src/routes/admin-login.ts`
- Create: `apps/api/src/device.ts`
- Test: `apps/api/test/device-cookie.test.ts`, tambahan di `apps/api/test/session.test.ts` (atau berkas sesi yang ada)

**Interfaces:**
- Produces (`device.ts`): `DEVICE_COOKIE = '__Host-bk_device'`; `newDeviceId(): string` (32 byte acak, base64url); `deviceHash(secret: string, deviceId: string): string` (HMAC-SHA256, hex); `deviceLabel(userAgent: string | undefined): string` (mis. "Chrome di Android", "Safari di iPhone", "Peramban tidak dikenal"; tanpa versi lengkap, tanpa string User-Agent mentah); `deviceCookieHeader(id: string): string` (Max-Age 1 tahun, HttpOnly, Secure, SameSite=Lax, Path=/).
- Modifies: `createSession(db, userId, now, proven, device?: { hash: string; label: string })` menulis `perangkat_hash` dan `perangkat_label`. `device` opsional agar pemanggil lain dan tes lama tidak berubah.

- [ ] **Step 1: Write the failing tests**: `deviceLabel` untuk lima User-Agent contoh (Chrome Android, Safari iPhone, Firefox Windows, kosong, string aneh sepanjang 5 KB) tidak pernah mengembalikan User-Agent mentah dan tidak lebih dari 40 karakter; `POST /v1/auth/otp/verify` tanpa cookie perangkat mengirim `set-cookie` `__Host-bk_device` dan menyimpan hash (bukan id mentah) di baris sesi; dengan cookie yang sama hash yang sama dan **tidak** mengirim cookie baru; login admin ikut mencatat.
- [ ] **Step 2: Run** `pnpm --filter @bakulanku/api exec vitest run test/device-cookie.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement** `device.ts` dan sambungkan di `auth.ts` (`otp/verify`) dan `admin-login.ts`; rahasia HMAC dari `deviceSecret` yang sudah dipakai `registration.ts` (`Services.deviceSecret`).
- [ ] **Step 4: Run** tes tadi dan seluruh `pnpm --filter @bakulanku/api test` — Expected: PASS, tanpa tes lama yang berubah.
- [ ] **Step 5: Commit** `feat(api): cookie perangkat dan label perangkat dicatat saat masuk`.

### Task 3: Teks privasi untuk cookie perangkat

**Files:**
- Modify: `apps/web/src/content/privacy.tsx`
- Test: `apps/web/test/` yang memeriksa teks privasi bila ada; bila tidak ada, `e2e/` halaman `/kebijakan-privasi`.

- [ ] **Step 1: Write the failing test**: halaman privasi menyebut cookie perangkat (apa, untuk apa: mengenali perangkat dan memberi tahu pemilik saat ada masuk dari perangkat baru; masa simpan 1 tahun; hanya hash yang disimpan).
- [ ] **Step 2–4:** jalankan (gagal), tulis satu butir singkat di bagian cookie, jalankan (lulus).
- [ ] **Step 5: Commit** `docs(web): kebijakan privasi menyebut cookie perangkat`.

**Gerbang Tahap 1:** `pnpm check`, `scripts/check-local.sh --record`, review keamanan (hak kolom, tidak ada IP/UA mentah tersimpan atau terlog), persetujuan PO untuk migrasi, baru gabung. Migrasi dijalankan di server lewat `update.sh` (backup otomatis).

---

## Tahap 2: Satu sesi aktif untuk admin dan karyawan/kasir

Tanpa skema atau kontrak baru. Bergantung pada Tahap 1 (alasan cabut).

### Task 4: Akhiri sesi lain saat masuk, dalam transaksi yang sama

**Files:**
- Modify: `apps/api/src/session.ts`
- Test: `apps/api/test/session-satu-sesi.test.ts`

**Interfaces:**
- Produces: `endOtherLiveSessions(tx: Transaction, userId: string, keepTokenHash: string | null, reason: 'perangkat_baru' | 'diakhiri_pengguna' | 'perubahan_sensitif', now: Date): Promise<number>` yang menandai `dicabut_pada` dan `dicabut_alasan` pada sesi hidup milik `userId` selain `keepTokenHash`; mengembalikan jumlah yang diakhiri.
- Modifies: `createSession`: bila `policy` ∈ {`admin`, `karyawan`}, ambil kunci per pengguna (`pg_advisory_xact_lock(hashtext('sesi:' || userId))`) sebelum memeriksa sesi hidup, lalu `endOtherLiveSessions(..., 'perangkat_baru')` sebelum menyisipkan sesi baru, semuanya dalam satu transaksi.

- [ ] **Step 1: Write the failing tests**: karyawan masuk dua kali → sesi pertama `dicabut_alasan = 'perangkat_baru'`, hanya satu sesi hidup; admin sama; pemilik masuk dua kali → dua sesi hidup; pembeli → dua sesi hidup; pemilik yang juga karyawan di toko lain → satu sesi (kebijakan `karyawan`); **dua `createSession` paralel** untuk satu karyawan (`Promise.all`) → tepat satu sesi hidup; sesi yang sudah kedaluwarsa atau dicabut tidak dihitung dan tidak diubah.
- [ ] **Step 2: Run** `pnpm --filter @bakulanku/api exec vitest run test/session-satu-sesi.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement** helper dan sambungkan di `createSession`; jangan mengubah `findSession`, `markReauthenticated`, `revokeOtherSessions`.
- [ ] **Step 4: Run** tes tadi dan seluruh tes API — Expected: PASS.
- [ ] **Step 5: Commit** `feat(api): karyawan dan admin hanya punya satu sesi aktif`.

### Task 5: Perangkat lama diberi tahu alasannya

**Files:**
- Modify: `apps/api/src/guard.ts` (atau tempat 401 `perlu_masuk` dijawab), `apps/web/src/components/` sheet "sesi berakhir"
- Test: `apps/api/test/session-satu-sesi.test.ts` (tambahan), `apps/web/e2e/` spesifik sheet sesi berakhir

**Interfaces:**
- Produces: bila token ada tetapi barisnya `dicabut_alasan = 'perangkat_baru'`, API menjawab 401 dengan kode `sesi_diganti` dan pesan "Akun Anda masuk di perangkat lain. Silakan masuk lagi." Semua kasus lain tetap `perlu_masuk`. Pencarian alasan hanya terjadi bila `findSession` mengembalikan null dan cookie ada (tidak menambah query pada request normal). Kode `sesi_diganti` memicu sheet "sesi berakhir" yang sama dengan `perlu_masuk`, dengan teks sendiri. Ini menambah satu kode galat di `errorSchema`; periksa apakah ia perlu masuk kontrak (daftar kode) dan, bila ya, ikuti aturan satu PR kontrak.

- [ ] **Step 1: Write the failing tests**: sesi diganti → 401 `sesi_diganti`; sesi kedaluwarsa, idle, atau keluar biasa → tetap 401 `perlu_masuk`; token acak yang tidak dikenal → `perlu_masuk` (tidak membocorkan apakah token pernah ada); e2e: sheet menampilkan teks "masuk di perangkat lain".
- [ ] **Step 2–4:** gagal, implement, lulus (API dan e2e).
- [ ] **Step 5: Commit** `feat: perangkat lama tahu sesinya diganti perangkat lain`.

**Gerbang Tahap 2:** review keamanan (balapan login serentak, tidak ada pembeda token tak dikenal vs dicabut, penanganan 401 `onSessionEnded` tidak berubah), `check-local.sh --record`, persetujuan PO, gabung.

---

## Tahap 3: Daftar perangkat aktif untuk pemilik

Satu-satunya PR yang menyentuh kontrak OpenAPI. Bergantung pada Tahap 1.

### Task 6: Kontrak dan rute daftar serta akhiri sesi

**Files:**
- Modify: `packages/shared/src/api.ts`, `apps/api/src/routes/contract.ts`, `docs/openapi.json` (`pnpm openapi`), `apps/api/src/routes/auth.ts`, `apps/web/src/lib/api/endpoints.ts`
- Test: `apps/api/test/session-list.test.ts`

**Interfaces:**
- Produces: `GET /v1/auth/sessions` (auth: session) → `{ items: { id: uuid; label: string; createdAt: string; lastActiveAt: string; current: boolean }[] }`: hanya sesi **hidup** milik pengguna yang masuk, terbaru dulu, paling banyak 20. Tidak ada `tokenHash`, alamat IP, atau User-Agent mentah di jawaban.
- Produces: `DELETE /v1/auth/sessions/:id` → 204. Menandai sesi itu `dicabut_alasan = 'diakhiri_pengguna'`; bila itu sesi yang sedang dipakai, cookie dihapus (`Max-Age=0`) seperti keluar. Id yang bukan milik pengguna atau tidak ada → 404 `tidak_ditemukan` yang sama. Mencatat `audit_log` (`sesi.diakhiri`, kategori `akun`) tanpa nomor HP dan tanpa token; penolakan karena id asing juga dicatat (aturan 4).
- Endpoint tersedia bagi pengguna mana pun yang masuk (aturan satu sesi membuat daftar karyawan/admin selalu berisi satu); UI-nya hanya ditampilkan untuk pemilik.

- [ ] **Step 1: Write the failing tests**: daftar hanya memuat sesi hidup pengguna itu (bukan milik pengguna lain, bukan yang dicabut atau kedaluwarsa), menandai `current`, tidak memuat kolom sensitif (cek bentuk JSON persis); `DELETE` sesi lain milik sendiri → 204 dan sesi itu menolak request berikutnya dengan `sesi_diganti`/`perlu_masuk` sesuai alasan `diakhiri_pengguna` (`perlu_masuk`); `DELETE` sesi sendiri yang aktif → 204 + cookie dihapus; `DELETE` id milik pengguna lain → 404 dan tercatat di audit; tanpa sesi → 401; kontrak: bentuk jawaban cocok dengan skema zod.
- [ ] **Step 2: Run** `pnpm --filter @bakulanku/api exec vitest run test/session-list.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement** skema zod, rute, dan entri kontrak; jalankan `pnpm openapi`.
- [ ] **Step 4: Run** tes API + tes kontrak (`api-endpoints.test.ts`, tes openapi) — Expected: PASS.
- [ ] **Step 5: Commit** `feat(api): daftar perangkat yang masuk dan akhiri sesi satu per satu`.

### Task 7: Layar "Perangkat yang masuk" di Profil

**Files:**
- Create: `apps/web/src/components/profile/signed-in-devices.tsx`
- Modify: `apps/web/src/components/merchant/profile/merchant-profile-screen.tsx`
- Test: `apps/web/e2e/perangkat-masuk.spec.ts`, `apps/web/test/` bila ada logika murni

- [ ] **Step 1: Write the failing e2e** (360px, API tiruan sesuai skema): pemilik melihat "Perangkat ini" lalu perangkat lain dengan label dan "Terakhir aktif …"; tombol "Akhiri" (≥48px) meminta konfirmasi, memanggil `DELETE`, dan daftar menyegarkan; mengakhiri "Perangkat ini" berarti keluar; galat dan keadaan memuat memakai `ErrorBlock`/`StatusBlock`; tidak ada gulir samping; axe bersih.
- [ ] **Step 2–4:** gagal, implement, lulus (`pnpm --filter @bakulanku/web exec playwright test e2e/perangkat-masuk.spec.ts`).
- [ ] **Step 5: Commit** `feat(web): layar perangkat yang masuk di Profil pemilik`.

**Gerbang Tahap 3:** review keamanan (tidak ada kebocoran lintas pengguna, 404 seragam, audit), review frontend (Antigravity), `check-local.sh --record`, persetujuan PO, gabung.

---

## Tahap 4: Pemberitahuan WhatsApp saat ada masuk dari perangkat baru

Bergantung pada Tahap 1. Tanpa skema dan tanpa kontrak baru.

### Task 8: Jenis pesan `keamanan` dan teksnya

**Files:**
- Modify: `packages/shared/src/constants.ts` (`NOTIFICATION_KINDS`, `NOTIFICATION_POLICY`), `packages/shared/src/messages.ts`
- Test: `packages/shared/test/` (pesan) dan tes worker yang memeriksa semua jenis punya kebijakan

**Interfaces:**
- Produces: `NOTIFICATION_KINDS` + `'keamanan'`; `NOTIFICATION_POLICY.keamanan = { attempts: 10, ttlSeconds: 15 * 60 }` (tidak berguna lagi setelah seperempat jam). `newDeviceMessage({ label, timeText, profileUrl }): string` → "Ada yang masuk ke akun BakulanKu Anda dari {label} pada {timeText}. Jika itu bukan Anda, buka {profileUrl} lalu akhiri perangkat itu di bagian Perangkat yang masuk." Tidak memuat nomor HP, kode, atau alamat IP.

- [ ] **Step 1: Write the failing tests**: pesan memuat label dan waktu WIB, memakai "Anda", tidak memuat pola nomor telepon; `NOTIFICATION_POLICY` punya `keamanan` (tipe `Record<NotificationKind, …>` memaksa ini); worker menerima job `keamanan`.
- [ ] **Step 2–4:** gagal, implement, lulus (`pnpm --filter @bakulanku/shared test`, `pnpm --filter @bakulanku/worker test`).
- [ ] **Step 5: Commit** `feat: jenis pesan keamanan untuk pemberitahuan perangkat baru`.

### Task 9: Kirim pemberitahuan saat pemilik masuk dari perangkat baru

**Files:**
- Modify: `apps/api/src/routes/auth.ts`, `apps/api/src/session.ts`
- Test: `apps/api/test/device-notice.test.ts`

**Interfaces:**
- Produces: `isNewDevice(tx, userId, deviceHash): Promise<boolean>` yang benar bila pengguna **punya sesi sebelumnya** (hidup atau tidak) dan **tidak satu pun** memakai `deviceHash` itu. Pengguna tanpa sesi sebelumnya → salah (tidak ada perangkat lama untuk dibandingkan).
- Modifies: `POST /v1/auth/otp/verify`: setelah sesi dibuat, bila kebijakan `pemilik` dan `isNewDevice`, antrikan `notify({ to: user.phone, text: newDeviceMessage(...), kind: 'keamanan' })` **tanpa `storeId`** (lewat WhatsApp platform, bukan sesi WhatsApp lapak). Dibungkus `try/catch`: galat antrean dicatat tanpa nomor dan tidak mengubah jawaban login; tidak di-`await` dalam jalur yang menahan respons lebih dari yang perlu.

- [ ] **Step 1: Write the failing tests**: login pertama seumur hidup → tidak ada pesan; login kedua dengan cookie perangkat sama → tidak ada pesan; login dengan perangkat berbeda (cookie lain) → tepat satu pesan ke nomor pemilik dengan jenis `keamanan` dan tanpa `storeId`; karyawan dan admin → tidak ada pesan; `notify` yang melempar galat → login tetap 200 dan sesi dibuat; teks pesan tidak memuat nomor HP, kode, atau IP; pesan memuat label perangkat.
- [ ] **Step 2: Run** `pnpm --filter @bakulanku/api exec vitest run test/device-notice.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement**.
- [ ] **Step 4: Run** tes tadi dan seluruh tes API/worker — Expected: PASS.
- [ ] **Step 5: Commit** `feat(api): beri tahu pemilik lewat WhatsApp saat ada masuk dari perangkat baru`.

**Gerbang Tahap 4:** review keamanan, `check-local.sh --record`, uji nyata dengan nomor WhatsApp pilot (gateway sungguhan), persetujuan PO, gabung.

---

## Urutan dan ketergantungan

1 → (2 dan 3 dan 4, masing-masing sendiri). Urutan yang disarankan: **1, 3, 2, 4** (daftar perangkat memberi nilai terbesar paling murah; aturan satu sesi paling mengubah kebiasaan kerja kasir sehingga paling baik datang setelah ada cara melihat dan mengakhiri sesi). Tidak ada dua tahap yang boleh mengedit berkas yang sama bersamaan: `session.ts` dan `auth.ts` disentuh Tahap 1, 2, dan 4, jadi tahap itu berurutan, bukan paralel.

## Yang sengaja tidak dikerjakan

- Pembatasan satu perangkat untuk pemilik dan pembeli.
- Menyimpan alamat IP atau lokasi.
- Pencabutan massal sesi yang sudah hidup saat rilis.
- Rotasi token atau refresh token (hanya saat token native dibangun).
- Pemberitahuan ke admin atau karyawan.

## Self-review

- **Cakupan:** tiga permintaan PO dipetakan: satu sesi → Tahap 2; daftar perangkat → Tahap 3 (butuh Tahap 1); WhatsApp → Tahap 4 (butuh Tahap 1).
- **Konsistensi tipe:** `deviceHash`/`deviceLabel` dibuat di Task 2 dan dipakai Task 9; `endOtherLiveSessions` dibuat di Task 4 dan alasannya (`'diakhiri_pengguna'`) dipakai Task 6; alasan cabut sama dengan daftar CHECK di Task 1.
- **Proporsi:** sembilan task di empat PR; tiap task punya tes yang disebut dengan perilakunya.
