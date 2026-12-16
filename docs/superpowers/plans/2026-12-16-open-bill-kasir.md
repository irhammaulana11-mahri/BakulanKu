# Open bill Kasir Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Kasir bisa membuka bill atas nama pemesan, menambah barang bertahap (stok langsung berkurang), lalu membayar di akhir seperti penjualan Kasir biasa.

**Architecture:** Bill adalah pesanan Kasir (`sumber = 'kasir'`) berstatus baru `bill_terbuka`. Setiap barang yang ditambahkan memakai pricing, kunci stok, `takeFromStock`, dan HPP yang sudah ada. Membayar mengubah status ke `selesai` dan mencatat pembayaran/kas/bon lewat logika yang sama dengan penjualan Kasir (diekstrak, bukan disalin). Satu kontrak OpenAPI, lalu API, lalu web.

**Tech Stack:** Fastify 5 + zod, Drizzle + PostgreSQL 16 (RLS), vitest (`apps/api/test/harness`), Next.js 16 + Playwright (API tiruan).

**Spec:** `docs/superpowers/specs/2026-12-16-open-bill-kasir-design.md` (disetujui PO 16 Des 2026).

## Global Constraints

- Branch `feature/open-bill-kasir` di worktree sendiri. Satu implementer per task. Commit tanpa atribusi AI (tanpa `Co-Authored-By`, tanpa "Generated with").
- Uang BIGINT rupiah lewat `sumRupiah`/`priceLine` dari `packages/shared`. Semua query di dalam `withContext` (lewat `inStore`). Stok, kas, dan status berubah dalam **satu** transaksi.
- Teks pengguna Bahasa Indonesia sehari-hari dengan "Anda". Nama kode, komentar, path/field JSON: bahasa Inggris. Nilai status dan tabel/kolom DB: Indonesia.
- Izin semua rute bill: `kasir.transaksi`. Bayar dengan bon: tambahan `bon.kelola` dan `canUse('customer_credit', ...)` seperti penjualan Kasir.
- Batas bill terbuka per toko: konstanta baru `MAX_OPEN_BILLS = 5` di `packages/shared/src/constants.ts`.
- Bill tidak menampilkan atau mengirim apa pun ke pembeli (tanpa WA, tanpa token lacak yang dibagikan). Nomor HP bill `'-'` seperti Kasir.
- Perubahan skema DB hanya yang tercantum di Task 1 (disetujui PO: nilai enum `bill_terbuka`; kolom `kunci_tambah` dan nilai item `dibatalkan` adalah bagian rancangan yang perlu disebut ke PO saat laporan). Jangan terapkan migrasi ke DB selain lokal.
- Web: token desain di `globals.css`, tombol ≥ 48px, layar 360px. UI dikerjakan Antigravity (Task 8); API/kontrak/tes oleh Claude.

## Review Focus

1. Void penjualan Kasir yang sudah dibayar **tidak boleh mengembalikan stok dua kali** untuk baris bill yang sudah dibatalkan sebelumnya (hanya baris `tersedia` yang dikembalikan). → Task 5.
2. Dua kasir menambahkan potong terakhir secara bersamaan: hanya satu berhasil, satunya `stok_kurang`. → Task 3.
3. Ketukan ganda (kunci sama) pada buka bill, tambah barang, dan bayar menghasilkan satu bill, satu baris, satu pembayaran. → Task 3 dan 4.
4. Bill dibuka hari X dibayar hari Y: riwayat Kasir, total harian, dan batas 24 jam void mengikuti waktu **dibayar**. → Task 6.
5. `bill_terbuka` tidak muncul di daftar pesanan online, hitungan dasbor, laporan kas/untung rugi, dan hitungan batas pesanan per nomor; bill ke-6 ditolak, bill dibatalkan membebaskan satu slot, bill toko lain tidak dihitung. → Task 1, 3, 6.

---

### Task 1: Skema, konstanta, dan status baru

**Files:**
- Create: `packages/db/migrations/0054_open_bill_kasir.sql`
- Modify: `packages/db/migrations/meta/_journal.json` (entri `0054_open_bill_kasir`, `breakpoints: true`; tulis tangan seperti 0053)
- Modify: `packages/shared/src/order-status.ts`, `packages/shared/src/constants.ts`, `packages/db/src/schema.ts`
- Test: `packages/db/test/open-bill-schema.test.ts`

