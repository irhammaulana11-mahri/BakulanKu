# Penggajian pekerja (Tahap 2) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (atau subagent-driven-development) untuk mengerjakan rencana ini tugas demi tugas. Langkah memakai kotak centang.

**Goal:** Pemilik mengatur gaji pekerja (harian, mingguan, bulanan, bagi hasil), melihat slip dengan rincian angka, mencatat kasbon, dan membayar slip menjadi satu pengeluaran `gaji` plus satu kas keluar dalam satu transaksi.

**Architecture:** Hitungan gaji adalah fungsi murni di `packages/shared` (tes tabel angka). Slip draf dihitung server dari absensi dan aturan terbaru dan tidak disimpan; membayar membekukan angka ke `slip_gaji` dan `slip_gaji_baris` bersama pengeluaran dan kas. Mengikuti pola Tahap 1 (kontrak lalu API lalu web, `inStore`, `Refused`, RLS, audit).

**Tech Stack:** TypeScript strict, Drizzle + SQL tulis tangan, Fastify + zod, Next.js, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-24-penggajian-tahap-2-design.md` (disetujui PO 24 Des 2026, termasuk migrasi 0063 dan dasar bagi hasil = omzet kotor). Spec induk: `2026-12-24-absensi-gaji-design.md`.

## Global Constraints

- Uang `BIGINT` rupiah, tidak pernah float; persen disimpan basis poin (1% = 100). Hitung lewat `packages/shared`.
- Teks UI dan galat API Bahasa Indonesia dengan "Anda"; nama kode Inggris; tabel dan kolom DB Indonesia, properti Drizzle Inggris.
- Tabel baru dengan `toko_id`: RLS, policy, FK gabungan `(id, toko_id)`, tes isolasi, tanpa DELETE untuk aplikasi.
- Semua query lewat `withContext`/`inStore`. Fitur lewat `canUse('workforce')` (API menegakkan). Izin `tim.kelola` (pemilik) dan `absensi.mandiri` (pekerja berakun, hanya slip miliknya yang dibayar).
- Aksi sensitif (batal slip) hanya pemilik dengan izin `kas.koreksi`, `audit_log` termasuk yang ditolak.
- Pengeluaran, kas, slip, kasbon berubah dalam satu transaksi. Tidak ada nomor HP di log.
- Gaji tetap "Dalam Pengembangan" di landing, bantuan, syarat sampai tugas 6 selesai dan gerbang lulus (aturan 16).
- Migrasi ditulis tangan (`drizzle-kit generate` tidak dipakai; snapshot lama); tambahkan entri `_journal.json` dengan `when` = sebelumnya + 1000.
- Komit tanpa atribusi AI. Jangan `git add -A` pada folder web atau docs: tambahkan berkas satu per satu (ada suntingan agen lain di working tree).

## Review Focus

- Slip dibayar dua kali (klik ganda, dua tab, kunci idempotensi sama): hanya satu pengeluaran dan satu kas; yang kedua 409 `sudah_dibayar` (tugas 4).
- Dua slip beririsan untuk pekerja yang sama: 409 `periode_beririsan` (tugas 4).
- Kasbon dipotong melebihi sisa atau membuat total negatif: ditolak/dibatasi, sisa tidak pernah negatif (tugas 1 dan 4).
- Membatalkan slip mengembalikan sisa kasbon persis dan tidak bisa dua kali; pengeluaran gaji tidak bisa dibatalkan lewat `/expenses/:id/void` (tugas 4).
- Pekerja berakun melihat slip pekerja lain, atau slip belum dibayar: tidak boleh (RLS dan API, tugas 2 dan 4).
- Paket turun ke Pemula: slip lama tetap terbaca, membayar atau menambah ditolak (tugas 4).
- Periode yang belum selesai, rentang terbalik, tanggal tanpa aturan gaji berlaku: galat jelas (tugas 4).

---

### Task 1: Hitungan gaji (fungsi murni)

**Files:**
- Create: `packages/shared/src/payroll.ts`, `packages/shared/test/payroll.test.ts`
- Modify: `packages/shared/src/index.ts` (ekspor), `packages/shared/src/constants.ts` (`PAY_KINDS = ['harian','mingguan','bulanan','bagi_hasil'] as const`, `PAYSLIP_STATUSES = ['dibayar','dibatalkan'] as const`, `PAYSLIP_LINE_KINDS = ['bonus','lembur','potongan'] as const`, tambah `'gaji'` ke `EXPENSE_CATEGORIES`)

**Interfaces:**
- Produces:
  ```ts
  export interface PayRule { kind: PayKind; amount: Rupiah | null; percentBp: number | null; paidLeave: boolean; paidSick: boolean }
  export interface PayDay { date: string; status: AttendanceStatus | null }  // semua hari kerja terjadwal dalam periode; null = belum dicatat
  export interface PayLine { kind: 'bonus' | 'lembur' | 'potongan'; label: string; amount: Rupiah }
  export interface PayslipInput { rule: PayRule; days: PayDay[]; revenue: Rupiah; lines: PayLine[]; advanceDeduction: Rupiah; advanceBalance: Rupiah }
  export interface Payslip { base: Rupiah; absenceDeduction: Rupiah; additions: Rupiah; manualDeductions: Rupiah; advanceDeduction: Rupiah; total: Rupiah; counts: Record<AttendanceStatus | 'unrecorded' | 'scheduled', number>; unpaidDays: number; warnings: string[] }
  export function computePayslip(input: PayslipInput): Payslip
  export function scheduledDates(workDays: number[], from: string, to: string): string[]  // hari ISO 1-7, tanpa menghapus libur
  export function weekRange(date: string): { from: string; to: string }  // Senin sampai Minggu
  export function monthRange(month: string): { from: string; to: string }
  ```
- Consumes: `AttendanceStatus`, `Rupiah` yang sudah ada.

- [ ] **Step 1: Tulis tes dulu** (`payroll.test.ts`, tes tabel angka, nilai persis dari spec):
  - harian: tarif 80_000, 5 hadir + 1 sakit (sakit dibayar) + 1 izin (tidak) + 1 alpa → base = 80_000 × 6 = 480_000, tanpa potongan terpisah.
  - bulanan 3_000_000, 26 hari terjadwal, 2 alpa + 1 izin (tidak dibayar): potongan per hari = floor(3_000_000/26) = 115_384, absenceDeduction = 3 × 115_384 = 346_152, total = 2_653_848.
  - `libur` mengurangi hari terjadwal (bukan potongan): 25 hari → per hari 120_000.
  - hari `null` terjadwal: tidak dipotong, `counts.unrecorded` terisi, `warnings` berisi "2 hari belum dicatat".
  - bagi hasil 5% (`percentBp` 500) dari revenue 7_654_321 = floor → 382_716; tanpa potongan absen; potongan manual tetap berlaku.
  - bonus 50_000 + lembur 30_000 − potongan manual 20_000 menambah/mengurangi total.
  - kasbon: advanceDeduction 200_000 dengan saldo 150_000 → dibatasi 150_000; total tidak pernah < 0 (kasbon dibatasi ke sisa total sebelum kasbon); advanceBalance tidak berubah.
  - harian tanpa hari dibayar → total 0.
  - `scheduledDates([1,2,3,4,5,6], '2026-12-01', '2026-12-31')` panjang 26 (Desember 2026 mulai Selasa); `weekRange('2026-12-24')` = Senin 2026-12-21 sampai 2026-12-27; `monthRange('2026-02')` akhir 2026-02-28.
- [ ] **Step 2:** Jalankan `pnpm --filter @bakulanku/shared test -- payroll` — Expected: GAGAL (modul belum ada).
- [ ] **Step 3:** Implementasi `computePayslip` memakai bilangan bulat saja (floor dengan `Math.floor` pada bilangan bulat aman < 2^53), tanpa float untuk uang. Hitung hari tidak dibayar: `alpa`, ditambah `izin` bila `!paidLeave`, `sakit` bila `!paidSick`; `libur` tidak dihitung terjadwal. Bagi hasil: `Math.floor(revenue * percentBp / 10_000)` memakai BigInt bila hasil kali melewati batas aman. Total = max(0, base − absence + additions − manual − advance), dengan advance dibatasi `min(advanceDeduction, advanceBalance, totalSebelumKasbon)`.
- [ ] **Step 4:** Tes hijau; suite shared hijau (`pnpm --filter @bakulanku/shared test`). Tes `constants` yang membandingkan EXPENSE_CATEGORIES dengan enum DB akan merah sampai Tugas 2: catat, jangan disembunyikan.
- [ ] **Step 5: Commit** `feat(shared): hitungan gaji dan kategori gaji` (tambahkan berkas satu per satu).

### Task 2: Skema dan RLS (migrasi 0063)

**Files:**
- Create: `packages/db/migrations/0063_penggajian.sql`, `packages/db/test/penggajian.test.ts`
- Modify: `packages/db/migrations/meta/_journal.json`, `packages/db/src/schema.ts`, `docs/erd.md`

**Interfaces:**
- Consumes: `workers`, `expenses`, enum `kategori_pengeluaran` (tambah nilai `gaji`), pola RLS dari 0062.
- Produces (Drizzle): `payRules` (`aturan_gaji`), `advances` (`kasbon`), `payslips` (`slip_gaji`), `payslipLines` (`slip_gaji_baris`).

- [ ] **Step 1: Tulis tes dulu** `penggajian.test.ts` (pola `tim.test.ts`): pemilik toko A menulis dan membaca keempat tabel; pemilik toko B tidak melihat satu pun baris A dan tidak bisa menyisipkan baris yang menunjuk pekerja A (FK gabungan); karyawan biasa tidak membaca `aturan_gaji`, `kasbon`; pekerja berakun hanya membaca `slip_gaji` miliknya berstatus `dibayar` (dan barisnya), bukan milik rekan atau yang `dibatalkan`... (batal boleh terbaca? keputusan: hanya `dibayar`); tidak ada DELETE di keempat tabel (`permission denied`); UPDATE `slip_gaji` hanya mengizinkan status `dibayar`→`dibatalkan` (trigger `slip_gaji_jaga` menolak ubah angka, pekerja, periode: galat 'payslip cannot be changed'); UPDATE `kasbon.sisa` oleh pemilik boleh, tidak boleh negatif atau > jumlah (check); unik: satu slip `dibayar` per pekerja per `periode_awal` (indeks parsial); `aturan_gaji` unik per `(pekerja_id, berlaku_dari)`; check `persen_bp` 1..10000 hanya bagi hasil, `nominal > 0` selain bagi hasil; enum `kategori_pengeluaran` punya `gaji`.
- [ ] **Step 2:** Jalankan `pnpm --filter @bakulanku/db test -- penggajian` — Expected: GAGAL (tabel belum ada).
- [ ] **Step 3:** Tulis migrasi tangan. Kolom sesuai spec: `aturan_gaji(id, toko_id, pekerja_id, berlaku_dari date, jenis, nominal bigint null, persen_bp int null, izin_dibayar bool default false, sakit_dibayar bool default true, dibuat_oleh, dibuat_pada)`; `kasbon(id, toko_id, pekerja_id, jumlah bigint>0, sisa bigint, tanggal date, catatan, pengeluaran_id, dibuat_oleh, dibuat_pada)`; `slip_gaji(id, toko_id, pekerja_id, periode_awal, periode_akhir, jenis, gaji_pokok, potongan_absen, tambahan, potongan_manual, potongan_kasbon, total, hari_hadir, hari_izin, hari_sakit, hari_alpa, hari_terjadwal, status, pengeluaran_id null, idempotency_key, dibayar_oleh, dibayar_pada, dibatalkan_oleh, dibatalkan_pada)`; `slip_gaji_baris(id, toko_id, slip_id, jenis, keterangan, jumlah bigint>0)`. FK gabungan `(pekerja_id, toko_id)`, `(slip_id, toko_id)`, `(pengeluaran_id, toko_id)`. `GRANT SELECT, INSERT, UPDATE` (tanpa DELETE). RLS: pemilik penuh; pekerja berakun SELECT `slip_gaji`/`slip_gaji_baris` miliknya berstatus `dibayar` lewat subquery `pekerja.user_id = app_user_id()` (pola 0062). `ALTER TYPE ... ADD VALUE IF NOT EXISTS 'gaji'` di pernyataan terpisah di awal. Perbarui `schema.ts` dan `docs/erd.md`.
- [ ] **Step 4:** Tes hijau; seluruh suite db hijau (`pnpm --filter @bakulanku/db test`; `migration-journal.test.ts` memeriksa `when` naik).
- [ ] **Step 5: Commit** `feat(db): tabel penggajian dengan RLS`.

### Task 3: Kontrak

**Files:**
- Modify: `packages/shared/src/api.ts`, `apps/api/src/routes/contract.ts`, `apps/web/src/lib/api/endpoints.ts`, `docs/openapi.json`, `docs/api.md` (`pnpm openapi`)
- Test: `apps/api/test/payroll-contract.test.ts`

**Interfaces:**
- Produces schema zod: `payRule {kind, amount|null, percentBp|null, paidLeave, paidSick, effectiveFrom}`, `payRuleBody` (jenis + nominal wajib sesuai jenis, `effectiveFrom` tidak lampau lebih dari periode terbuka tidak diwajibkan), `payslipQuery {workerId, from, to}`, `payslipPreviewBody {workerId, from, to, lines: PayLine[] max 20, advanceDeduction: price default 0}`, `payslip {id|null, workerId, name, from, to, kind, base, absenceDeduction, additions, manualDeductions, advanceDeduction, total, counts, warnings, lines, status|null, paidAt|null}`, `payslipPayBody` (= preview body), `payslipList {items}`, `advanceBody {amount, note?, date?}`, `advance {id, amount, balance, date, note}`, `advanceList {items}`.
- Rute (tag 'Tim'; baca tanpa `feature`, tulis `feature: 'workforce'`): `GET/PUT ${M}/workers/:workerId/pay-rule` (`tim.kelola`), `POST ${M}/payslips/preview` (`tim.kelola`), `POST ${M}/payslips` (`tim.kelola`, header Idempotency-Key), `GET ${M}/payslips?workerId&from&to` (`tim.kelola`), `POST ${M}/payslips/:payslipId/cancel` (`kas.koreksi`, body `reasonBody`), `GET/POST ${M}/workers/:workerId/advances` (`tim.kelola`), `GET ${M}/payslips/me` (`absensi.mandiri`).
- Endpoint web: `getPayRule, setPayRule, previewPayslip, payPayslip, listPayslips, cancelPayslip, listAdvances, addAdvance, getMyPayslips`.

- [ ] **Step 1: Tes kontrak dulu** (pola `team-contract.test.ts`): setiap rute ada dengan izin dan fitur yang benar, `payRuleBody` menolak bagi hasil tanpa persen, harian tanpa nominal, persen > 10000, `advanceBody` jumlah 0; `payslipPreviewBody` menolak lebih dari 20 baris dan baris jumlah 0.
- [ ] **Step 2:** Jalankan tes — Expected: GAGAL.
- [ ] **Step 3:** Implementasi schema, rute, endpoint web; `pnpm openapi`.
- [ ] **Step 4:** Tes hijau; `pnpm --filter @bakulanku/api typecheck`. Hanya satu PR kontrak terbuka: tidak ada PR kontrak lain pada branch ini.
- [ ] **Step 5: Commit** `feat(api): kontrak penggajian`.

### Task 4: API penggajian

**Files:**
- Create: `apps/api/src/routes/payroll.ts`, `apps/api/test/payroll.test.ts`
- Modify: `apps/api/src/app.ts` (daftarkan `payrollHandlers`), `apps/api/src/routes/expenses.ts` (tolak batal pengeluaran gaji: 409 `pengeluaran_gaji` "Pengeluaran ini berasal dari slip gaji. Batalkan slipnya, uang keluarnya ikut dikembalikan.", dengan audit penolakan seperti `pengeluaran_kulakan`)

**Interfaces:**
- Consumes: `computePayslip`, `scheduledDates`, `weekRange`, `monthRange` (Tugas 1); `periodReport` dari `cash-book.ts` untuk omzet: omzet kotor periode = jumlah `inByChannel[].amount` (uang masuk bukan dari pengeluaran, setelah pembatalan; sama dengan angka laporan kas).
- Produces: `payrollHandlers(deps: StoreDeps): Record<string, Handler>`.

- [ ] **Step 1: Tulis tes dulu** (pola `workers.test.ts`: `createHarness`, `h.store`, `h.member`, jam `h.clock.now`): 
  1. aturan: PUT membuat riwayat (dua aturan berlaku dari tanggal berbeda), GET mengembalikan yang berlaku hari ini; karyawan 403; Pemula 403 `fitur_paket`; pekerja tak ada 404.
  2. preview bulanan Desember dengan absensi diisi (angka dari tes Tugas 1) = angka yang dihitung; hari belum dicatat muncul di `warnings`; tidak menulis apa pun (hitung baris tabel sebelum/sesudah).
  3. bayar: satu `pengeluaran` kategori `gaji` bernilai total, satu `kas` keluar sumber `pengeluaran`, slip beku (ubah absensi setelahnya tidak mengubah slip), baris rincian, `audit_log` `slip.bayar`; omzet bagi hasil memakai penjualan kas pada periode.
  4. bayar dua kali dengan kunci sama: satu slip saja (balasan sama atau 409 `sudah_dibayar`); kunci beda untuk periode sama: 409 `periode_beririsan`; hanya satu pengeluaran.
  5. total 0 (semua terpotong kasbon): slip `dibayar`, tanpa pengeluaran dan kas.
  6. kasbon: POST membuat `pengeluaran` gaji + kas keluar dan saldo = jumlah; cicilan lebih dari saldo → 409 `kasbon_melebihi_sisa` pada bayar; setelah bayar saldo berkurang tepat cicilan.
  7. batal slip (`kas.koreksi`, pemilik): kas pembalik, pengeluaran `voidedAt`, saldo kasbon kembali, status `dibatalkan`, audit `slip.batal`; batal dua kali 409 `sudah_dibatalkan`; karyawan 403 dan penolakan diaudit; `POST /expenses/:id/void` pada pengeluaran slip → 409 `pengeluaran_gaji`.
  8. periode belum selesai (mingguan/bulanan yang akhirnya > hari ini) → 400 `periode_belum_selesai`; harian boleh sampai hari ini; rentang terbalik 400; tanpa aturan berlaku → 409 `aturan_belum_ada`.
  9. `/payslips/me`: pekerja berakun hanya slip dibayar miliknya; pekerja lain tidak; non-pekerja 404 `bukan_pekerja`.
  10. paket turun ke Pemula: GET slip lama masih 200, bayar 403.
  11. isolasi: pemilik toko lain 404 pada slip toko ini.
- [ ] **Step 2:** Jalankan `pnpm --filter @bakulanku/api test -- payroll` — Expected: GAGAL (rute belum ada, 501/404).
- [ ] **Step 3:** Implementasi. Bayar: `inStore`, kunci advisory per `slip:{storeId}:{key}`, kunci baris pekerja `FOR UPDATE`, cek irisan periode terhadap slip `dibayar`, hitung ulang dari absensi + aturan (`berlaku_dari` terbesar ≤ `from`), omzet bila bagi hasil, kunci baris kasbon `FOR UPDATE` dan kurangi `sisa` (alokasi cicilan dari kasbon tertua), sisipkan slip, baris rincian (gaji pokok, potongan absen, bonus/lembur/potongan, cicilan kasbon), pengeluaran + kas bila total > 0, audit. Batal: pola `voidExpense` (kembalikan pengeluaran dan buat kas pembalik, kembalikan `sisa` kasbon dari baris cicilan slip, audit termasuk penolakan, `Refused` dikembalikan agar audit tersimpan). Tolak pada pengeluaran gaji di `expenses.ts`.
- [ ] **Step 4:** Tes hijau; seluruh suite api hijau; `tsc --noEmit` dan eslint api bersih.
- [ ] **Step 5: Commit** `feat(api): penggajian, slip, dan kasbon`.

### Task 5: Layar web

**Files:**
- Create: `apps/web/src/components/merchant/team/{pay-tab,pay-rule-form,payslip-card,advances-sheet}.tsx`, `apps/web/src/lib/payroll.ts` (format uang, periode, label jenis), `apps/web/test/payroll.test.ts`, `apps/web/e2e/gaji.spec.ts`
- Modify: `team-screen.tsx` (tab ke-4 "Gaji"), `my-attendance.tsx` ("Slip saya" memakai `getMyPayslips`), `apps/web/e2e/support/merchant.ts` bila perlu

**Interfaces:** Consumes endpoint Tugas 3. Pola layar sama dengan `attendance-board.tsx` dan `worker-form.tsx` (laci `PreviewDrawer`, `useLoad`, `FormError`, tombol ≥ 48px, `role=alert`).

- [ ] **Step 1: Tes dulu.** Vitest `lib/payroll.ts`: label jenis, `formatPeriod`, bentuk baris slip. E2E `gaji.spec.ts` (fixture memakai `apiSchema.X.parse` agar bentuk benar; balasan yang punya kunci `status` dibungkus `{ body }`; jalur permintaan berawalan `/api/v1/...`; `?tab=fitur` untuk Lainnya): pemilik membuka tab Gaji, menyetel aturan bulanan (laci "Atur gaji", kolom nominal, switch izin/sakit dibayar), memilih periode, melihat slip baris demi baris dan peringatan "2 hari belum dicatat", menekan "Bayar gaji" → konfirmasi → POST dengan Idempotency-Key, slip tampil "Sudah dibayar"; galat 409 `sudah_dibayar` tampil `role=alert`; kasbon: "Beri kasbon" mengirim jumlah; Pemula melihat `UpgradeHint` tanpa tombol tulis; pekerja berakun melihat "Slip saya" hanya miliknya; semua layar 360px tanpa gulir horizontal, a11y, target sentuh ≥ 48px (`smallTargets`).
- [ ] **Step 2:** Bangun web (`NEXT_PUBLIC_MAPTILER_KEY=kunci-uji-lokal pnpm --filter @bakulanku/web build`) lalu `pnpm --filter @bakulanku/web exec playwright test e2e/gaji.spec.ts` — Expected: GAGAL sebelum komponen ada.
- [ ] **Step 3:** Implementasi komponen. Teks: "Gaji", "Atur gaji", "Bayar gaji", "Sudah dibayar", "Beri kasbon", "Gaji pokok", "Potongan tidak masuk", "Bonus", "Lembur", "Potongan lain", "Cicilan kasbon", "Total dibayar"; tanpa hex di komponen; tanpa klaim fitur lain. Jangan mengklaim gaji sebagai fitur aktif di landing/bantuan (itu tugas 6).
- [ ] **Step 4:** E2E gaji hijau; `pnpm --filter @bakulanku/web test`; `tsc --noEmit`; eslint (`pnpm lint` dari akar). Jalankan juga `e2e/tim.spec.ts` agar tab lama tidak rusak.
- [ ] **Step 5: Commit** `feat(web): tab Gaji dan slip saya` (tambahkan berkas satu per satu).

### Task 6: Dokumen, tampilan paket, gerbang

**Files:**
- Modify: `docs/handoff.md` (bagian "Penggajian, Tahap 2 (24 Des 2026, disetujui PO)": ringkasan, kode galat, aturan hitung singkat, keputusan perancang: hari belum dicatat tidak dipotong, kasbon = pengeluaran saat diberikan), `docs/plan.md` (TIM-2 selesai di branch), `CLAUDE.md` aturan 16 (tambahkan "penggajian pekerja: aturan gaji, slip, kasbon (Pedagang ke atas)" ke yang sudah jadi) lalu `pnpm sync:agents`; `apps/web/src/content/plans.tsx`, `help.tsx` bila menyebut gaji "Dalam Pengembangan" (pindahkan sesuai aturan 16 hanya setelah tugas 5 lulus)
- Create: `docs/audit/ci/local-runs/<commit>.md` (dari gerbang)

- [ ] **Step 1:** Perbarui dokumen di atas.
- [ ] **Step 2:** `pnpm check` lulus (Postgres uji nyala).
- [ ] **Step 3:** Bangun web, lalu `NEXT_PUBLIC_MAPTILER_KEY=kunci-uji-lokal scripts/check-local.sh --record` — Expected: empat langkah lulus. Bila `pnpm-check` gagal, e2e memakai build lama: perbaiki lalu ulang seluruhnya. Hapus catatan gerbang yang gagal; commit yang lulus terpisah.
- [ ] **Step 4:** Berhenti dan lapor ke PO. Gabung ke `main`, push, dan hapus branch hanya setelah persetujuan.

---

## Di luar rencana ini

TIM-1b (tugas "kasir" mengatur izin Kasir), TIM-3 (kategori pengeluaran operasional lain dan rekap tim), pajak dan BPJS, transfer gaji dari aplikasi.
