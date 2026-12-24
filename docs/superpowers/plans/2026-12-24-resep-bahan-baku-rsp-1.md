# Resep dan Bahan Baku (RSP-1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Pedagang F&B menandai produk sebagai bahan baku, menyusun resep 1 tingkat pada menu jadi, dan setiap penjualan memotong stok bahan serta menghitung HPP menu dalam satu transaksi.

**Architecture:** Bahan baku adalah produk biasa dengan flag `bahan_baku`; resep adalah tabel `resep_item` (menu → bahan, takaran per 1 satuan dasar menu). Semua jalur stok keluar sudah lewat `takeFromStock`; fungsi itu diperluas agar menu ber-resep menghasilkan satu mutasi `keluar` per bahan, dan pengembalian stok mengulang semua mutasi item. Tidak ada jalur offline baru.

**Tech Stack:** PostgreSQL 16 (migrasi SQL tulis tangan, RLS), Drizzle, Fastify + zod, Next.js, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-24-produk-komposit-resep-design.md` (bagian 7 berisi keputusan PO dan penyesuaian).

## Global Constraints

- Teks UI, pesan error API, pesan WA: Bahasa Indonesia sehari-hari dengan "Anda". Kode, nama variabel, komentar: Inggris.
- Uang `BIGINT` rupiah; stok `DECIMAL(12,3)` dalam satuan dasar, dihitung lewat `packages/shared`, tidak pernah float.
- `stok_mutasi` append-only; pengurangan stok, kas, dan status pesanan dalam satu transaksi DB (aturan 11, 12).
- Tabel baru ber-`toko_id`: RLS, policy, FK gabungan `(id, toko_id)`, tes isolasi.
- Rokok/tembakau tidak boleh menjadi bahan baku atau punya resep, ditegakkan di API dan database (aturan 15).
- Bahan baku tidak dihitung dalam kuota 100 produk aktif Pemula (keputusan PO 24 Des 2026). Resep tersedia di semua paket, tanpa gerbang jenis dagangan.
- Aturan 16: sebelum Task 6 lulus, resep tidak boleh tampil sebagai fitur aktif di landing, bantuan, atau syarat.
- `git add` per berkas, jangan `-A`. Pesan commit tanpa atribusi AI. Migrasi 0065 hanya dijalankan setelah PO menyetujui rencana ini.
- Kontrak OpenAPI hanya satu PR pada satu waktu (Task 3).

## Review Focus

1. Stok bahan 0 atau minus: Kasir tetap menjual; stok menjadi minus, tidak ada galat.
2. Bahan yang belum pernah dikulak: HPP menu `null`, bukan 0 (laba semu).
3. Item yang diulang (kunci idempoten, pengulangan permintaan): tidak ada bahan terpotong dua kali.
4. Resep diubah setelah penjualan: mutasi dan HPP lama tidak berubah; void tetap mengembalikan bahan yang dulu terpotong.
5. Menu yang dihapus dari bill atau pesanan dibatalkan: seluruh bahan kembali, bukan hanya yang pertama.

---

### Task 1: Hitungan takaran resep (shared)

**Files:**
- Create: `packages/shared/src/recipe.ts`
- Modify: `packages/shared/src/index.ts` (ekspor)
- Test: `packages/shared/test/recipe.test.ts`

**Interfaces:**
- Produces: `recipeQuantity(menuBaseQuantity: string, perUnit: string): string | null` (hasil kali `DECIMAL(12,3)`, dibulatkan setengah ke atas ke 3 desimal, `null` bila membulat ke nol); `recipeCost(parts: Array<{ quantity: string; onHand: string; value: number }>): number | null` (jumlah `costOfStock` tiap bahan; `null` bila ada bahan tanpa nilai atau stok positif).
- Consumes: `parseStock`, `formatStock`, `costOfStock` dari `packages/shared` yang sudah ada.

- [ ] **Step 1: Tes (merah).** `recipeQuantity('2', '0.200') === '0.400'`; `recipeQuantity('0.5', '0.250') === '0.125'`; `recipeQuantity('0.001', '0.400') === null` (0.0004 membulat ke 0); pembulatan setengah ke atas: `recipeQuantity('0.5', '0.003') === '0.002'`. `recipeCost` dengan dua bahan bernilai = jumlah keduanya; satu bahan `onHand '0'` atau `value 0` → `null`.
- [ ] **Step 2: Jalankan, pastikan gagal.** Run: `pnpm --filter @bakulanku/shared exec vitest run test/recipe.test.ts`. Expected: FAIL (modul belum ada).
- [ ] **Step 3: Implementasi** `recipe.ts` dengan BigInt (kali dua bilangan skala 1000, bagi 1000 dengan pembulatan setengah ke atas).
- [ ] **Step 4: Jalankan.** Expected: PASS; lalu `pnpm --filter @bakulanku/shared exec vitest run` hijau.
- [ ] **Step 5: Commit** `feat(shared): hitungan takaran dan HPP resep`.

### Task 2: Migrasi 0065 dan skema (butuh persetujuan PO atas rencana ini)

**Files:**
- Create: `packages/db/migrations/0065_resep_bahan_baku.sql`; entri `meta/_journal.json` (`when` = sebelumnya + 1000)
- Modify: `packages/db/src/schema.ts`, `docs/erd.md`
- Test: `packages/db/test/resep.test.ts`

**Interfaces:**
- Produces: kolom `products.isIngredient` (`bahan_baku boolean NOT NULL DEFAULT false`, CHECK `NOT bahan_baku OR lacak_stok`, CHECK `NOT (bahan_baku AND tembakau)`); tabel `recipeItems` (`resep_item`: `id`, `storeId`, `productId`, `ingredientId`, `quantity numeric(12,3)`, `createdAt`, `updatedAt`) dengan `UNIQUE(toko_id, produk_id, bahan_id)`, CHECK `produk_id <> bahan_id`, CHECK `jumlah > 0`, FK gabungan `(produk_id, toko_id)` dan `(bahan_id, toko_id)` ke `produk(id, toko_id)`, indeks `(toko_id, produk_id)` dan `(toko_id, bahan_id)`; RLS (baca: `app_staff_scope`; tulis: staf toko), `GRANT SELECT, INSERT, UPDATE, DELETE` (resep adalah data kerja, bukan buku besar). Indeks `mutasi_sekali_per_item` diganti menjadi `(item_pesanan_id, produk_id) WHERE jenis = 'keluar'`.

- [ ] **Step 1: Tes (merah)** di `resep.test.ts`: bahan baku tanpa `lacak_stok` ditolak; bahan baku bertembakau ditolak; resep dengan `produk_id = bahan_id` ditolak; `jumlah <= 0` ditolak; pasangan menu-bahan ganda ditolak; baris resep lintas toko ditolak oleh FK gabungan; toko B tidak melihat dan tidak bisa menulis resep toko A (RLS); dua mutasi `keluar` untuk item sama tetapi produk beda diterima, dan dua untuk produk sama ditolak. Setiap CHECK memakai `IS NOT NULL` bila kolomnya boleh NULL.
- [ ] **Step 2: Jalankan, pastikan gagal.** Run: `pnpm --filter @bakulanku/db exec vitest run test/resep.test.ts`. Expected: FAIL.
- [ ] **Step 3: Tulis migrasi tangan dan perbarui `schema.ts`**; jalankan `pnpm db:migrate`.
- [ ] **Step 4: Jalankan** tes db penuh. Expected: PASS, termasuk `migration-journal.test.ts`.
- [ ] **Step 5: Commit** `feat(db): bahan baku dan resep dengan RLS`.

### Task 3: Kontrak API (satu PR kontrak)

**Files:**
- Modify: `packages/shared/src/api.ts`, `apps/api/src/routes/contract.ts`, `apps/web/src/lib/api/endpoints.ts`, `docs/openapi.json`, `docs/api.md` (`pnpm openapi`)
- Test: `apps/api/test/recipe-contract.test.ts`

**Interfaces:**
- Produces: `productBody.isIngredient` (opsional boolean) dan `product.isIngredient`, `product.recipeCount` (jumlah bahan, 0 bila bukan menu ber-resep); `productQuery.type` (`'sale' | 'ingredient' | 'all'`, bawaan `all`); `recipe = { items: [{ ingredientId, ingredientName, unit, quantity, unitCost: number | null }], estimatedCost: number | null }`; `recipeBody = { items: [{ ingredientId, quantity }] }` (maks 30 baris, `quantity` > 0, bahan tidak boleh ganda); rute `GET ${M}/products/:productId/recipe` (izin `produk.lihat`) dan `PUT ${M}/products/:productId/recipe` (izin `produk.ubah`, mengganti seluruh resep; daftar kosong menghapus resep); `getRecipe`, `setRecipe` di `endpoints.ts`.

- [ ] **Step 1: Tes (merah)** kontrak: skema menolak bahan ganda, jumlah ≤ 0, lebih dari 30 baris; rute terdaftar dengan izin yang benar; `product` lama (tanpa flag) tetap lolos parse.
- [ ] **Step 2: Jalankan, pastikan gagal.** Run: `pnpm --filter @bakulanku/api exec vitest run test/recipe-contract.test.ts`. Expected: FAIL.
- [ ] **Step 3: Tambah skema, rute, endpoint web;** `pnpm openapi`.
- [ ] **Step 4: Jalankan** `pnpm typecheck` dan tes api. Expected: hijau.
- [ ] **Step 5: Commit** `feat(api): kontrak bahan baku dan resep`.

### Task 4: Katalog: flag bahan baku, kuota, penyaringan, rute resep

**Files:**
- Modify: `apps/api/src/routes/catalog.ts`, `public-store.ts`, `buyer-orders.ts`, `pos-sales.ts` (`priceLines`), `pos-bills.ts` bila memakai jalur harga sendiri
- Test: `apps/api/test/recipe.test.ts`

**Interfaces:**
- Consumes: kontrak Task 3, skema Task 2.
- Produces: perilaku API: (a) membuat atau mengubah produk dengan `isIngredient` memaksa `tracksStock = true`; 409 `bahan_bertembakau` untuk tembakau; 409 `bahan_punya_resep` bila produk sudah punya resep; 409 `bahan_dipakai_resep` bila ingin dijadikan bukan-bahan padahal dipakai resep. (b) `assertRoomForProduct` dan penghitungan kuota hanya menghitung `bahan_baku = false`; mengaktifkan atau membuat bahan tidak memeriksa kuota. (c) `GET products?type=sale|ingredient|all`. (d) Katalog publik, pembuatan pesanan pembeli, dan harga Kasir menolak atau menyembunyikan bahan baku (404 `produk_tidak_dijual` pada pesanan dan Kasir). (e) `PUT recipe`: 409 `menu_lacak_stok` bila menu melacak stok sendiri; 409 `bukan_bahan` bila ada `ingredientId` yang bukan bahan baku; 409 `menu_bahan_baku` bila menu sendiri bahan baku; 400 untuk tembakau; bahan harus milik toko yang sama (404 selain itu); mengganti `tracksStock` menjadi true pada produk ber-resep → 409 `menu_punya_resep`.

- [ ] **Step 1: Tes (merah):** satu tes per perilaku di atas, ditambah: lapak Pemula dengan 100 produk aktif tetap bisa menambah bahan baku (kuota tidak terpakai), dan pada 100 produk jual tidak bisa menambah produk jual ke-101; katalog publik tidak memuat bahan; pesanan online berisi bahan ditolak; harga Kasir menolak bahan; karyawan tanpa `produk.ubah` ditolak 403 pada `PUT recipe`; toko lain 404.
- [ ] **Step 2: Jalankan, pastikan gagal.** Run: `pnpm --filter @bakulanku/api exec vitest run test/recipe.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implementasi** di berkas yang disebut; rute resep di `catalog.ts` (atau `recipes.ts` baru bila `catalog.ts` terlalu panjang) dan didaftarkan di `app.ts`.
- [ ] **Step 4: Jalankan** tes api penuh. Expected: PASS.
- [ ] **Step 5: Commit** `feat(api): bahan baku di katalog dan rute resep`.