**Interfaces:**
- Produces: `ORDER_STATUSES` memuat `'bill_terbuka'` (setelah `'baru'`), `ORDER_ITEM_STATUSES` memuat `'dibatalkan'`, `MAX_OPEN_BILLS = 5`, kolom `orderItems.addKey: string | null` (`kunci_tambah text`), `ORDER_STATUS_LABELS.bill_terbuka = 'Bill terbuka'`.

- [ ] **Step 1: Tulis tes gagal** di `open-bill-schema.test.ts`: (a) `status_pesanan` memuat `bill_terbuka` dan `status_item` memuat `dibatalkan`; (b) kolom `item_pesanan.kunci_tambah` ada dan boleh null; (c) `pesanan` berstatus `bill_terbuka` dengan `sumber = 'kasir'` bisa di-insert dan di-update ke `selesai` oleh role `bakulanku_app`.
- [ ] **Step 2: Jalankan, pastikan gagal** — `npx vitest run --root packages/db test/open-bill-schema.test.ts`.
- [ ] **Step 3: Tulis migrasi 0054**: `ALTER TYPE status_pesanan ADD VALUE 'bill_terbuka' AFTER 'baru'`, `ALTER TYPE status_item ADD VALUE 'dibatalkan'`, `ALTER TABLE item_pesanan ADD COLUMN kunci_tambah text`. Jangan memakai nilai enum baru di migrasi yang sama. Perbarui `schema.ts`, `order-status.ts` (`TRANSITIONS`: `bill_terbuka: {}` karena bill hanya bergerak lewat rute bill; `ORDER_STATUS_LABELS`), dan perbaiki setiap `Record<OrderStatus, …>` yang gagal typecheck di `apps/web` dan `apps/api` (`pnpm typecheck`) dengan penanganan eksplisit, bukan `as`.
- [ ] **Step 4: Terapkan ke DB dev lokal saja** (`pnpm db:migrate`), jalankan tes db dan `pnpm typecheck`; semua hijau.
- [ ] **Step 5: Commit** `feat(db): status bill_terbuka dan item dibatalkan untuk open bill Kasir`.

---

### Task 2: Kontrak OpenAPI (satu PR kontrak)

**Files:**
- Modify: `packages/shared/src/api.ts`, `apps/api/src/routes/contract.ts`, `apps/web/src/lib/api/endpoints.ts`, `docs/openapi.json`, `docs/api.md`
- Test: `packages/shared/test/api.test.ts` (atau berkas tes skema terdekat yang sudah ada)

**Interfaces (Produces, dipakai Task 3–8):**
- `posBillOpenBody = z.strictObject({ buyerName: z.string().trim().min(2).max(40), items: posSaleBody.shape.items })`
- `posBillItemsBody = z.strictObject({ items: posSaleBody.shape.items })`
- `posBillPayBody` = `paymentChannel` dan `customerId` dengan refine bon yang sama dengan `posSaleBody` (ekstrak `posPaymentFields` bersama; `posSaleBody` tetap berperilaku sama)
- `posBillList = z.object({ items: z.array(merchantOrder), max: z.int() })` (`max` = `MAX_OPEN_BILLS`)
- Rute (`M` = `/v1/merchant/stores/:storeId`, tag `Kasir`, `permission: 'kasir.transaksi'`, `auth: 'session'`):
  - `POST ${M}/pos-bills` — header idempotency, body `posBillOpenBody`, `201` → `merchantOrder`
  - `GET ${M}/pos-bills` → `posBillList` (bill terbuka toko itu, terlama dulu)
  - `POST ${M}/pos-bills/:orderId/items` — header idempotency, body `posBillItemsBody` → `merchantOrder`
  - `POST ${M}/pos-bills/:orderId/items/:itemId/cancel` — tanpa body → `merchantOrder`
  - `POST ${M}/pos-bills/:orderId/pay` — header idempotency, body `posBillPayBody` → `merchantOrder`
  - `POST ${M}/pos-bills/:orderId/cancel` — body `reasonBody` → `merchantOrder`
