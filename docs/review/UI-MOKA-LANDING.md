# Ringkasan Perubahan UI Landing BakulanKu (Pola MokaPOS)

Tanggal: 26 Desember 2026  
Peran: BK-FE (Frontend)

## 1. Berkas yang Diubah

- [page.tsx](file:///media/data/PROJECT/BakulanKu-ui-landing/apps/web/src/app/page.tsx) — Tata ulang halaman beranda: hero lapang dengan badge kategori usaha (termasuk jasa laundry), satu tombol utama `Daftar Gratis` + tombol sekunder `Sudah punya toko? Masuk`, baris angka/manfaat (`Rp 0`, `14 hari`, `2 menit`, `3 lapak`), kartu masalah-solusi `rounded-3xl`, 3 langkah mulai, integrasi `FeatureShowcases` di seksi `#fitur` di atas 15 kartu/4 grup yang tetap dipertahankan, kartu harga `rounded-3xl`, serta penutup CTA `#daftar`.
- [feature-showcases.tsx](file:///media/data/PROJECT/BakulanKu-ui-landing/apps/web/src/components/landing/feature-showcases.tsx) — Komponen baru untuk 3 baris fitur berselang-seling (teks dan mockup antarmuka lapak):
  1. Pesanan online & konfirmasi harga final (`#BK-204`).
  2. Kasir & ringkasan buku kas (`Uang masuk`, `Uang keluar`, `Selisih bersih`).
  3. Ragam jenis usaha: kelontong & pasar, warung & kuliner, serta jasa laundry (durasi, jumlah potong, estimasi selesai) sesuai keputusan PO 26 Desember 2026.
- [market-illustration.tsx](file:///media/data/PROJECT/BakulanKu-ui-landing/apps/web/src/components/landing/market-illustration.tsx) — Penyesuaian bingkai kartu menjadi `rounded-3xl` dan tombol tab simulasi `min-h-12` (≥ 48px di semua viewport).
- [plan-comparison.tsx](file:///media/data/PROJECT/BakulanKu-ui-landing/apps/web/src/components/landing/plan-comparison.tsx) — Penyesuaian tabel perbandingan paket (`rounded-3xl`, `shadow-card`, jarak sel lebih lapang, dan efek hover baris yang halus).
- [landing.spec.ts](file:///media/data/PROJECT/BakulanKu-ui-landing/apps/web/e2e/landing.spec.ts) — Menghapus `/laundry/i` dari daftar larangan klaim pada `#fitur` karena jasa laundry kini merupakan fitur resmi per keputusan PO 26 Desember 2026 (larangan `/offline/i`, `/otomatis lewat/i`, `/transaksi tanpa internet/i` tetap dipertahankan).

## 2. Keputusan Desain & Kepatuhan Aturan

- **Pola tata letak MokaPOS dengan token BakulanKu**: Seluruh komponen hanya memakai token semantik di `apps/web/src/app/globals.css` (`bg-background`, `bg-card`, `bg-surface`, `bg-primary`, `text-primary-foreground`, `text-primary-strong`, `bg-primary-soft`, `bg-success-soft`, `text-success-strong`, `bg-chip`, `border-border`). Tidak ada kode warna hex di komponen.
- **Kontras & target sentuh**: Teks aksen di atas krem/putih menggunakan `text-primary-strong` (`#8F3F1E`) dan tombol utama menggunakan `bg-primary text-primary-foreground`. Semua tombol/tautan utama mempertahankan `min-h-12` / `min-h-14` (≥ 48px).
- **Kompatibilitas E2E**:
  - Urutan `h1, main h2` tetap sama persis dengan ekspektasi `landing.spec.ts`.
  - Di `#fitur`, judul baris `FeatureShowcases` memakai `<p>` (bukan `<h3>`/`<h4>`) dan daftar poinnya memakai `<div>` (bukan `<ul>`), sehingga pengecekan `h3`/`h4` (4 grup / 15 kartu) di `landing.spec.ts` dan pengukuran lebar `#fitur ul` di `halaman-lebar.spec.ts` tetap akurat.
  - Seksi `#daftar` dan `#tanya-jawab` mempertahankan lebar penuh `max-w-7xl` dan tata letak 2 kolom FAQ pada `lg+`.
- **Klaim jujur (Aturan 16)**: Tidak ada klaim transaksi offline atau QRIS otomatis lewat penyedia pembayaran.

## 3. Hal yang Perlu Dicek Reviewer

1. **Verifikasi build, lint, typecheck, dan E2E**: Karena perintah terminal tidak dijalankan pada sesi ini, reviewer/integrator perlu menjalankan `pnpm lint`, `pnpm typecheck`, `pnpm build`, serta `pnpm --filter @bakulanku/web test:e2e` untuk `landing.spec.ts` dan `halaman-lebar.spec.ts`.
2. **Pemeriksaan visual 360px & desktop**: Pastikan baris angka/manfaat 4 kolom (`STATS`), kartu mockup `FeatureShowcases` (terutama pada 360px), dan proporsi spasi antar-seksi nyaman dibaca tanpa horizontal overflow.
3. **Kesesuaian copy jasa laundry**: Pastikan penyebutan jasa laundry ("durasi, jumlah potong, estimasi selesai") di hero dan `FeatureShowcases` sudah sesuai dengan keputusan PO 26 Desember 2026.
