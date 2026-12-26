# Ringkasan Perubahan UI Moka-style: Layar Produk & Layanan

## Berkas yang Diubah / Ditambahkan

1. [product-thumbnail.tsx](file:///media/data/PROJECT/BakulanKu-ui-produk/apps/web/src/components/merchant/products/product-thumbnail.tsx) *(baru)*
   - Komponen `ProductThumbnail` dan helper `getProductInitials`.
   - Menampilkan `ProductPhoto` (`<img>`) jika `photoId` tersedia, atau ubin inisial produk (1–2 huruf kapital) dengan `aria-hidden="true"` jika foto belum ada.
   - Menggunakan token semantik `bg-primary-soft` / `text-primary-strong` (aktif) dan `bg-chip` / `text-muted-foreground` (nonaktif).

2. [product-list-screen.tsx](file:///media/data/PROJECT/BakulanKu-ui-produk/apps/web/src/components/merchant/products/product-list-screen.tsx)
   - Mengganti tampilan tabel desktop dengan daftar kartu responsif (`grid-cols-1 gap-3.5 md:grid-cols-2`) agar konsisten dan lapang di semua ukuran layar (360px maupun desktop).
   - Setiap kartu menampilkan foto/inisial (`ProductThumbnail`), nama produk tegas, kategori, harga besar tebal (`text-lg font-extrabold tabular-nums text-primary-strong`), serta badge jenis, stok (`Stok ...`, `Stok menipis`, `Stok habis`, `Kosong`), dan status `Nonaktif`.
   - Memisahkan bilah pencarian dan filter kategori/jenis ke kartu khusus di bagian atas daftar, dengan tombol hapus pencarian berukuran `size-12` (48×48 px).
   - Mempertahankan `useSay()`, `PreviewDrawer`, `ConfirmDialog`, paginasi, serta seluruh label/role untuk tes E2E.

3. [product-editor.tsx](file:///media/data/PROJECT/BakulanKu-ui-produk/apps/web/src/components/merchant/products/product-editor.tsx)
   - Memecah formulir tambah/ubah menjadi bagian-bagian berkartu yang terpisah jelas:
     1. Kartu **Jenis barang/layanan** (`KindChoice`)
     2. Kartu **Informasi & Foto Barang** (nama, barcode/QR + tombol Scan QR, foto, satuan dasar)
     3. Kartu **Harga & Stok** (status bahan baku, harga jual, catat stok, stok awal/minimum, grosir, durasi layanan, satuan tambahan)
     4. Kartu **Resep & bahan baku** (`RecipeSection`, saat ubah produk non-bahan)
   - Memperbarui kartu **Pratinjau di Katalog** di kolom kanan dengan `ProductThumbnail` agar langsung memvisualisasikan tampilan kartu katalog.
   - Mempertahankan `useSay()` untuk istilah laundry (`Layanan`/`layanan`) serta seluruh label dan perilaku simpan/validasi.

4. [product-detail-screen.tsx](file:///media/data/PROJECT/BakulanKu-ui-produk/apps/web/src/components/merchant/products/product-detail-screen.tsx)
   - Menggunakan `ProductThumbnail` pada kartu ringkasan produk agar produk tanpa foto tetap tampil rapi dengan inisial.

## Keputusan Desain

- **Kartu seragam di semua viewport**: Pola daftar kartu menggantikan tabel di layar lebar agar informasi utama (foto/inisial, nama, harga tebal, badge stok/nonaktif) terbaca cepat tanpa scroll horizontal.
- **Inisial non-`<img>` (`aria-hidden="true"`)**: Ubin inisial dirender sebagai `<span>` sehingga tidak menambah elemen `role="img"` dan tetap menjaga kontrak tes `produk-foto.spec.ts` (`getByRole('img')` hanya menghitung foto produk asli).
- **Token warna tetap**: Seluruh tampilan memakai token di `apps/web/src/app/globals.css` (`bg-card`, `bg-surface`, `bg-primary`, `text-primary-strong`, `bg-primary-soft`, `bg-success-soft`, `text-success-strong`, `bg-chip`, `border-border`) tanpa hex literal.
- **Target ketuk >= 48px**: Tombol hapus pencarian di bilah cari diperbesar dari `size-8` menjadi `size-12`; seluruh tombol, select, dan input memakai tinggi minimal 48px (`h-12` / `min-h-12`).

## Hal yang Perlu Dicek Reviewer

1. **Verifikasi build & tes**: Karena perubahan dilakukan tanpa menjalankan perintah terminal, mohon jalankan `pnpm typecheck`, `pnpm lint`, `pnpm build`, serta E2E (`produk.spec.ts`, `produk-foto.spec.ts`, `istilah-layanan.spec.ts`).
2. **Visual QA di 360px & desktop**: Pastikan kartu produk 1 kolom di 360–390px dan 2 kolom di `md+` tidak mengalami overflow, dan kartu nonaktif tetap memiliki kontras teks >= 4,5:1.
3. **Alur laundry (`useSay()`)**: Pastikan tidak ada kata `layanan` yang muncul di lapak non-laundry dan semua judul/tombol di lapak laundry tetap menggunakan `Layanan`/`layanan`.
