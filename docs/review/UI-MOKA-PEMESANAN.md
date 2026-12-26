# Ringkasan Perubahan UI Moka-Style — Pesanan Pedagang

Tanggal: 26 Desember 2026
Peran: BK-FE (Frontend)
Ruang lingkup: Tampilan saja (tanpa perubahan API, kontrak, skema, auth, atau logika bisnis)

## Berkas yang Diubah

1. `apps/web/src/components/merchant/orders/order-board.tsx`
2. `apps/web/src/components/merchant/orders/confirm-form.tsx`
3. `apps/web/src/components/merchant/orders/order-detail.tsx`
4. `apps/web/src/components/merchant/orders/substitute-sheet.tsx`
5. `apps/web/src/components/merchant/orders/cancel-sheet.tsx`
6. `apps/web/src/components/merchant/orders/payment-proof-panel.tsx`

## Keputusan Desain

1. **Papan Pesanan (`order-board.tsx`)**
   - Kartu pesanan mobile (`OrderCard`) ditata ulang sebagai kartu terpisah bersudut membulat (`rounded-2xl border bg-card p-4 shadow-card`) di atas latar `bg-surface/40` agar lebih lapang dan mudah dipindai di layar 360–390px, sambil tetap mempertahankan struktur `<ul>` / `<li>` (`role="listitem"`) untuk tes e2e.
   - Menampilkan avatar inisial pembeli, nama pembeli tebal, kode booking, lencana status berwarna dari token (`Badge`), ringkasan barang dalam blok `bg-surface/80`, **waktu ambil/kirim** (`pickupLabel` dengan ikon `Clock`), serta nominal total yang besar dan tebal (`text-xl font-extrabold tabular-nums`).
   - Menambahkan informasi waktu ambil/kirim pada baris tabel desktop (`OrderRow`) dan menaikkan ukuran target ketuk tombol aksi/ikon cepat (`RowQuickActions`, `OrderActionButton` mode ringkas) menjadi `size-12` / `min-h-12` (48px).

2. **Form Konfirmasi Harga (`confirm-form.tsx`)**
   - Setiap kartu barang (`ConfirmLine`) diperbarui menjadi `rounded-2xl border bg-card p-4 sm:p-5 shadow-card` dengan jarak antar-elemen lebih lapang (`gap-4`), subtotal lebih tebal (`text-lg font-extrabold`), serta banner terpisah untuk barang pengganti dan peringatan stok kurang.
   - Catatan pembeli (`order.note`) kini ditampilkan di bagian atas kolom kiri pada semua ukuran layar (sebelumnya `hidden lg:block` yang menyembunyikannya di layar `<lg`).
   - Input opsional `Jumlah potong (opsional)` (`#confirm-piece-count`) dipindahkan ke kartu tersendiri di bawah daftar barang agar dapat diakses di mobile maupun desktop tanpa duplikasi ID.
   - Panel ringkasan (`aside`) menampilkan total final yang tebal (`data-testid="total-final"`), satu tombol aksi utama (`size="lg"` terakota), dan tombol sekunder `Batalkan pesanan` (`variant="ghost"`) di bawahnya.
   - Seluruh pemanggilan `useSay()` untuk istilah laundry tetap dipertahankan.

3. **Detail Pesanan (`order-detail.tsx`) & Komponen Pendukung**
   - Mempertahankan `OrderProgressStepper`, rincian item (`Lines`), dan ringkasan pembayaran dengan penekanan visual pada total bayar (`text-xl` di rincian barang dan `text-2xl` di ringkasan pembayaran) serta satu tombol aksi utama yang jelas.
   - Menyelaraskan target ketuk minimum 48px (`min-h-12` / `size-12`) pada tombol hapus pencarian di `substitute-sheet.tsx`, tombol alasan cepat di `cancel-sheet.tsx`, dan tombol alasan penolakan cepat di `payment-proof-panel.tsx`.

4. **Kepatuhan Token & Aksesibilitas**
   - Tidak ada kode warna hex baru di komponen; seluruh warna memakai token dari `apps/web/src/app/globals.css`.
   - Tidak ada perubahan pada `data-testid="total-final"`, `aria-label`, `aria-labelledby`, maupun teks tombol/tautan yang digunakan oleh `apps/web/e2e/pesanan.spec.ts`.

## Hal yang Perlu Dicek Reviewer / QA

1. **Verifikasi Build, Typecheck, Lint, dan E2E** (tidak dijalankan di sesi ini karena pembatasan tanpa perintah terminal):
   - Jalankan `pnpm --filter @bakulanku/web typecheck` dan `pnpm --filter @bakulanku/web lint`.
   - Jalankan `pnpm --filter @bakulanku/web test:e2e -- pesanan.spec.ts`.
2. **Status `test.fixme` di `apps/web/e2e/pesanan.spec.ts`**:
   - Karena `order.note` di `ConfirmForm` kini tampil di layar `<lg` (360px), pengujian `"weighing changes the total, a sold-out line drops out, and only amounts are sent"` yang sebelumnya ditandai `test.fixme(true, 'ConfirmForm hides order.note on <lg screens (hidden lg:block)')` dapat diuji ulang untuk memastikan seluruh assertion dan pemeriksaan `smallTargets`/`scrollWidth`/`checkA11y` lulus.
3. **Pemeriksaan Visual di 360px dan Desktop**:
   - Pastikan kartu pesanan pada papan pesanan mobile tidak mengalami overflow horizontal dan tombol aksi utama + ikon cepat tetap sejajar rapi.
   - Pastikan sticky bottom bar pada `ConfirmForm` dan `OrderDetail` di layar `<lg` tidak menutupi item terakhir atau tombol `Batalkan pesanan`.

## Perbaikan review

Perbaikan dari temuan tangkapan layar `pesanan-papan-360.png` (26 Desember 2026, tampilan saja, tanpa terminal):

1. **Baris badge kode & status pada `OrderCard` (`order-board.tsx`)**:
   - Memindahkan badge kode (`order.code`) dan badge status (`Badge`) ke baris tersendiri di atas baris avatar dan nama pembeli, keduanya diberi `whitespace-nowrap` dan `shrink-0` agar kode (mis. `BK-1`) maupun label status tidak terputus, serta memberi ruang penuh untuk nama pembeli agar tidak menyempit dan terbungkus (`Bu / Sri`).
2. **Tombol aksi utama & ikon cepat pada `OrderCard` (`order-board.tsx`)**:
   - Memisahkan `OrderActionButton` menjadi baris penuh tersendiri (`w-full empty:hidden [&>*]:w-full`) agar label tombol utama seperti `Konfirmasi harga` tampil satu baris di layar 360px, dengan dua tombol ikon cepat (`RowQuickActions`, tetap `size-12` / 48px) di baris bawahnya (`justify-end gap-2`).
3. **Placeholder pencarian (`order-board.tsx`)**:
   - Mempersingkat placeholder input `#order-search` dari `"Cari nama, nomor HP, kode, atau barang"` menjadi `"Cari nama, HP, kode"` agar tidak terpotong di lebar 360px.
