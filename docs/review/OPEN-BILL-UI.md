# Review: UI Open Bill di Kasir (Task 8)

Tanggal: 16 Des 2026
Branch: `feature/open-bill-kasir-fe`

## Yang Berubah

- **`apps/web/src/lib/pos/bill.ts`**: Helper murni untuk open bill:
  - `validateBillBuyerName` (2–40 huruf setelah trim)
  - `isBillFromYesterday` (membandingkan tanggal di zona waktu toko `Asia/Jakarta`)
  - `formatBillAge` (lama bill terbuka)
  - `activeBillItems` & `billDisplayTotal` (memakai `finalTotal`, bukan `estimatedTotal`)
  - `billErrorMessage` (pesan ramah Bahasa Indonesia "Anda" untuk `stok_kurang`, `bill_penuh`, `bill_kosong`, `bill_sudah_ditutup`, `baris_sudah_dibatalkan`, `transaksi_penuh`, `melebihi_batas_bon`, `kunci_dipakai` dengan arahan muat ulang, serta galat jaringan tanpa klaim offline)
- **`apps/web/src/components/merchant/pos/pos-payment.tsx`**: Komponen pembayaran bersama (`usePosPayment`, `PosPaymentFields`, `PosPaymentReceipt`) yang diekstrak dari `pos-checkout.tsx` untuk Tunai (kembalian & nominal cepat), QRIS di lapak, dan Bon (pilihan pelanggan & cek batas bon).
- **`apps/web/src/components/merchant/pos/pos-checkout.tsx`**: Memakai ulang `pos-payment.tsx` agar logika pembayaran tidak duplikat.
- **`apps/web/src/components/merchant/pos/pos-bills.tsx`**: Daftar bill terbuka dengan kapasitas `"n dari 5"`, nama pemesan, jumlah barang aktif, total sementara (`finalTotal`), lama terbuka, badge `"Dari kemarin"`, dan tombol `"Bill baru"` (nonaktif beserta penjelasan `bill_penuh` saat kapasitas penuh).
- **`apps/web/src/components/merchant/pos/pos-bill-detail.tsx`**: Drawer rincian bill terbuka dengan daftar baris (baris `dibatalkan` dicoret + badge), tombol batalkan per baris dengan konfirmasi ringkas (`POST .../items/:itemId/cancel`), `"Tambah barang"` (`POST .../items`), `"Bayar"` memakai ulang `PosPaymentFields` (`POST .../pay`), `"Batalkan bill"` wajib alasan memakai `ReasonSheet` (`POST .../cancel`), serta tampilan struk setelah bayar + tautan ke halaman struk.
- **`apps/web/src/components/merchant/pos/pos-screen.tsx`**: Menambahkan tab `Bill Terbuka` dengan badge `n/5`, mode keranjang `new-bill` (`POST /pos-bills`) dan `add-to-bill` (`POST .../items`) yang memakai ulang grid/picker barang Kasir, kunci idempotensi per percobaan, penguncian tombol saat menunggu, serta penyesuaian ukuran tombol >= 48px (`size-12`/`min-h-12`) dan kontras badge tab aktif.
- **`apps/web/src/components/merchant/pos/pos-receipt.tsx`**: Menampilkan `Pemesan: {order.buyerName}` bila bukan penjualan langsung default (`Pembeli di lapak`).
- **`apps/web/src/components/merchant/pos/pos-history.tsx`**: Menghitung jendela void dari waktu pembayaran (`history` `selesai` bila ada) dan menampilkan nama pemesan di ringkasan barang bila ada.
- **Tes**:
  - `apps/web/test/pos-bill.test.ts`: 5 tes unit untuk helper open bill.
  - `apps/web/e2e/kasir-open-bill.spec.ts`: 4 skenario e2e Playwright dengan API tiruan (buka bill -> tambah barang -> bayar tunai + struk dengan `buyerName` pada 360px + a11y/touch target; batas 5 menonaktifkan "Bill baru" + penanda "Dari kemarin"; batalkan satu baris dengan konfirmasi + batalkan bill dengan alasan; penanganan `kunci_dipakai`).

## Cara Tes

1. Unit test, lint, dan typecheck:
   ```bash
   pnpm --filter @bakulanku/web test
   npx eslint apps/web --max-warnings 0
   pnpm --filter @bakulanku/web typecheck
   ```
2. Build dan e2e Playwright (port 3200):
   ```bash
   cd apps/web
   NEXT_PUBLIC_MAPTILER_KEY=dummy npx next build
   API_INTERNAL_URL=http://127.0.0.1:59999 E2E_PORT=3200 npx playwright test e2e/kasir-open-bill.spec.ts e2e/kasir*.spec.ts
   ```
   *(Catatan: `API_INTERNAL_URL` diarahkan ke port kosong saat e2e mocked jika ada API lokal berjalan di `:4000`, agar SSR `MerchantLayout` tidak menandai sesi kosong sebelum `mockApi` berjalan di browser.)*

## Hasil Perintah

- `pnpm --filter @bakulanku/web test`: **lulus** (46 berkas tes, 436 lulus, 1 dilewati bawaan `qr.test.ts`).
- `npx eslint apps/web --max-warnings 0`: **lulus** (0 galat, 0 peringatan).
- `pnpm --filter @bakulanku/web typecheck`: **lulus** (0 galat).
- `NEXT_PUBLIC_MAPTILER_KEY=dummy npx next build`: **lulus** (52 rute statis/dinamis dibangun; dijalankan di luar sandbox jaringan untuk font Google Fonts).
- `API_INTERNAL_URL=http://127.0.0.1:59999 E2E_PORT=3200 npx playwright test e2e/kasir-open-bill.spec.ts e2e/kasir*.spec.ts`: **lulus** (16/16 lulus: 4 tes baru di `kasir-open-bill.spec.ts` dan 12 tes di `kasir.spec.ts`).

## Hal untuk Dicek Reviewer

1. Alur `Bill Terbuka` -> `Bill baru` / `Tambah barang` yang memakai ulang layar produk Kasir (`cartMode` di `pos-screen.tsx`), termasuk penguncian tombol dan pemakaian ulang `idempotencyKey`.
2. Pembacaan `finalTotal` di daftar bill, rincian bill, pembayaran, dan struk.
3. Ekstraksi `pos-payment.tsx` agar `PosCheckout` dan `PosBillDetail` memakai komponen pembayaran yang sama.
4. Uji coba dengan backend asli (`test:e2e:full` / staging) setelah branch FE digabung dengan branch backend.