### Task 5: Stok dan HPP lewat resep, termasuk pengembalian

**Files:**
- Modify: `apps/api/src/routes/pickups.ts` (`takeFromStock`), `apps/api/src/routes/pos-bills.ts` (`returnLineToStock`)
- Test: `apps/api/test/recipe-stock.test.ts`

**Interfaces:**
- Consumes: `recipeQuantity`, `recipeCost` (Task 1); skema Task 2.
- Produces: `takeFromStock` memperlakukan baris dengan resep sebagai sekumpulan bahan: satu mutasi `keluar` per bahan (jumlah = `recipeQuantity(jumlah dasar menu, takaran)`, `orderItemId` = item itu, nilai mengikuti `costOfStock` bahan), mengunci baris stok semua bahan dalam urutan produk, menyimpan `orderItemCosts.cost = recipeCost(...)` (`null` bila ada bahan tanpa HPP), dan tidak pernah menolak karena stok kurang. Produk tanpa resep: perilaku lama tidak berubah. `returnLineToStock` membalik **semua** mutasi `keluar` item itu.

- [ ] **Step 1: Tes (merah):** (a) Kasir menjual 2 porsi menu ber-resep: stok tiap bahan turun `2 × takaran`, stok menu tidak berubah, `item_pesanan_modal.hpp` = jumlah nilai bahan, kas tercatat; (b) stok bahan 0 → penjualan sukses, stok jadi minus, HPP `null`; (c) satu bahan belum pernah dikulak → HPP `null`; (d) permintaan diulang dengan kunci idempoten sama → mutasi tidak ganda; (e) void penjualan Kasir mengembalikan semua bahan dengan nilai semula; (f) bill terbuka: tambah menu lalu hapus baris → semua bahan kembali; (g) pesanan online diambil (`POST /pickups`) memotong bahan; (h) resep diubah setelah penjualan: mutasi dan HPP lama tetap, void sesudah perubahan tetap mengembalikan bahan lama; (i) baris takaran yang membulat ke nol dilewati; (j) produk tanpa resep tidak berubah (regresi pada tes stok yang ada).
- [ ] **Step 2: Jalankan, pastikan gagal.** Run: `pnpm --filter @bakulanku/api exec vitest run test/recipe-stock.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implementasi** dua fungsi di atas, memakai satu kueri resep per panggilan (bukan per item).
- [ ] **Step 4: Jalankan** seluruh tes api. Expected: PASS, tidak ada regresi di tes Kasir, bill, pickup, opname, laporan untung rugi.
- [ ] **Step 5: Commit** `feat(api): penjualan menu memotong stok bahan dan menghitung HPP`.

### Task 6: Layar web, ajakan F&B, dokumen, gerbang

**Files:**
- Modify/Create: `apps/web/src/components/merchant/products/` (filter jenis, badge, bagian "Resep & Bahan Baku" di form, perkiraan HPP per porsi), `apps/web/src/lib/products/*`, halaman Kasir (hanya `type=sale`), pemilih Kulakan/Opname/Laporan Stok (`type=all`), panduan mulai (`/pedagang/mulai`) untuk ajakan; `docs/handoff.md`, `docs/plan.md`, `CLAUDE.md` + `AGENTS.md` (`pnpm sync:agents`), `packages/db/src/demo-data.ts` (1–2 bahan dan satu menu contoh)
- Test: `apps/web/e2e/resep.spec.ts`, tes vitest di `apps/web/test/`

**Interfaces:**
- Consumes: kontrak Task 3.

- [ ] **Step 1: Tes (merah):** e2e: form produk memuat bagian "Resep & Bahan Baku" yang terlipat; menandai bahan baku mengunci "Lacak stok" dan menyembunyikan harga jual; menyusun resep mengirim `PUT recipe` dengan body yang benar; perkiraan HPP per porsi dan margin tampil (dan "belum lengkap" bila ada bahan tanpa HPP); daftar produk punya filter Semua / Produk Dijual / Bahan Baku, badge "Bahan baku" dan "Resep · N bahan"; stok bahan ≤ 0 diberi penanda; ajakan "Atur bahan dan resep menu Anda" tampil untuk lapak `makanan_minuman` dan `jajanan_kue` dan tidak untuk jenis lain; layar 360 px tanpa gulir mendatar, target ≥ 48 px, a11y bersih. Vitest: konversi gram→kg dan liter di pembantu takaran.
- [ ] **Step 2: Jalankan, pastikan gagal.** Run: `pnpm --filter @bakulanku/web exec playwright test e2e/resep.spec.ts` (setelah build). Expected: FAIL.
- [ ] **Step 3: Implementasi** layar. Teks Indonesia dengan "Anda", token warna dari `globals.css`, tanpa hex.
- [ ] **Step 4: Dokumen:** `docs/handoff.md` (ringkasan, kode galat, keputusan), `docs/plan.md` (RSP-1 selesai di branch), `CLAUDE.md` aturan 16 (resep dan bahan baku masuk daftar fitur jadi; landing/bantuan hanya diubah bila sebelumnya menyebut "Dalam Pengembangan"), `pnpm sync:agents`.
- [ ] **Step 5: Gerbang:** `pnpm check`, build web, lalu `NEXT_PUBLIC_MAPTILER_KEY=kunci-uji-lokal scripts/check-local.sh --record` (4 dari 4 lulus); commit catatan gerbang terpisah. Tinjauan akhir seluruh branch. Berhenti dan minta persetujuan PO sebelum gabung, push, dan hapus branch.
- [ ] **Step 6: Commit** `feat(web): resep dan bahan baku`.