- Endpoint web: `openPosBill`, `listPosBills`, `addPosBillItems`, `cancelPosBillItem`, `payPosBill`, `cancelPosBill` (pola `idempotent: true` untuk yang berheader kunci).

- [ ] **Step 1: Tes gagal** di tes skema: `posBillOpenBody` menolak nama 1 huruf dan item kosong; `posBillPayBody` menolak `bon` tanpa `customerId` dan `tunai` dengan `customerId`; `posBillList` menerima daftar kosong.
- [ ] **Step 2: Jalankan, gagal.**
- [ ] **Step 3: Implementasi** skema, rute kontrak (handler belum ada: tes kontrak yang mengecek setiap rute punya handler akan merah sampai Task 3–5; daftarkan handler kosong yang membalas 501 di `pos-bills.ts` agar kontrak tetap hijau), endpoint web, lalu `pnpm openapi`.
- [ ] **Step 4: Jalankan** `npx turbo run typecheck test --filter=@bakulanku/shared --filter=@bakulanku/api`; hijau.
- [ ] **Step 5: Commit** `feat(api): kontrak open bill Kasir`.

---

### Task 3: Buka bill, daftar, dan tambah barang

**Files:**
- Create: `apps/api/src/routes/pos-bills.ts` (`posBillHandlers(deps: StoreDeps): Record<string, Handler>`), `apps/api/test/pos-bills.test.ts`
- Modify: `apps/api/src/routes/pos-sales.ts` (ekspor `priceLines`, `checkShelf`, `WALK_IN_BUYER`), `apps/api/src/routes/pickups.ts` (`takeFromStock` menerima parameter opsional), registrasi handler di tempat `posSaleHandlers` didaftarkan

**Interfaces:**
- Consumes: Task 1 dan 2.
- Produces: `takeFromStock(tx, order, userId, itemIds?: string[])` — bila `itemIds` diberikan hanya item itu yang diambil dari stok; tanpa argumen perilaku lama. `lockBill(tx, storeId, orderId): Promise<Order>` (kunci baris `FOR UPDATE`, menolak `404 bill_tidak_ada` bila bukan `sumber = 'kasir'` atau bukan `bill_terbuka`, `409 bill_sudah_ditutup`). `recomputeBillTotal(tx, orderId): Promise<number>` (jumlah `finalSubtotal` baris `tersedia`, menulis `estimatedTotal` dan `finalTotal`).

- [ ] **Step 1: Tulis tes gagal** di `pos-bills.test.ts` (harness seperti `pos-sales.test.ts`): 
  - buka bill dengan 2 barang → 201, status `bill_terbuka`, `buyerName` nama pemesan, total benar, stok berkurang sesuai, tidak ada baris `kas`/`pembayaran`;
  - kunci yang sama dua kali → satu bill (200 ulang, bukan 201), stok berkurang sekali; kunci sama dengan isi berbeda → `409 kunci_dipakai`;
  - bill ke-6 → `429 bill_penuh`; bill dibatalkan (Task 4) membebaskan slot (tes dilengkapi di Task 4); bill toko lain tidak dihitung;
  - tambah barang: harga dibekukan (ubah harga produk setelahnya, total bill lama tidak berubah); kunci tambah sama dua kali → satu baris; stok kurang → `409 stok_kurang` dan tidak ada baris tertulis;
  - dua tambah bersamaan untuk sisa 1 potong → tepat satu berhasil;
  - tembakau boleh masuk bill; paket Pemula dengan batas transaksi penuh → `409 transaksi_penuh` pada buka bill (bukan pada tambah barang);
  - `GET /pos-bills` hanya memuat `bill_terbuka`, terlama dulu; karyawan tanpa `kasir.transaksi` → 403; pembeli/toko lain → 403/404.
