# UMKM Laundry Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Menambahkan dukungan UMKM laundry secara ringan di atas alur BakulanKu yang sudah ada: jenis usaha `jasa_laundry`, durasi layanan otomatis (Reguler/Express) yang mengisi `waktu_ambil`, kolom opsional `jumlah_potong` pada pesanan, penyesuaian istilah *Layanan*, dan cetak label/tag keranjang cucian (Bluetooth thermal 58mm/80mm & browser).

**Architecture:** Memperluas enum `jenis_dagangan` dengan `'jasa_laundry'` serta menambah 2 kolom opsional (`produk.estimasi_jam`, `pesanan.jumlah_potong`) pada tabel ber-RLS eksisting tanpa tabel baru atau perubahan status pesanan. Helper kalkulasi durasi berada di `packages/shared`, penegakan dan pengisian otomatis `pickupAt` di `apps/api`, dan UI serta formatter tag keranjang di `apps/web`.

**Tech Stack:** PostgreSQL 16 (migrasi SQL tulis tangan), Drizzle ORM, Fastify 5 + zod, Next.js App Router + Tailwind 4, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-25-umkm-laundry-design.md`

---

## Global Constraints

- **Persetujuan PO:** Task 2 (migrasi DB `0071_umkm_laundry.sql`) dan perubahan skema baru boleh dijalankan setelah PO menyetujui rencana ini.
- **Kontrak OpenAPI:** Hanya satu PR kontrak (`packages/shared/src/api.ts`, `apps/api/src/routes/contract.ts`, `docs/openapi.json`) terbuka pada satu waktu (Task 3), sebelum implementasi frontend paralel (Task 4 & 5).
- **Konvensi & Bahasa:** Variabel, fungsi, tipe, file kode, dan komentar memakai **bahasa Inggris**. Semua teks UI, pesan error API, dan pesan WA memakai **Bahasa Indonesia sehari-hari dengan sapaan "Anda"**.
- **Aturan 16:** Sebelum Task 6 lulus, dukungan laundry tidak boleh tampil sebagai klaim aktif di landing page, bantuan, atau syarat layanan.
- **Aturan Commit & Worktree:** Satu branch (`feat/umkm-laundry`), `git add` per berkas (jangan `-A`), pesan commit **tanpa atribusi AI**.
- **Cross-AI Agent Review Gate:** Sebelum digabung ke `main`, seluruh perubahan backend wajib direview independen oleh Antigravity (`BK-BE reviewer`, read-only) dan seluruh perubahan frontend wajib direview independen oleh Claude Code (`BK-FE reviewer`, read-only), selain lulus gerbang lokal `scripts/check-local.sh --record`.

## Review Focus

1. Lapak non-laundry (kelontong, sayur, F&B) tidak terganggu dan tidak melihat field wajib baru.
2. Pesanan yang dibuat tanpa `estimasi_jam` maupun `jumlah_potong` tetap berhasil normal seperti sebelumnya.
3. Jika pesanan memuat beberapa layanan dengan durasi berbeda (mis. 6 jam dan 72 jam), estimasi selesai otomatis mengambil durasi terlama (`72 jam`).
4. Jika pembeli atau kasir mengisi `pickupAt` secara eksplisit, nilai manual tidak tertimpa oleh estimasi otomatis.
5. Bahan baku (`bahan_baku = true`) tidak boleh memiliki `estimasi_jam`, ditegakkan di API dan database.
6. Tag keranjang cucian terbaca jelas di printer thermal 58mm/80mm maupun cetak browser, dan tombolnya responsif di mobile, tablet, serta desktop.

---

### Task 1: Shared Constants & Helper Durasi Layanan (`packages/shared`)

**Files:**
- Modify: `packages/shared/src/constants.ts` (tambah `'jasa_laundry'` ke `GOODS_CATEGORIES`)
- Create: `packages/shared/src/laundry.ts`
- Modify: `packages/shared/src/index.ts` (ekspor helper laundry)
- Test: `packages/shared/test/laundry.test.ts`

**Interfaces:**
- `LAUNDRY_DURATION_PRESETS`: daftar preset durasi (`6`, `24`, `48`, `72` jam) beserta label Indonesianya.
- `estimateReadyAt(baseTime: Date, durationHours: readonly (number | null | undefined)[]): Date | null`
- `formatDurationHours(hours: number | null | undefined): string | null` (mis. `6` -> `'6 jam'`, `24` -> `'1 hari'`, `72` -> `'3 hari'`, `30` -> `'30 jam'`).

- [ ] Tambah `'jasa_laundry'` ke `GOODS_CATEGORIES` di `packages/shared/src/constants.ts`.
- [ ] Tulis unit test di `packages/shared/test/laundry.test.ts` lebih dulu (kasus kosong/null, satu layanan, multi-layanan ambil maksimum, batas 1–720 jam, format durasi).
- [ ] Implementasi `packages/shared/src/laundry.ts` dan ekspor di `packages/shared/src/index.ts`.
- [ ] Jalankan `pnpm --filter @bakulanku/shared test && pnpm --filter @bakulanku/shared typecheck`.

---

### Task 2: Migrasi Database & Skema Drizzle (`packages/db`)

> **Gerbang PO:** Minta persetujuan PO sebelum menjalankan migrasi ke database.

**Files:**
- Create: `packages/db/migrations/0071_umkm_laundry.sql`
- Modify: `packages/db/src/schema.ts`
- Test: `packages/db/test/schema-laundry.test.ts` (atau tambahkan ke suite tes skema yang ada)

**SQL Migration (`0071_umkm_laundry.sql`):**
- `ALTER TYPE jenis_dagangan ADD VALUE IF NOT EXISTS 'jasa_laundry';`
- `ALTER TABLE produk ADD COLUMN IF NOT EXISTS estimasi_jam integer;`
- `ALTER TABLE produk ADD CONSTRAINT produk_estimasi_jam_range CHECK (estimasi_jam IS NULL OR estimasi_jam BETWEEN 1 AND 720);`
- `ALTER TABLE produk ADD CONSTRAINT bahan_baku_tanpa_estimasi CHECK (NOT bahan_baku OR estimasi_jam IS NULL);`
- `ALTER TABLE pesanan ADD COLUMN IF NOT EXISTS jumlah_potong integer;`
- `ALTER TABLE pesanan ADD CONSTRAINT pesanan_jumlah_potong_range CHECK (jumlah_potong IS NULL OR jumlah_potong BETWEEN 1 AND 9999);`

- [ ] Tulis migrasi SQL `0071_umkm_laundry.sql` dan perbarui `packages/db/src/schema.ts` (`serviceDurationHours`, `itemPieceCount`).
- [ ] Jalankan `pnpm db:migrate` di lingkungan dev/test.
- [ ] Tulis & jalankan tes constraint DB (menolak `estimasi_jam <= 0` atau `> 720`, menolak `bahan_baku = true` dengan `estimasi_jam`, menolak `jumlah_potong <= 0` atau `> 9999`).

---

### Task 3: Kontrak OpenAPI & Backend API (`packages/shared`, `apps/api`) — *PR Kontrak Beku*

**Files:**
- Modify: `packages/shared/src/api.ts` (field `serviceDurationHours` pada schema produk & public catalog, field `itemPieceCount` pada schema pesanan/POS/open bill)
- Modify: `apps/api/src/routes/catalog.ts`, `public-store.ts`, `pos-sales.ts`, `pos-bills.ts`, `merchant-orders.ts`, `buyer-orders.ts`
- Regenerate: `docs/openapi.json` (`pnpm openapi`)
- Test: `apps/api/test/laundry.test.ts`

- [ ] Tulis tes integrasi API lebih dulu:
  - Membuat/mengubah produk dengan `serviceDurationHours` (dan menolak bila `isIngredient = true`).
  - Membuat transaksi Kasir / *open bill* dengan layanan berdurasi → `pickupAt` otomatis terisi `now + max(serviceDurationHours)` bila tidak dikirim manual; bila `pickupAt` dikirim manual, nilai manual tetap dipakai.
  - Menyimpan & membaca `itemPieceCount` pada transaksi Kasir, *open bill*, dan konfirmasi pesanan (`confirmMerchantOrder`).
- [ ] Perbarui kontrak zod di `packages/shared/src/api.ts` dan implementasi route di `apps/api/src/routes/`.
- [ ] Jalankan `pnpm openapi` untuk memperbarui `docs/openapi.json`.
- [ ] Jalankan `pnpm --filter @bakulanku/api test && pnpm --filter @bakulanku/api typecheck`.

---

### Task 4: Frontend Pedagang — Layanan, Durasi, & Jumlah Potong (`apps/web`)

**Files:**
- Modify: `apps/web/src/lib/goods.ts` (tambah `jasa_laundry: 'Jasa laundry'`)
- Modify: `apps/web/src/components/merchant/products/product-editor.tsx` (bagian opsional **Durasi layanan (opsional)** dengan preset cepat + input jam; sembunyikan saat `isIngredient` aktif)
- Modify: `apps/web/src/components/merchant/products/product-list-screen.tsx` & `apps/web/src/components/buyer/store-front.tsx` (tampilkan badge durasi bila ada; sesuaikan istilah *Layanan* untuk `store.goodsCategory === 'jasa_laundry'`)
- Modify: `apps/web/src/components/merchant/pos/pos-checkout.tsx`, `pos-bill-modals.tsx`, `pos-bill-detail.tsx`, `apps/web/src/components/merchant/orders/confirm-form.tsx` (input opsional `Jumlah potong` dan tampilkan estimasi selesai otomatis)
- Modify: `apps/web/src/components/merchant/orders/order-detail.tsx`, `pos-receipt.tsx`, `thermal-receipt.tsx` (tampilkan `Jumlah potong` & `Estimasi selesai`)

- [ ] Implementasikan seluruh form dan tampilan dengan kontrol sentuh `min-h-12`, responsif mobile/tablet/desktop, dan teks Bahasa Indonesia dengan "Anda".
- [ ] Jalankan `pnpm --filter @bakulanku/web exec eslint ... --max-warnings 0 && pnpm --filter @bakulanku/web typecheck`.

---

### Task 5: Cetak Label / Tag Keranjang Cucian (`apps/web`)

**Files:**
- Modify: `apps/web/src/lib/merchant/printer.ts` (tambah `formatLaundryTag` untuk printer thermal ESC/POS 58mm/80mm & `printLaundryTag`)
- Create: `apps/web/src/components/merchant/orders/laundry-tag-print.tsx` (komponen pratinjau/cetak browser + tombol **Cetak Tag Keranjang** yang mendukung fallback browser saat Bluetooth tidak dipakai)
- Modify: `apps/web/src/components/merchant/orders/order-detail.tsx`, `apps/web/src/components/merchant/pos/pos-bill-detail.tsx`, `apps/web/src/components/merchant/pos/pos-receipt.tsx` (pasang tombol **Cetak Tag Keranjang**)
- Test: `apps/web/test/laundry-tag.test.ts`

- [ ] Tulis unit test untuk `formatLaundryTag` (lebar 58mm/32 kolom & 80mm/48 kolom, kode pesanan, nama pelanggan, jumlah potong opsional, daftar layanan, estimasi selesai).
- [ ] Implementasikan formatter ESC/POS dan komponen cetak browser.
- [ ] Jalankan `pnpm --filter @bakulanku/web exec vitest run test/laundry-tag.test.ts && pnpm --filter @bakulanku/web typecheck`.

---

### Task 6: Verifikasi Penuh, Cross-AI Agent Review Gate, & Handoff

- [ ] Jalankan gerbang lokal penuh: `scripts/check-local.sh --record` (lint, typecheck, unit & integration test, build, audit dependensi, e2e).
- [ ] **Review Silang AI Agent (Wajib sebelum merge):**
  - Minta **Antigravity** melakukan review independen (read-only) atas perubahan backend & migrasi (`packages/shared`, `packages/db`, `apps/api`).
  - Minta **Claude Code** melakukan review independen (read-only) atas perubahan frontend (`apps/web`).
  - Perbaiki seluruh temuan *critical/high* atau *blocking* hingga kedua reviewer menyetujui.
- [ ] Perbarui `docs/handoff.md` dan `docs/plan.md` dengan ringkasan hasil uji dan review.
- [ ] Minta persetujuan akhir PO sebelum menggabungkan branch `feat/umkm-laundry` ke `main`.
