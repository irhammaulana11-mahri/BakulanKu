# Ringkasan Perubahan UI Polish (Tahap 1–3)

Branch: `feat/ui-polish-tahap1` (berdasarkan `main`)  
Tanggal: 27 Desember 2026  
Pembuat: Antigravity (`BK-FE`)  
Ruang lingkup: Penyeragaman tampilan & kontrol UI (`apps/web` saja; tanpa perubahan API, kontrak OpenAPI, skema DB, atau auth).

---

## 1. Ringkasan Perubahan

### Tahap 1 (`801c03f`)
- **Hero Landing Opsi B2 (`apps/web/src/app/page.tsx`):**
  - Mengganti badge tunggal di atas `<h1>` menjadi 4 pill kategori (`Kelontong`, `Sayur & Pasar`, `Kuliner`, `Jasa Laundry`) dan menyesuaikan proporsi *Asymmetric Split* (`lg:col-span-5` teks/CTA/cari + `lg:col-span-7` ilustrasi) dengan jarak vertikal lebih ringkas (`py-8 md:py-14 lg:py-16`).
- **Standarisasi Filter Chip & Tab:**
  - *Underline Tab Rail* (Opsi 1) di `apps/web/src/components/merchant/products/product-list-filters.tsx` (rail kategori di bawah toolbar cari) dan `apps/web/src/components/buyer/store-front-tabs.tsx`.
  - *Soft-Tinted Borderless* (Opsi 2) pada chip kategori toko publik di `apps/web/src/components/buyer/store-front-catalog.tsx`.
  - *Segmented Track Control* (Opsi 3) pada `apps/web/src/components/admin/tabs.tsx` (dipakai papan pesanan & admin) serta `apps/web/src/components/merchant/pos/pos-tabs.tsx`.
  - *Compact Rounded-Square* (Opsi 4) pada chip kategori Kasir di `apps/web/src/components/merchant/pos/pos-catalog-toolbar.tsx`.
- **Header Kasir, Joined Segmented Quick-Add & Order Detail Pelanggan:**
  - `apps/web/src/components/merchant/pos/pos-screen.tsx`: memindahkan `PosTabs` (`Kasir | Histori Transaksi`) ke sisi kanan `PageHeader` bersama jam toko.
  - `apps/web/src/components/buyer/product-card.tsx` & `apps/web/src/components/merchant/pos/pos-product-card.tsx`: menyatukan 3 tombol cepat timbangan (`+¼ | +½ | +1 kg`) ke dalam satu *joined segmented strip* (`divide-x`).
  - `apps/web/src/components/buyer/order-status-view.tsx`: menambahkan *progress stepper* 4 tahap di bawah header pesanan pelanggan.

### Tahap 2 (`e188550`)
- `apps/web/src/components/merchant/cash/cash-subnav.tsx`: menyeragamkan sub-navigasi Kas & Laporan ke *Underline Tab Rail*.
- `apps/web/src/components/merchant/team/team-screen.tsx`: menyeragamkan tab Tim (`Hari ini | Rekap bulan | Pekerja | Gaji`) ke *Underline Tab Rail*.
- `apps/web/src/components/merchant/dashboard/dashboard-screen.tsx`: menambahkan *Quick Actions Strip* (`Buka Kasir`, `Cek Pesanan`, `Harga Hari Ini`, `Ambil Pesanan`) di bawah kartu KPI.

### Tahap 3
- `apps/web/src/components/merchant/profile/profile-mobile-tabs.tsx`: menyeragamkan tab profil mobile ke *Segmented Track Control*.
- `apps/web/src/components/merchant/stock-report/stock-report-screen.tsx`: menaikkan ukuran tombol hapus pencarian (`#stock-report-search`) dari `32×32 px` (`size-8`) menjadi `48×48 px` (`size-12`).
- `apps/web/src/components/merchant/team/my-attendance.tsx`: memperjelas kartu **Absen hari ini** dengan jam waktu lapak (*live clock* per zona waktu toko), badge status, serta tombol penuh `Masuk` / `Pulang`.

---

## 2. Hasil Verifikasi

Semua pemeriksaan berikut dijalankan **setelah edit terakhir** pada `feat/ui-polish-tahap1`:

- `pnpm --filter @bakulanku/web typecheck` — **lulus** (`✓ Types generated successfully`)
- `pnpm lint` (`eslint . --max-warnings 0`) — **lulus** (0 error, 0 warning)
- `pnpm --filter @bakulanku/web test` — **lulus** (60/60 berkas tes; 519 passed, 1 skipped, termasuk `no-hex-in-components.test.ts`)
- `pnpm --filter @bakulanku/web build` — **lulus** (56/56 halaman statis)
- Playwright E2E terarah (`e2e/landing.spec.ts`, `e2e/toko-publik.spec.ts`, `e2e/pesanan-status.spec.ts`, `e2e/produk.spec.ts`, `e2e/kasir.spec.ts`, `e2e/pesanan.spec.ts`, `e2e/tim.spec.ts`, viewport `360px` & cek a11y): **77 passed, 1 skipped** (0 gagal).

---

## 3. Hal yang Perlu Dicek Reviewer (Claude Code)

1. Kepatuhan token semantik di `apps/web/src/app/globals.css` (tanpa hex literal) dan sapaan **"Anda"** di seluruh teks baru.
2. Target ketuk minimum `48×48 px` (`min-h-12` / `size-12`) serta tampilan tanpa *horizontal overflow* di `360px` dan tablet `768px`.
3. Periksa `git diff main...HEAD` untuk memastikan tidak ada perubahan di luar ruang lingkup UI (`apps/web`).

---

## 4. Tindak Lanjut Review (`ce8c84b`)

Seluruh temuan pada `docs/review/UI-POLISH-TAHAP1-3-REVIEW.md` telah ditindaklanjuti setelah rebase ke `main`:

1. **Stepper pesanan jujur (`lib/buyer/order-status.ts`, `components/buyer/order-status-view.tsx`, `test/buyer-order-stage.test.ts`):**
   - `menunggu_bayar` dan `bayar_saat_ambil` tetap berada di tahap 0 (*Pesanan Masuk*) dengan keterangan `Menunggu pembayaran` / `Menunggu disiapkan`.
   - Diekstrak ke komponen `BuyerOrderProgress` dengan `aria-current="step"` pada tahap aktif, tanpa IIFE di JSX, dan teks pembatalan diringkas agar tidak berulang.
2. **Label zona waktu dinamis (`components/merchant/team/my-attendance.tsx`):**
   - Menghapus `WIB` statis dan memakai `timeZoneName: 'short'` pada `Intl.DateTimeFormat('id-ID', ...)` sesuai `data.timeZone`.
3. **Penyelesaian 3 konflik rebase ke `main`:**
   - Hero dipindahkan ke `components/landing/landing-hero.tsx` (4 pil kategori diseragamkan gayanya sebagai penanda non-interaktif).
   - Quick Actions dashboard dipisahkan ke `components/merchant/dashboard/dashboard-quick-actions.tsx` dan tiap tombol dijaga izin masing-masing (`kasir.transaksi`, `pesanan.lihat`, `produk.ubah`, `pesanan.proses`).
   - Target sentuh tombol hapus cari (`pr-12`, `size-12`) dipindahkan ke `components/merchant/stock-report/stock-report-toolbar.tsx`.
4. **Rail kategori produk (`components/merchant/products/product-list-filters.tsx`):**
   - Menggunakan `role="radiogroup"` / `role="radio"` / `aria-checked` dan ditampilkan di `sm+` sementara dropdown tetap aktif di mobile.