- [ ] **Step 2: Jalankan, gagal.**
- [ ] **Step 3: Implementasi.** Buka bill: kunci advisory per toko (`kasir-bill:${storeId}`) → hitung bill terbuka toko ≥ `MAX_OPEN_BILLS` → `429 bill_penuh` ("Bill terbuka sudah 5. Bayar atau batalkan salah satu dulu.") → `storeCanTakeOrder` → insert pesanan (`source: 'kasir'`, `status: 'bill_terbuka'`, `buyerName`, `buyerPhone: '-'`, `idempotencyKey`) + item lewat `priceLines`/`checkShelf` (item membawa `addKey = kunci permintaan`) → `takeFromStock(..., itemIds)` → `recomputeBillTotal`. Tambah barang: `lockBill`; bila ada item dengan `addKey` sama → kembalikan tampilan sekarang; selain itu `priceLines` + `checkShelf` + insert + `takeFromStock` + `recomputeBillTotal`. Balasan memakai `view(tx, store, orderId)` dari `merchant-orders.ts`. Ganti handler 501 Task 2.
- [ ] **Step 4: Jalankan** `npx vitest run --root apps/api test/pos-bills.test.ts test/pos-sales.test.ts`; semua hijau (tes Kasir lama menjaga refactor ekspor).
- [ ] **Step 5: Commit** `feat(api): buka bill dan tambah barang di Kasir`.

---

### Task 4: Batalkan baris dan batalkan seluruh bill

**Files:**
- Modify: `apps/api/src/routes/pos-bills.ts`, `apps/api/test/pos-bills.test.ts`

**Interfaces:**
- Consumes: `lockBill`, `recomputeBillTotal` (Task 3), pola audit/`Refused` dari `voidSale` di `pos-sales.ts`.
- Produces: `returnLineToStock(tx, storeId, itemId, userId, reason): Promise<void>` — membuat mutasi `penyesuaian` dengan jumlah dan `nilai` kebalikan dari mutasi `keluar` baris itu (stok dikunci urut `productId`), dan menandai item `status = 'dibatalkan'`, `finalQuantity = '0'`, `finalSubtotal = 0`.

- [ ] **Step 1: Tes gagal:** 
  - batalkan satu baris → stok kembali dengan nilai biaya saat keluar, total berkurang, baris `dibatalkan`; membatalkan baris yang sama lagi → `409 baris_sudah_dibatalkan`; baris milik bill lain → 404;
  - batalkan seluruh bill dengan alasan → semua baris `tersedia` kembali ke stok, status `dibatalkan`, `cancelledBy: 'pedagang'`, tercatat di `audit_log` (`kasir.bill_dibatalkan`, kategori `keuangan`, objek `pesanan`); tanpa alasan → 400; bill yang sudah dibayar → `409 bill_sudah_ditutup`; percobaan ditolak juga tercatat di audit;
  - bill dibatalkan membebaskan satu slot dari batas 5; stok sesudah batal sama dengan sebelum bill dibuka (nilai stok dan on-hand).
- [ ] **Step 2: Jalankan, gagal.**
- [ ] **Step 3: Implementasi** kedua handler di bawah kunci baris bill. Cek dulu bahwa trigger `item_pengganti_tetap` (migrasi 0004) tidak menolak update status item ini; bila menolak, tambahkan pengecualian di migrasi 0054 (diperbarui, belum diterapkan di luar lokal).
- [ ] **Step 4: Jalankan** tes bill + Kasir; hijau.
- [ ] **Step 5: Commit** `feat(api): batalkan baris dan seluruh bill Kasir`.

---

### Task 5: Bayar bill dan void yang aman

**Files:**
- Modify: `apps/api/src/routes/pos-sales.ts` (ekstrak, lalu pakai ulang), `apps/api/src/routes/pos-bills.ts`, `apps/api/test/pos-bills.test.ts`, `apps/api/test/pos-sales.test.ts`

**Interfaces:**
- Produces (diekstrak dari handler `POST pos-sales`, diekspor dari `pos-sales.ts`): `recordSalePayment(tx, ctx: { order: Order; total: number; channel: 'tunai' | 'qris_di_lapak' | 'bon'; customerId?: string; key: string; today: string; userId: string; store: StoreContext; now: Date; deps: StoreDeps }): Promise<void>` — melakukan cek izin/paket bon, kunci pelanggan, batas bon, lalu menulis piutang atau pembayaran + kas persis seperti sekarang. Penjualan Kasir biasa memanggilnya; perilakunya tidak boleh berubah.

