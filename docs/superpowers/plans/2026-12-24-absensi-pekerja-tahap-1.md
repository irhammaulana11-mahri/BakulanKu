# Absensi pekerja (Tahap 1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Pemilik Pedagang dan Juragan mencatat pekerja (dengan atau tanpa akun login), tugasnya, dan absensinya; pekerja yang punya akun absen sendiri dengan Masuk dan Pulang; ada rekap bulanan.

**Architecture:** Dua tabel baru per lapak (`pekerja`, `absensi`) dengan RLS dan trigger penjaga; enam rute API yang mengikuti pola `contract.ts` + `inStore`; satu fitur paket `workforce` dan batas jumlah pekerja di `PLAN_LIMITS`; layar Tim untuk pemilik dan layar Absen untuk pekerja di web PWA.

**Tech Stack:** PostgreSQL 16 + Drizzle (migrasi SQL tulis tangan), Fastify + zod (`packages/shared/src/api.ts`), Next.js App Router + Tailwind, vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-24-absensi-gaji-design.md` (disetujui PO 24 Des 2026: mulai paket Pedagang; batas 5 pekerja per lapak di Pedagang dan 15 di Juragan; Tahap 1 saja).

## Global Constraints

- Nama kode, tipe, berkas, komentar: bahasa Inggris. Teks yang dilihat pengguna: Bahasa Indonesia sehari-hari, sapaan "Anda". Nama tabel dan kolom DB: Indonesia (`pekerja`, `absensi`, `toko_id`); properti Drizzle dan JSON API: Inggris (`workers`, `attendance`, `storeId`).
- Tabel baru ber-`toko_id` wajib: RLS aktif, policy, tes isolasi, FK gabungan `(id, toko_id)` (CLAUDE.md "Akses database").
- "Hari ini" dihitung di zona waktu toko (`storeToday`), waktu disimpan `timestamptz`.
- Fitur per paket hanya lewat `canUse()`; API menegakkan, UI menyembunyikan. `workforce` mulai dari Pedagang (bukan Pemula). Batas: `workers` Pedagang 5, Juragan 15 per lapak, Pemula 0.
- Tombol minimal 48px, kontras 4,5:1, nyaman di 360px; tanpa hex di komponen.
- Tidak ada klaim fitur yang belum ada (aturan 16). Tugas "kasir" di Tahap 1 hanya label; jangan menulis di UI bahwa ia membatasi akses Kasir.
- Nomor HP, OTP, token tidak boleh masuk log.
- Satu PR kontrak OpenAPI pada satu waktu; `pnpm openapi` meregenerasi `docs/openapi.json` dan `docs/api.md`.
- Branch `feat/tim-absensi`. Pesan commit tanpa atribusi AI. Gerbang lokal `NEXT_PUBLIC_MAPTILER_KEY=kunci-uji-lokal scripts/check-local.sh --record` harus lulus untuk commit yang diajukan; catatannya di-commit terpisah. Jangan menghapus branch atau menggabung tanpa persetujuan PO.
- **Keputusan perancang (tandai ke PO di handoff):** izin `tim.kelola` hanya milik pemilik dan tidak bisa diberikan, tetapi **tidak** dimasukkan ke `SENSITIVE_PERMISSIONS` (tanpa kode WhatsApp ulang), karena mencatat absen itu kerja harian. Gantinya: setiap perubahan tulis (tambah, ubah, catat absen) menulis `audit_log`, dan penolakan karena aturan bisnis ikut dicatat lewat `onRefusal`. Penolakan izin oleh guard untuk non-sensitif tidak diaudit oleh guard.

## Review Focus

1. Absen dekat tengah malam: `now` = 2026-12-24T18:30Z adalah 25 Des 01:30 WIB; Masuk harus tercatat di tanggal 2026-12-25, bukan 24. (Task 4)
2. Dua ketukan Masuk berbarengan atau ulang: satu baris saja, yang kedua 409 `sudah_tercatat`. (Task 4)
3. Paket turun ke Pemula: daftar pekerja dan absensi lama tetap terbaca, semua tulis ditolak 403 `fitur_paket`. (Task 4)
4. Pekerja dinonaktifkan: riwayat tetap terbaca, tidak bisa absen baru, dan mengaktifkan lagi dihitung terhadap batas 5/15. (Task 4)
5. Jam pulang sebelum jam masuk, tanggal di masa depan, atau status di luar daftar: 400 dengan pesan jelas, tanpa baris tersimpan. (Task 4)
6. Akun karyawan dicabut dari lapak (`DELETE /staff/:id`) lalu mencoba Masuk: ditolak oleh guard keanggotaan; baris `pekerja` tetap ada dan `user_id` boleh dilepas pemilik. (Task 4)

## File Structure

- Create `packages/db/migrations/0062_pekerja_absensi.sql`; modify `packages/db/migrations/meta/_journal.json`, `packages/db/src/schema.ts`.
- Create `packages/db/test/tim.test.ts`.
- Modify `packages/shared/src/plans.ts`, `permissions.ts`, `constants.ts`, `api.ts`; tests in `packages/shared/test/`.
- Create `apps/api/src/routes/workers.ts` (pekerja) and `apps/api/src/routes/attendance.ts`; modify `contract.ts`, `app.ts`; create `apps/api/test/workers.test.ts`, `apps/api/test/attendance.test.ts`.
- Create `apps/web/src/lib/team.ts` (helper murni), `apps/web/src/components/merchant/team/*`, `apps/web/src/app/(pedagang)/pedagang/tim/page.tsx`, `.../absen/page.tsx`; modify `apps/web/src/lib/api/endpoints.ts`, `apps/web/src/components/merchant/settings/more-screen.tsx`; tests `apps/web/test/team.test.ts`, `apps/web/e2e/tim.spec.ts`.
- Modify `docs/handoff.md`, `docs/plan.md`, `docs/erd.md`, `CLAUDE.md` + `AGENTS.md` (aturan 16, setelah fitur jadi), `docs/openapi.json`, `docs/api.md`.

---

### Task 1: Paket, izin, dan konstanta di `packages/shared`

**Files:**
- Modify: `packages/shared/src/plans.ts`, `packages/shared/src/permissions.ts`, `packages/shared/src/constants.ts`
- Test: `packages/shared/test/plans.test.ts` (atau berkas tes paket yang ada), `packages/shared/test/permissions.test.ts`

**Interfaces:**
- Produces: fitur `'workforce'` di `FEATURES`, ada di `PEDAGANG` dan `juragan`, tidak di `PEMULA`; `PlanLimits.workers: number` (pemula 0, pedagang 5, juragan 15); izin `'tim.kelola'` (pemilik saja, tidak grantable, tidak sensitif) dan `'absensi.mandiri'` (ada di `STAFF_DEFAULTS`); `ATTENDANCE_STATUSES = ['hadir','izin','sakit','alpa','libur'] as const`; `ATTENDANCE_SOURCES = ['pemilik','mandiri'] as const`; `WORKER_TASK_MAX = 40`.

- [ ] **Step 1: Tulis tes yang gagal.** Plans: `canUse('workforce', pemula)` false, pedagang dan juragan true; `limitsFor(...).workers` 0, 5, 15. Permissions: pemilik punya `tim.kelola` dan `absensi.mandiri`; karyawan punya `absensi.mandiri` tetapi tidak `tim.kelola`, juga bila `grants` dipalsukan (tambahkan `'tim.kelola'` ke daftar "ignores a forged grant of owner-only"); `Object.keys(SENSITIVE_PERMISSIONS)` tidak berubah.
- [ ] **Step 2: Jalankan** `pnpm --filter @bakulanku/shared exec vitest run` — Expected: gagal.
- [ ] **Step 3: Implementasi** pada tiga berkas di atas. `PlanLimits` mendapat `workers`; periksa semua pemakai `PlanLimits` yang diketik ulang (typecheck akan menunjukkannya).
- [ ] **Step 4: Jalankan** `pnpm --filter @bakulanku/shared exec vitest run && pnpm typecheck` — Expected: lulus.
- [ ] **Step 5: Commit** `feat(shared): fitur workforce, batas pekerja, dan izin tim`

### Task 2: Migrasi, skema Drizzle, dan RLS

**Files:**
- Create: `packages/db/migrations/0062_pekerja_absensi.sql`
- Modify: `packages/db/migrations/meta/_journal.json` (entri `idx` berikutnya, `when` = sebelumnya + 1000, tag `0062_pekerja_absensi`), `packages/db/src/schema.ts`
- Test: `packages/db/test/tim.test.ts`

**Interfaces:**
- Produces (Drizzle): `workers` (`pekerja`): `id`, `storeId`, `name text`, `task text`, `workDays smallint[]` (ISO 1 Senin sampai 7 Minggu), `userId uuid|null`, `active boolean default true`, `createdAt`; `attendance` (`absensi`): `id`, `storeId`, `workerId`, `date date`, `status text`, `clockIn timestamptz|null`, `clockOut timestamptz|null`, `note text|null`, `recordedBy uuid`, `source text`, `createdAt`, `updatedAt`.
- Constraint: `pekerja` `UNIQUE(id, toko_id)`; `CHECK char_length(btrim(nama)) BETWEEN 2 AND 80`, `char_length(btrim(tugas)) BETWEEN 1 AND 40`, `hari_kerja` tidak kosong dan tiap elemen 1..7; unique parsial `pekerja(user_id) WHERE user_id IS NOT NULL`. `absensi`: `UNIQUE(pekerja_id, tanggal)`, FK `(pekerja_id, toko_id)` ke `pekerja(id, toko_id)`, `CHECK status IN (...)`, `CHECK sumber IN ('pemilik','mandiri')`, `CHECK jam_pulang IS NULL OR jam_masuk IS NULL OR jam_pulang >= jam_masuk`.

- [ ] **Step 1: Tulis tes DB yang gagal** di `tim.test.ts` (pola `multi-stall.test.ts`: `createTestDatabase`, `createStoreWithData`, `withContext`). Kasus: (a) pemilik toko A tidak melihat atau mengubah `pekerja` dan `absensi` toko B; (b) karyawan hanya melihat `pekerja` yang `user_id`-nya dirinya dan absensinya sendiri, tidak bisa `INSERT` atau `UPDATE` `pekerja`; (c) karyawan boleh `INSERT` `absensi` hanya untuk pekerja miliknya dengan `sumber='mandiri'` dan `dicatat_oleh` dirinya, dan ditolak untuk pekerja lain atau `sumber='pemilik'`; (d) karyawan boleh `UPDATE` hanya `jam_pulang` yang masih kosong pada baris `hadir` miliknya, perubahan kolom lain ditolak trigger; (e) pemilik boleh mengubah semuanya; (f) tidak ada `DELETE` untuk `bakulanku_app`; (g) satu akun tidak bisa terhubung ke dua pekerja; (h) constraint panjang nama, hari kerja, dan jam pulang < jam masuk menolak.
- [ ] **Step 2: Jalankan** `pnpm --filter @bakulanku/db exec vitest run test/tim.test.ts` — Expected: gagal (tabel belum ada). (Nyalakan Postgres uji dengan perintah di CLAUDE.md memory; matikan sesudahnya.)
- [ ] **Step 3: Tulis migrasi** dengan `GRANT SELECT, INSERT, UPDATE` pada kedua tabel ke `bakulanku_app` (tanpa DELETE), `ENABLE ROW LEVEL SECURITY`, dan policy memakai `app_owner_scope`, `app_staff_scope`, `app_user_id()`. Policy `pekerja`: SELECT `app_owner_scope(toko_id) OR (app_staff_scope(toko_id) AND user_id = app_user_id())`; INSERT dan UPDATE `app_owner_scope(toko_id)`. Policy `absensi`: SELECT owner, atau staff dengan `pekerja_id IN (SELECT id FROM pekerja)` (RLS `pekerja` membatasi ke dirinya); INSERT owner, atau staff dengan pekerja miliknya + `sumber='mandiri'` + `dicatat_oleh = app_user_id()`; UPDATE owner atau pekerja miliknya. Trigger `absensi_jaga` (BEFORE UPDATE): bila `NOT app_is_owner(NEW.toko_id)`, hanya `jam_pulang` yang boleh berubah, dari NULL, pada baris berstatus `hadir`; selain itu `RAISE EXCEPTION ... USING ERRCODE='check_violation'`. Trigger kedua (BEFORE UPDATE) mengisi `diubah_pada = now()`. Skema Drizzle mengikuti.
- [ ] **Step 4: Jalankan** tes DB baru, `migration-journal.test.ts`, dan seluruh `pnpm --filter @bakulanku/db exec vitest run` — Expected: lulus (termasuk tes RLS generik bila ada yang memeriksa semua tabel ber-`toko_id`).
- [ ] **Step 5: Perbarui** `docs/erd.md` (dua tabel baru). **Commit** `feat(db): tabel pekerja dan absensi dengan RLS`

### Task 3: Kontrak API (schema zod, rute, titik akses web)

**Files:**
- Modify: `packages/shared/src/api.ts`, `apps/api/src/routes/contract.ts`, `apps/web/src/lib/api/endpoints.ts`, `docs/openapi.json`, `docs/api.md`
- Test: `apps/api/test/contract.test.ts` (yang ada harus tetap lulus)

**Interfaces:**
- Produces schema (`api.ts`, semua `z.strictObject`): `worker = { id, name, task, workDays: number[], userId: id|null, active: boolean, linkedName: string|null }`; `workerList = { limit: number, activeCount: number, items: worker[] }`; `workerBody = { name: trim 2..80, task: trim 1..40 default 'helper', workDays: int 1..7 unik, min 1 (default [1..6]), userId?: id }`; `workerPatchBody` = semua opsional + `active?: boolean` + `userId?: id|null` (null melepas akun), minimal satu bidang; `attendanceQuery = { month: /^\d{4}-(0[1-9]|1[0-2])$/ }`; `attendanceDay = { date, status, clockIn: iso|null, clockOut: iso|null, note: string|null, source }`; `attendanceMonth = { month, today: date, workers: [{ workerId, name, task, active, counts: { hadir, izin, sakit, alpa, libur: int }, days: attendanceDay[] }] }`; `attendanceBody = { status: enum ATTENDANCE_STATUSES, clockIn?: iso, clockOut?: iso, note?: trim max 200 }`; `myAttendance = { workerId, name, task, today: date, todayRecord: attendanceDay|null, days: attendanceDay[] }` (bulan berjalan).
- Produces params: `s.params.storeWorker`, `s.params.storeWorkerDate` (`workerId`, `date`).
- Produces rute (semua `tag: 'Tim'`, `auth: 'session'`, `params` termasuk `storeId`):
  `GET ${M}/workers` (`tim.kelola`, tanpa `feature`, supaya terbaca setelah paket turun) → `workerList`;
  `POST ${M}/workers` (`tim.kelola`, `feature: 'workforce'`) → 201 `worker`;
  `PATCH ${M}/workers/:workerId` (`tim.kelola`, `feature: 'workforce'`) → `worker`;
  `GET ${M}/attendance?month=` (`tim.kelola`, tanpa `feature`) → `attendanceMonth`;
  `PUT ${M}/workers/:workerId/attendance/:date` (`tim.kelola`, `feature: 'workforce'`) → `attendanceDay`;
  `GET ${M}/attendance/me` (`absensi.mandiri`, tanpa `feature`) → `myAttendance`;
  `POST ${M}/attendance/me/clock-in` dan `POST ${M}/attendance/me/clock-out` (`absensi.mandiri`, `feature: 'workforce'`) → `attendanceDay`.
- Endpoint web (nama): `listWorkers`, `addWorker`, `updateWorker`, `getAttendanceMonth`, `setAttendance`, `getMyAttendance`, `clockIn`, `clockOut`.

- [ ] **Step 1: Tulis tes** kecil di `apps/api/test/contract.test.ts` atau berkas baru: setiap rute baru ada di `contract` dengan izin dan fitur di atas, dan `pnpm openapi` tidak menimbulkan diff liar. Jalankan — Expected: gagal.
- [ ] **Step 2: Implementasi** schema, rute, dan endpoint web. Pesan validasi Bahasa Indonesia ("Isi nama pekerja, paling sedikit 2 huruf.", "Pilih hari kerja.").
- [ ] **Step 3: `pnpm openapi`**, lalu `pnpm --filter @bakulanku/api exec vitest run test/contract.test.ts` — Expected: lulus.
- [ ] **Step 4: Commit** `feat(api): kontrak pekerja dan absensi` (satu-satunya PR kontrak yang terbuka).

### Task 4: Penanganan API pekerja dan absensi

**Files:**
- Create: `apps/api/src/routes/workers.ts`, `apps/api/src/routes/attendance.ts`
- Modify: `apps/api/src/app.ts` (daftarkan `workerHandlers`, `attendanceHandlers` dengan `{ db, now }` seperti `blockedNumberHandlers`)
- Test: `apps/api/test/workers.test.ts`, `apps/api/test/attendance.test.ts` (pola `stalls.test.ts`: `createHarness`, `h.store`, `h.request`)

**Interfaces:**
- Consumes: kontrak Task 3; `inStore`, `context`, `Refused`, `M` dari `store-scope`; `limitsFor`, `canUse` dari shared; `storeToday` (hari ini zona toko, diberikan `inStore` sebagai argumen kedua `today`).
- Produces kode galat: `batas_pekerja` (409), `bukan_karyawan_lapak` (400), `akun_sudah_terhubung` (409), `pekerja_tidak_ada` (404), `bukan_pekerja` (404, akun yang bukan pekerja memanggil `/attendance/me`), `tanggal_depan` (400), `jam_tidak_masuk_akal` (400), `sudah_tercatat` (409), `belum_masuk` (409), `pekerja_nonaktif` (409).

- [ ] **Step 1: Tulis tes yang gagal** (nama tes menyatakan perilaku):
  - workers: pemilik Pedagang menambah pekerja tanpa akun (201, `audit_log` `pekerja.tambah`); pemilik Pemula 403 `fitur_paket`; batas 5 di Pedagang dan 15 di Juragan (`batas_pekerja`, ditolak dan diaudit, baris ke-6 tidak ada); menghubungkan `userId` karyawan lapak itu berhasil, karyawan lapak lain atau pemilik 400 `bukan_karyawan_lapak`, akun yang sudah terhubung 409; PATCH nonaktif lalu aktif lagi dihitung terhadap batas; karyawan memanggil rute pemilik 403; pemilik lapak lain tidak melihat atau mengubah pekerja ini (404/kosong); GET tetap 200 setelah paket turun ke Pemula sementara POST 403 (Review Focus 3, 4).
  - attendance (pemilik): PUT mencatat `hadir` dengan jam, mengganti jadi `izin`, setiap perubahan menulis `audit_log` `absensi.catat` dengan nilai lama dan baru; tanggal besok 400 `tanggal_depan`; `clockOut` < `clockIn` 400 `jam_tidak_masuk_akal`; pekerja nonaktif 409; GET bulan mengembalikan `counts` benar dan `days` urut; bulan tanpa data memberi `counts` nol (Review Focus 5).
  - attendance (mandiri): akun karyawan terhubung `clock-in` mencatat `sumber='mandiri'` pada tanggal zona toko (Review Focus 1: `now` 2026-12-24T18:30Z menghasilkan 2026-12-25), `clock-out` mengisi `jam_pulang`; `clock-in` kedua 409 `sudah_tercatat`; dua `clock-in` berbarengan menghasilkan tepat satu baris (Review Focus 2); `clock-out` tanpa masuk 409 `belum_masuk`; akun yang dicatat pemilik sebagai `izin` hari ini tidak bisa `clock-in` (409 `sudah_tercatat`); akun karyawan yang bukan pekerja 404 `bukan_pekerja`; akun karyawan yang sudah dicabut dari lapak ditolak guard (Review Focus 6); `GET /attendance/me` hanya berisi data miliknya, bukan pekerja lain; paket Pemula `clock-in` 403 `fitur_paket`.
- [ ] **Step 2: Jalankan** `pnpm --filter @bakulanku/api exec vitest run test/workers.test.ts test/attendance.test.ts` — Expected: gagal (rute 404).
- [ ] **Step 3: Implementasi** `workerHandlers(deps: StoreDeps): Record<string, Handler>` dan `attendanceHandlers(deps: StoreDeps): Record<string, Handler>`. Aturan: batas dihitung `count(*) WHERE active` pada `pekerja` toko itu dengan baris toko dikunci `FOR UPDATE` (pola `stalls.ts`) agar dua tambah berbarengan tidak melewati batas; tulis yang ditolak aturan bisnis lewat argumen `onRefusal` `inStore`; `PUT attendance` memakai `INSERT ... ON CONFLICT (pekerja_id, tanggal) DO UPDATE` dan mengaudit nilai lama/baru; `clock-in` memakai `INSERT ... ON CONFLICT DO NOTHING` dan 409 bila tidak ada baris baru; `today` dari argumen `inStore`; jam masuk dan pulang dari `deps.now()`. Tidak menulis nomor HP ke audit atau log.
- [ ] **Step 4: Jalankan** dua berkas tes tadi, lalu seluruh `pnpm --filter @bakulanku/api exec vitest run` — Expected: lulus.
- [ ] **Step 5: Commit** `feat(api): pekerja dan absensi dengan absen mandiri`

### Task 5: Layar web untuk pemilik dan pekerja

**Files:**
- Create: `apps/web/src/lib/team.ts`, `apps/web/src/components/merchant/team/team-screen.tsx`, `worker-form.tsx`, `attendance-board.tsx`, `month-summary.tsx`, `my-attendance.tsx`, `apps/web/src/app/(pedagang)/pedagang/tim/page.tsx`, `apps/web/src/app/(pedagang)/pedagang/absen/page.tsx`
- Modify: `apps/web/src/components/merchant/settings/more-screen.tsx` (pintasan "Tim dan absensi" untuk pemilik dan "Absen" untuk karyawan; pemilik Pemula melihat `UpgradeHint feature="workforce"`), pemeriksa akses di `apps/web/src/lib/merchant/access.ts` bila pintasan memakainya
- Test: `apps/web/test/team.test.ts`, `apps/web/e2e/tim.spec.ts`

**Interfaces:**
- Consumes: endpoint web Task 3; `canUse('workforce', storePlan(store))`; komponen `PreviewDrawer`, `TextField`, `Button`, `NoticeBadge`, `ErrorBlock`, `UpgradeHint`.
- Produces (`lib/team.ts`, murni dan diuji): `STATUS_LABEL: Record<AttendanceStatus, string>` ("Hadir", "Izin", "Sakit", "Alpa", "Libur"); `WEEKDAY_LABEL` (Sen sampai Min, ISO 1..7); `formatWorkDays(days: number[]): string` ("Sen sampai Sab", "Sen, Rab, Jum"); `shiftMonth(month: string, delta: number): string`; `monthLabel(month: string): string` ("Desember 2026"); `formatClock(iso: string|null, timeZone: string): string` ("07.30" atau "—").

- [ ] **Step 1: Tulis tes yang gagal.** vitest `team.test.ts` untuk lima helper di atas (termasuk hari tak berurutan, pergantian tahun pada `shiftMonth`). Playwright `tim.spec.ts` (pola `lapak.spec.ts`: `mockApi`, `routes`): (a) pemilik Pedagang menambah pekerja lewat laci (validasi nama kurang dari 2 huruf, pilih hari kerja, simpan mengirim body yang benar), (b) papan hari ini: ketuk "Hadir" mengirim `PUT` dengan status `hadir`, "Izin" mengirim `izin`, kesalahan server tampil dan tombol bisa dicoba lagi, (c) rekap bulan menampilkan jumlah hadir, izin, sakit, alpa dan berpindah bulan memuat ulang, (d) pemilik Pemula melihat petunjuk naik paket dan tidak ada tombol tulis, (e) karyawan terhubung membuka Absen: tombol "Masuk" lalu "Pulang" mengirim POST, setelah Masuk tombol Masuk hilang, (f) karyawan yang bukan pekerja melihat pesan "Anda belum terdaftar sebagai pekerja. Minta pemilik menghubungkan akun Anda.", (g) pada 360px: tanpa gulir samping, semua tombol tinggi minimal 48px, tanpa pelanggaran aksesibilitas (pola `axe` di e2e yang ada).
- [ ] **Step 2: Jalankan** `pnpm --filter @bakulanku/web exec vitest run test/team.test.ts` — Expected: gagal.
- [ ] **Step 3: Implementasi** helper, lalu layar. Papan hari ini: satu baris per pekerja aktif (nama, tugas, status sekarang) dengan lima tombol status dan ketuk jam untuk mengisi jam masuk/pulang; pilihan akun karyawan lapak untuk menghubungkan pekerja diambil dari `listStaff`. Teks UI tidak mengklaim tugas "kasir" membatasi apa pun. Tampilkan jam di zona waktu toko.
- [ ] **Step 4: Bangun web dan jalankan** `NEXT_PUBLIC_MAPTILER_KEY=kunci-uji-lokal pnpm --filter @bakulanku/web build` lalu `pnpm --filter @bakulanku/web exec playwright test e2e/tim.spec.ts` — Expected: lulus. (Bangun ulang dulu; e2e memakai build yang ada.)
- [ ] **Step 5: Commit** `feat(web): layar Tim dan Absen`

### Task 6: Dokumen, gerbang lokal, dan penutup

**Files:**
- Modify: `docs/handoff.md`, `docs/plan.md`, `CLAUDE.md` lalu `pnpm sync:agents` (aturan 16: tambahkan "absensi pekerja (Pedagang ke atas)" ke yang sudah jadi; gaji tetap "Dalam Pengembangan"), `apps/web/src/content/plans.tsx` bila perlu menyebut fitur
- Create: `docs/audit/ci/local-runs/<commit>.md` (dari gerbang)

- [ ] **Step 1:** Perbarui handoff (bagian "Tim dan absensi, Tahap 1 (24 Des 2026, disetujui PO)": ringkasan, kode galat, keputusan perancang tentang `tim.kelola` non-sensitif, Tahap 1b/2/3 belum, dan bahwa tugas "kasir" baru label), `docs/plan.md`, dan aturan 16.
- [ ] **Step 2:** `pnpm check` lulus (nyalakan Postgres uji bila perlu), lalu commit dokumen.
- [ ] **Step 3: Jalankan gerbang** `NEXT_PUBLIC_MAPTILER_KEY=kunci-uji-lokal scripts/check-local.sh --record` — Expected: empat langkah lulus. Bila `pnpm-check` gagal, e2e memakai build lama: perbaiki lalu jalankan ulang seluruhnya. Hapus catatan gerbang yang gagal sebelum commit. Commit catatan yang lulus terpisah.
- [ ] **Step 4:** Berhenti di sini dan laporkan ke PO; gabung ke `main`, push, dan hapus branch hanya setelah persetujuan.

---

## Di luar rencana ini (Tahap berikutnya)

- **Tahap 1b (branch sendiri, perlu tinjauan keamanan):** tugas "kasir" benar-benar membuka atau mencabut izin `kasir.transaksi` (perubahan `hasPermission` dan `anggota_toko.izin`). Karyawan yang ada tetap boleh Kasir.
- **Tahap 2:** aturan gaji, potongan, bonus, kasbon, slip, pembayaran menjadi pengeluaran dan kas. **Tahap 3:** kategori pengeluaran operasional, rekap tim.
