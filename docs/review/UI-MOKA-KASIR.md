# Ringkasan Perubahan UI Kasir (POS) — Gaya MokaPOS

## Berkas yang diubah

- `apps/web/src/components/merchant/pos/pos-screen.tsx`
- `apps/web/src/components/merchant/pos/pos-payment.tsx`
- `apps/web/src/components/merchant/pos/pos-checkout.tsx`
- `apps/web/src/components/merchant/pos/pos-bill-detail.tsx`
- `apps/web/src/components/merchant/pos/pos-bill-modals.tsx`
- `apps/web/src/components/merchant/pos/pos-receipt.tsx`

## Keputusan desain

1. **Kartu barang grid dengan harga tebal** (`pos-screen.tsx`)
   - Harga produk pada kartu grid diperbesar (`text-base font-extrabold tabular-nums text-primary-strong`) dengan satuan (`text-xs font-semibold text-muted-foreground`) agar cepat terbaca di lapak.
   - Kartu produk memakai sudut membulat (`rounded-2xl`), jarak lapang, dan sorotan tepi saat barang sudah ada di keranjang.

2. **Keranjang ringkas lengket di bawah pada layar kecil & ringkasan total di desktop** (`pos-screen.tsx`)
   - Pada mobile/tablet (`< lg`), bilah ringkasan keranjang dan bill aktif dipindahkan dari atas ke **lengket di bawah** (`sticky bottom-16 z-10`, tepat di atas `BottomNav`) dengan total besar tebal (`text-xl font-extrabold tabular-nums`) dan satu tombol utama `Bayar` (`min-h-14`) yang tetap mempertahankan label jumlah jenis dan nominal agar kompatibel dengan tes e2e.
   - Pada desktop (`>= lg`), panel keranjang di sisi kanan menampilkan total lebih tegas (`text-2xl font-extrabold`) dengan satu tombol utama `Bayar · Rp...` dan tombol sekunder `Simpan ke bill`.

3. **Pilihan pembayaran sebagai kartu besar** (`pos-payment.tsx`)
   - `ChoiceChips` pada `PosPaymentFields` diganti dengan kartu pilihan besar (`min-h-16 rounded-2xl border-2`) untuk `Tunai`, `QRIS` (QRIS milik Anda), dan `Bon` (bila diizinkan), lengkap dengan ikon garis Lucide (`Banknote`, `QrCode`, `ReceiptText`) dan deskripsi singkat.
   - Input radio tetap memakai nama aksesibel yang sama (`Tunai`, `QRIS`, `Bon`) agar interaksi keyboard/screen reader dan tes e2e tetap berjalan.
   - Panel rincian tunai, QRIS, dan bon dibungkus kartu permukaan (`rounded-2xl border bg-surface/60`) dengan banner kembalian `bg-success-soft text-success-strong`.

4. **Checkout, struk, dan target sentuh >= 48px** (`pos-checkout.tsx`, `pos-bill-detail.tsx`, `pos-bill-modals.tsx`, `pos-receipt.tsx`)
   - Kartu total tagihan di `PosCheckout` dan `PosBillDetail` dipertegas dengan angka `text-3xl font-extrabold tabular-nums`.
   - Kartu struk di `PosReceipt` dirapikan batas putus-putus, jarak baris, dan hierarki tipografinya tanpa mengubah mode cetak (`@media print`).
   - Seluruh tombol stepper `-`/`+`, hapus item, pemilih satuan, dan tombol hapus pencarian di `pos-screen.tsx` dan `pos-bill-modals.tsx` dinaikkan ke minimal `48px` (`size-12` / `min-h-12`).
   - Semua warna hanya menggunakan token semantik dari `apps/web/src/app/globals.css` (tanpa hex di komponen).

## Hal yang perlu dicek reviewer

1. **Verifikasi visual & responsivitas (360px, 390px, desktop)**:
   - Pastikan bilah keranjang lengket di bawah (`sticky bottom-16`) tidak menutupi `BottomNav` atau konten terbawah pada `360×800` dan `390×844`.
   - Pastikan kartu pilihan pembayaran (`Tunai`, `QRIS`, `Bon`) tampil rapi 1 kolom di ponsel dan 2–3 kolom di layar lebih lebar dalam `PreviewDrawer`.
2. **Pengujian otomatis (tidak dijalankan oleh agen karena batasan tanpa perintah terminal)**:
   - Jalankan `pnpm lint`, `pnpm typecheck`, `pnpm build`, serta e2e `apps/web/e2e/kasir.spec.ts` dan `apps/web/e2e/kasir-open-bill.spec.ts` untuk memastikan semua `smallTargets`, `scrollWidth`, dan `checkA11y` lulus.
3. **Kontras & klaim produk**:
   - Pastikan tidak ada klaim fitur yang belum ada (tidak ada transaksi offline maupun QRIS otomatis lewat penyedia).

## Perbaikan review

Perbaikan tampilan 360px berdasarkan temuan tangkapan layar `kasir-360.png` pada `apps/web/src/components/merchant/pos/pos-screen.tsx`:

1. **Tombol Bayar pada bilah keranjang lengket bawah**:
   - Label tombol dibuat satu baris (`whitespace-nowrap`) dengan `Bayar` di sisi kiri dan nominal total di sisi kanan.
   - Jumlah jenis barang dipindah ke teks kecil di atas tombol (`say(\`${count} jenis barang\`)`).
   - `aria-label` tetap menyertakan `Bayar (${count} jenis) ...` agar kompatibel dengan pembaca layar dan tes e2e.
2. **Pilihan bill aktif pada lebar 360px**:
   - Tata letak pemilih transaksi/bill aktif diubah menjadi susunan vertikal pada layar kecil (`flex-col gap-2 sm:flex-row`) sehingga `<select>` mendapat lebar penuh (`w-full`) dan teks `Transaksi Baru (1 item)` terbaca utuh tanpa terpotong.
   - Tombol `Bill (x/5)` tetap memenuhi target sentuh minimal `48px` (`min-h-12`).
3. **Placeholder kolom pencarian**:
   - Placeholder dipersingkat menjadi `say("Cari barang / barcode…")` dengan tetap mempertahankan kata `barang` untuk pemetaan `useSay` dan `label` aksesibel `Cari barang atau scan barcode`.
   - Padding kanan hanya diperbesar (`pr-12`) saat kolom pencarian terisi (`q` tidak kosong), sehingga teks placeholder punya ruang lega pada layar `360px`.