- [ ] **Step 1: Tes gagal:**
  - bayar tunai → status `selesai`, `completedAt` terisi, satu `pembayaran` lunas, satu catatan kas `masuk` sumber `kasir` bertanggal hari dibayar, stok tidak berubah dari sebelum bayar;
  - bayar `qris_di_lapak` dan `bon` (piutang tercatat, batas bon dihormati, tanpa `bon.kelola` → 403, paket tanpa bon → 403);
  - bayar dua kali dengan kunci/cara sama → hasil pertama (200), satu pembayaran; cara berbeda → `409 kunci_dipakai`;
  - bill tanpa baris aktif tidak bisa dibayar (`400 bill_kosong`);
  - **void bill yang sudah dibayar** setelah satu baris dibatalkan: stok akhir sama dengan sebelum bill (tidak kembali dua kali), kas dibalik, piutang bon dibalik;
  - tes `pos-sales.test.ts` lama tetap hijau tanpa perubahan.
- [ ] **Step 2: Jalankan, gagal.**
- [ ] **Step 3: Implementasi.** Ekstrak `recordSalePayment`; handler bayar: `lockBill` → bila sudah `selesai` dan kunci/cara sama, kembalikan hasil; bbila baris aktif = 0 → `400 bill_kosong`; `recordSalePayment`; set `status = 'selesai'`, `completedAt = now`. Ubah `voidSale` agar hanya mengembalikan mutasi `keluar` dari item berstatus `tersedia` (gabung `orderItems.status`).
- [ ] **Step 4: Jalankan** tes bill + Kasir + `npx vitest run --root apps/api test/cash-book.test.ts`; hijau.
- [ ] **Step 5: Commit** `feat(api): bayar bill Kasir dan void yang tidak menggandakan stok`.

---

### Task 6: Bill tidak bocor ke laporan; riwayat mengikuti waktu bayar

**Files:**
- Modify: `apps/api/src/routes/pos-sales.ts` (`GET pos-sales`, `voidSale`), `apps/api/src/routes/merchant-orders.ts` (`GET orders`), query dasbor/ringkasan status yang memakai `byStatus`/`ORDER_STATUSES`, `packages/db/migrations/0054_open_bill_kasir.sql` hanya bila ada fungsi SQL yang menghitung pesanan terbuka/per nomor yang ikut menghitung bill
- Test: `apps/api/test/pos-bills.test.ts`, `apps/api/test/merchant-orders.test.ts` (atau tes dasbor terdekat)

- [ ] **Step 1: Tes gagal:**
  - `GET /orders` tanpa filter tidak memuat bill terbuka (dengan filter `status=bill_terbuka` juga kosong); ringkasan per status/dasbor tidak menghitung bill;
  - `GET /pos-sales?date=` memuat bill hanya pada tanggal **dibayar** (zona waktu toko) dan total harian hanya dari yang `selesai`; bill terbuka tidak muncul;
  - void bill dibayar hari ini yang dibuka kemarin → diizinkan (24 jam dari waktu bayar); bill dibayar 25 jam lalu → `409 lewat_batas_waktu`;
  - laporan kas dan untung rugi tidak menghitung bill terbuka (hanya `selesai`), `PRICE_AGREED` di `cash-book.ts` tidak menyertakannya;
  - pesanan online: batas pesanan terbuka per nomor tidak berubah (bill `sumber = 'kasir'`, nomor `-`).
- [ ] **Step 2: Jalankan, gagal.**
- [ ] **Step 3: Implementasi.** `GET pos-sales`: filter tanggal memakai `coalesce(completed_at, created_at)` untuk bill, `createdAt` untuk lainnya (penjualan Kasir biasa punya `completedAt = createdAt`, jadi cukup `completedAt` bila tidak null; bill terbuka dikecualikan lewat status). `voidSale`: ganti `order.createdAt` dengan `order.completedAt ?? order.createdAt`. `GET orders`: kecualikan `bill_terbuka` bila `sumber = 'kasir'`. Sapu seluruh `grep -rn "'selesai'\|'dibatalkan'\|ORDER_STATUSES" apps/api/src` dan pastikan tiap hit memperlakukan `bill_terbuka` dengan benar (catat hasil sapuan di pesan commit).
- [ ] **Step 4: Jalankan** `npx turbo run typecheck test --filter=@bakulanku/api`; hijau.
- [ ] **Step 5: Commit** `fix(api): bill terbuka tidak masuk laporan; riwayat dan void Kasir mengikuti waktu bayar`.

---

### Task 7: Gerbang backend dan catatan

**Files:**
- Modify: `docs/handoff.md`, `docs/plan.md`, `docs/openapi.json` (bila berubah), `docs/api.md`

- [ ] **Step 1:** Jalankan gerbang penuh: `npx eslint . --max-warnings 0` dan `npx turbo run typecheck test build --continue --concurrency=3` (dengan `.env` ter-source dan `NEXT_PUBLIC_MAPTILER_KEY=dummy`); semua hijau.
- [ ] **Step 2:** Tambahkan bagian di `docs/handoff.md`: kontrak beku, daftar rute, aturan harga/stok/void, migrasi 0054 (belum diterapkan di luar lokal), dan serah terima ke Antigravity (Task 8). Perbarui status task di `docs/plan.md`.
- [ ] **Step 3: Commit** `docs: handoff open bill Kasir (backend selesai, kontrak beku)`.

---

### Task 8: UI Kasir (diserahkan ke Antigravity, direview Claude)

**Files (acuan, pembangun memutuskan pembagian akhir):**
- Create: `apps/web/src/components/merchant/pos/pos-bills.tsx` (daftar bill terbuka), `pos-bill-detail.tsx` (isi bill, tambah barang, bayar, batalkan), `apps/web/e2e/kasir-open-bill.spec.ts`
- Modify: `apps/web/src/components/merchant/pos/pos-screen.tsx`, `pos-history.tsx`, `pos-checkout.tsx` (pakai ulang pilihan pembayaran), `apps/web/src/lib/pos/sale.ts` bila perlu

**Perilaku yang harus tampil (dari spec):**
- Layar Kasir punya daftar bill terbuka (nama pemesan, jumlah barang, total sementara, lama terbuka, penanda "dari kemarin" untuk bill hari sebelumnya, kapasitas "n dari 5") dan tombol "Bill baru"; tombol tersembunyi/nonaktif dengan penjelasan bila sudah 5.
- Bill baru: isi nama pemesan lalu pilih barang memakai kartu/picker Kasir yang sudah ada, "Simpan bill".
- Isi bill: daftar baris dengan tombol batalkan per baris (konfirmasi ringkas), "Tambah barang", "Bayar" (pilihan tunai / QRIS lapak / bon seperti checkout sekarang), "Batalkan bill" (wajib alasan).
- Setiap permintaan tulis membawa kunci idempotensi baru yang dipakai ulang bila diulang; tombol dikunci saat menunggu (tanpa klaim offline). Teks Indonesia "Anda", tombol ≥ 48px, nyaman di 360px.
- Setelah bayar: struk Kasir yang ada (`pos-receipt.tsx`) dengan nama pemesan.

- [ ] **Step 1:** Kirim tugas ke Antigravity (`agy`) di worktree/branch FE sendiri (`feature/open-bill-kasir-fe`) dengan kontrak beku Task 2 dan bagian ini sebagai brief; Claude tidak mengedit berkas web yang sama.
- [ ] **Step 2:** Tes e2e Playwright (API tiruan; fixture lengkap termasuk field baru) untuk: buka bill → tambah barang → bayar tunai; batas 5 menonaktifkan "Bill baru"; batalkan baris; batalkan bill dengan alasan; tampilan 360px.
- [ ] **Step 3:** Claude mereview diff FE (lint, typecheck, `pnpm --filter @bakulanku/web test`, e2e), memperbaiki temuan lewat Antigravity, lalu merge FE ke branch fitur.
- [ ] **Step 4: Commit** oleh Antigravity: `feat(web): open bill di Kasir`.

---

## Selesai

Setelah Task 8: gerbang penuh `scripts/check-local.sh --quick`, tinjauan cabang utuh, lalu laporan ke PO. Push, merge ke `main`, dan penerapan migrasi 0054 ke staging/produksi hanya atas persetujuan PO.
