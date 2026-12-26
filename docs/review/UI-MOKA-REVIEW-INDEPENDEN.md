# Review Independen Perubahan UI "Restyle ala Moka"

Tanggal: 26 Desember 2026  
Peran: Reviewer Independen (read-only)  
Cakupan tinjauan:
- Aturan & token: `CLAUDE.md`, `docs/UI-UX-REMEDIATION-PLAN.md`, `apps/web/src/app/globals.css`
- Landing & E2E: `apps/web/src/app/page.tsx`, `apps/web/src/components/landing/*`, `apps/web/e2e/landing.spec.ts`
- Kasir (POS): `apps/web/src/components/merchant/pos/*`
- Produk: `apps/web/src/components/merchant/products/*`
- Pesanan: `apps/web/src/components/merchant/orders/*`
- Ringkasan pelaksana: `docs/review/UI-MOKA-LANDING.md`, `docs/review/UI-MOKA-KASIR.md`, `docs/review/UI-MOKA-PRODUK.md`

> Catatan: Review ini dilakukan secara *read-only* tanpa menjalankan perintah terminal (`lint`, `typecheck`, `build`, maupun `e2e`).

---

## Ringkasan Eksekutif

Secara keseluruhan, restyle ala Moka pada landing page, Kasir, Produk, dan Pesanan sudah mematuhi palet token semantik di `globals.css` (tanpa kode hex di komponen), menjaga kontras teks di atas krem dengan `text-primary-strong`, menjaga klaim produk jujur (Aturan 16), serta mempertahankan sapaan **"Anda"** dan pemetaan istilah laundry via `useSay()`.

Namun, pemeriksaan kritis menemukan **1 temuan Tinggi** (input pencarian tanpa label aksesibel di modal bill Kasir, serta tombol hapus pencarian `32×32 px` di Harga Hari Ini), **6 temuan Sedang** (target sentuh < 48px di header keranjang desktop & tabel harga harian, ketidaksesuaian `aria-label` vs teks terlihat pada tombol `Grid`/`Daftar`, tombol membungkus di layar `360px`, dan klik ganda pada baris tabel pesanan), serta **4 temuan Rendah** (komponen terlalu besar, duplikasi kode, dan kelas Tailwind yang mati/redundan).

---

## Daftar Temuan

### Tingkat Tinggi

#### 1. Input pencarian di `PosBillCatalogSheet` tidak memiliki `<label>` maupun `aria-label`
- **Berkas & baris:** `apps/web/src/components/merchant/pos/pos-bill-modals.tsx:446-455`
- **Tingkat:** Tinggi (Aksesibilitas — WCAG 1.3.1 / 4.1.2, gagal aturan `label` pada `axe-core`)
- **Bukti:**
  ```tsx
  <div className="relative">
    <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" />
    <input
      type="search"
      value={search}
      onChange={(e) => setSearch(e.target.value)}
      placeholder={say("Cari nama barang…")}
      className="h-12 w-full rounded-xl border border-border bg-surface/70 pr-12 pl-10 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
    />
  ```
  Berbeda dengan input pencarian di `pos-screen.tsx`, `product-list-screen.tsx`, `order-board.tsx`, dan `pos-history.tsx`, input ini hanya mengandalkan `placeholder` tanpa `<label htmlFor="...">` atau `aria-label`.
- **Saran perbaikan:** Tambahkan `id="bill-catalog-search"` dan `<label htmlFor="bill-catalog-search" className="sr-only">{say('Cari nama barang')}</label>` (atau `aria-label`).

#### 2. Tombol hapus pencarian di `DailyPricesScreen` berukuran `32×32 px` (`size-8`), di bawah batas minimum `48×48 px`
- **Berkas & baris:** `apps/web/src/components/merchant/products/daily-prices-screen.tsx:216-225`
- **Tingkat:** Tinggi (Kepatuhan aturan Definition of Done — target ketuk >= 48px di semua viewport termasuk ponsel `360px`)
- **Bukti:**
  ```tsx
  <button
    type="button"
    onClick={() => setSearch('')}
    aria-label="Hapus pencarian"
    className="absolute top-1/2 right-2 flex size-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg text-muted-foreground hover:bg-surface hover:text-foreground"
  >
    <X aria-hidden className="size-4" />
  </button>
  ```
  Di `product-list-screen.tsx` dan `pos-screen.tsx`, tombol serupa sudah dinaikkan menjadi `size-12` (`48×48 px`), tetapi di `daily-prices-screen.tsx` masih `size-8` (`32×32 px`).
- **Saran perbaikan:** Ubah `right-2` dan `size-8` menjadi `right-0` dan `size-12` (serta ubah `pr-10` pada `<input>` di baris 213 menjadi `pr-12` saat `search` terisi agar teks tidak tertutup tombol).

---

### Tingkat Sedang

#### 3. Ketidaksesuaian nama aksesibel (`aria-label`) dengan teks terlihat pada tombol tampilan `Grid` / `Daftar`
- **Berkas & baris:** `apps/web/src/components/merchant/pos/pos-screen.tsx:314-337`
- **Tingkat:** Sedang (Aksesibilitas — WCAG 2.5.3 *Label in Name*)
- **Bukti:**
  ```tsx
  <button
    type="button"
    role="radio"
    aria-checked={viewMode === 'grid'}
    aria-label="Tampilan kartu"
    onClick={() => setViewMode('grid')}
    ...
  >
    <LayoutGrid className="size-3.5" aria-hidden="true" />
    <span className="hidden sm:inline">Grid</span>
  </button>
  ```
  Hal yang sama terjadi pada tombol kedua (`aria-label="Tampilan daftar"` dengan teks terlihat `Daftar`). Pada layar `sm+`, pengguna melihat kata `"Grid"` tetapi `aria-label` menimpanya dengan `"Tampilan kartu"`.
- **Saran perbaikan:** Gunakan `aria-label="Tampilan grid"` / `"Tampilan daftar"` atau jadikan `<span className="sr-only sm:not-sr-only">Grid</span>` tanpa `aria-label` terpisah (atau samakan teks `Grid`/`Daftar` dengan `aria-label`).

#### 4. Tombol aksi kecil di header keranjang desktop `PosScreen` tidak memiliki tinggi minimum `48px`
- **Berkas & baris:** `apps/web/src/components/merchant/pos/pos-screen.tsx:661-683`
- **Tingkat:** Sedang (Kepatuhan aturan target sentuh >= 48px)
- **Bukti:**
  ```tsx
  <button
    type="button"
    onClick={() => setSelectedBillId(activeBill.id)}
    className="shrink-0 cursor-pointer font-bold text-primary-strong hover:underline"
  >
    Detail / Cetak
  </button>
  ```
  dan:
  ```tsx
  <button
    type="button"
    onClick={() => setLines([])}
    className="cursor-pointer font-bold text-muted-foreground transition-colors hover:text-destructive"
  >
    Kosongkan
  </button>
  ```
  Pada versi mobile (`pos-screen.tsx:1006`), tombol `"Detail / Cetak"` sudah memiliki `min-h-12`, sedangkan di panel desktop kedua tombol tersebut hanya setinggi teks (~16px).
- **Saran perbaikan:** Tambahkan `inline-flex min-h-12 items-center px-1` pada kedua tombol tersebut agar memenuhi standar `48px` (terutama pada perangkat layar sentuh/tablet besar `lg`).

#### 5. Input dan tombol langkah harga di tabel `DailyPricesScreen` (mode `wide`) berukuran < `48px`
- **Berkas & baris:** `apps/web/src/components/merchant/products/daily-prices-screen.tsx:268-292`
- **Tingkat:** Sedang (Kepatuhan aturan target sentuh >= 48px pada tablet/layar sentuh `wide`)
- **Bukti:**
  - Input harga (baris 274): `min-h-10` (`40px`).
  - Tombol langkah harga `-5rb`..`+5rb` (baris 289): `min-h-9` (`36px`).
  (Catatan: pada tampilan mobile `PriceMobileRow` di baris 65–95 sudah memakai `min-h-12 min-w-12`.)
- **Saran perbaikan:** Naikkan `min-h-10` menjadi `min-h-12` dan `min-h-9` menjadi `min-h-12 min-w-12` pada tampilan `wide`.

#### 6. Tombol `"Cetak struk"` dan `"Kirim struk WA"` berpotensi membungkus teks pada layar `360px`
- **Berkas & baris:** `apps/web/src/components/merchant/orders/order-detail.tsx:690-725`
- **Tingkat:** Sedang (Responsivitas layar `360–390px`)
- **Bukti:**
  ```tsx
  <div className="grid grid-cols-2 gap-2">
    <Button type="button" variant="outline" ... className="gap-1.5 text-sm">
      <Printer aria-hidden className="size-4" />
      Cetak struk
    </Button>
    <Button asChild variant="outline" className="gap-1.5 text-sm">
      ...
      <MessageCircle aria-hidden className="size-4 text-success-strong" />
      Kirim struk WA
    </Button>
  </div>
  ```
  Di layar `360px`, lebar dalam kartu (`p-5`) sekitar `288px`, sehingga tiap kolom `grid-cols-2` hanya ~`140px`. Karena `Button` varian `outline` mewarisi `px-5` (`40px` padding horizontal), ruang konten tinggal ~`100px`, yang terlalu sempit untuk ikon + `"Kirim struk WA"` sehingga teks membungkus ke dua baris.
- **Saran perbaikan:** Gunakan `grid-cols-1 min-[400px]:grid-cols-2` atau kurangi padding horizontal tombol menjadi `px-3`.

#### 7. Pemilih satuan di `PosBillCatalogSheet` tidak memiliki `role="group"` dan `aria-label`
- **Berkas & baris:** `apps/web/src/components/merchant/pos/pos-bill-modals.tsx:538-559`
- **Tingkat:** Sedang (Aksesibilitas)
- **Bukti:**
  ```tsx
  {units.length > 1 && (
    <div className="flex flex-wrap gap-1.5">
      {units.map((u) => {
        const selected = activeUnit.id === u.id;
        ...
        return (
          <button
            key={u.id}
            type="button"
            onClick={() => ...}
  ```
  Selain tidak memiliki `role="group"` dan `aria-label={`Pilih satuan ${product.name}`}`, tombol satuan ini juga tidak memiliki `aria-pressed={selected}` (berbeda dengan pemilih satuan di `pos-screen.tsx:403-412` dan `521-530` yang sudah memilikinya).
- **Saran perbaikan:** Tambahkan `role="group" aria-label={`Pilih satuan ${product.name}`}` pada pembungkus dan `aria-pressed={selected}` pada setiap tombol satuan.

#### 8. Klik tombol nama pembeli di `OrderRow` memicu `onPreview(order)` dua kali (event bubbling)
- **Berkas & baris:** `apps/web/src/components/merchant/orders/order-board.tsx:329-335`
- **Tingkat:** Sedang (Kualitas kode / perilaku event)
- **Bukti:**
  ```tsx
  <tr onClick={() => onPreview(order)} className="cursor-pointer transition-colors hover:bg-surface/80">
    <td className="px-4 py-3">
      <button
        type="button"
        onClick={() => onPreview(order)}
  ```
  Karena `<button>` tidak memanggil `event.stopPropagation()`, klik pada tombol tersebut langsung merambat ke `<tr onClick>` dan menjalankan `onPreview(order)` dua kali berturut-turut.
- **Saran perbaikan:** Tambahkan `event.stopPropagation()` pada `onClick` di `<button>`, atau hapus `onClick` pada `<button>` jika klik baris `<tr>` yang menangani pratinjau (sambil menjaga akses keyboard pada `<button>`).

---

### Tingkat Rendah

#### 9. Duplikasi komponen `IconTip` antara `order-board.tsx` dan `pos-history.tsx`
- **Berkas & baris:** `apps/web/src/components/merchant/orders/order-board.tsx:86-117` dan `apps/web/src/components/merchant/pos/pos-history.tsx:69-100`
- **Tingkat:** Rendah (Kualitas kode — duplikasi)
- **Bukti:** Definisi `function IconTip({ label, children }: ...)` disalin identik di kedua berkas (masing-masing 32 baris).
- **Saran perbaikan:** Ekstrak `IconTip` menjadi satu komponen bersama di `apps/web/src/components/ui/` atau `apps/web/src/components/merchant/`.

#### 10. Duplikasi logika validasi `parsedPieceCount` dan inisial produk
- **Berkas & baris:**
  - `parsedPieceCount`: `apps/web/src/components/merchant/pos/pos-checkout.tsx:54-59`, `apps/web/src/components/merchant/pos/pos-bill-modals.tsx:338-342`, dan `apps/web/src/components/merchant/orders/confirm-form.tsx:101-106`.
  - `productInitials` vs `getProductInitials`: `apps/web/src/components/merchant/pos/pos-screen.tsx:41-48` menduplikasi `apps/web/src/components/merchant/products/product-thumbnail.tsx:5-10`.
- **Tingkat:** Rendah (Kualitas kode — duplikasi)
- **Saran perbaikan:** Gunakan helper tunggal untuk parsing `itemPieceCount` (misalnya di `packages/shared` atau `lib/laundry`) dan pakai `getProductInitials` / `ProductThumbnail` dari `product-thumbnail.tsx` di `pos-screen.tsx`.

#### 11. Kelas Tailwind yang mati / redundan
- **Berkas & baris:**
  - `apps/web/src/components/merchant/orders/confirm-form.tsx:148`: `lg:static lg:sticky lg:top-6` — `lg:static` langsung ditimpa oleh `lg:sticky` pada elemen yang sama.
  - `apps/web/src/components/merchant/products/product-editor.tsx:748`: `className={editing ? 'grid grid-cols-2 gap-2.5' : 'grid grid-cols-2 gap-2.5'}` — kedua cabang ternary identik.
  - `apps/web/src/components/merchant/pos/pos-screen.tsx:197, 595`: `lg:col-span-8 xl:col-span-8` dan `lg:col-span-4 xl:col-span-4` — kelas `xl:` mengulang nilai `lg:`.
- **Tingkat:** Rendah (Kualitas kode)
- **Saran perbaikan:** Hapus `lg:static`, sederhanakan ternary menjadi string statis `'grid grid-cols-2 gap-2.5'`, dan hapus kelas `xl:col-span-*` yang redundan.

#### 12. Ukuran berkas komponen terlalu besar dan sulit dipelihara
- **Berkas & baris:**
  - `apps/web/src/components/merchant/pos/pos-screen.tsx` (1.229 baris)
  - `apps/web/src/components/merchant/orders/order-detail.tsx` (874 baris)
  - `apps/web/src/components/merchant/orders/order-board.tsx` (826 baris)
  - `apps/web/src/components/merchant/products/product-editor.tsx` (798 baris)
- **Tingkat:** Rendah (Kualitas kode — keterbacaan & modularitas)
- **Bukti:** `pos-screen.tsx` menggabungkan jam toko, tampilan grid & daftar katalog, panel keranjang desktop, switcher bill mobile/desktop, serta bilah keranjang lengket mobile dalam satu berkas.
- **Saran perbaikan:** Pecah sub-bagian utama menjadi sub-komponen terpisah (misal `PosCatalogGrid`, `PosCartSidebar`, `PosMobileCartBar`, `OrderProgressStepper`, `OrderHistoryCard`) pada PR pembersihan terpisah.

---

## Daftar Hal yang Diperiksa dan Lolos

1. **Kepatuhan token warna & tidak ada kode hex di komponen:**
   - Seluruh komponen yang ditinjau (`page.tsx`, `landing/*`, `pos/*`, `products/*`, `orders/*`) hanya memakai token semantik dari `apps/web/src/app/globals.css` (`bg-background`, `bg-card`, `bg-surface`, `bg-primary`, `text-primary-strong`, `bg-primary-soft`, `bg-success-soft`, `text-success-strong`, `bg-chip`, `border-border`). Satu-satunya penggunaan warna cetak adalah `print:text-black` di `pos-receipt.tsx` untuk `@media print`.
2. **Kontras teks di atas latar krem/putih:**
   - Teks aksen pada seluruh komponen yang ditinjau konsisten memakai `text-primary-strong` (`#8F3F1E`) dan `text-success-strong` (`#3F4A26`), tidak ada teks aksen yang memakai `text-primary` (`#B5562E`) di atas krem.
3. **Klaim jujur (Aturan 16) & keputusan PO 26 Des 2026 (Laundry):**
   - `page.tsx`, `feature-showcases.tsx`, `market-illustration.tsx`, `plan-comparison.tsx`, dan `landing.spec.ts` tidak mengklaim transaksi offline maupun QRIS otomatis lewat penyedia pembayaran (secara eksplisit menyebut *"QRIS milik Anda"* dan *"dengan bukti bayar yang Anda cek"*).
   - Penyebutan jasa laundry (*durasi, jumlah potong, estimasi selesai*) sesuai keputusan PO 26 Des 2026, dan `landing.spec.ts` tetap menjaga larangan klaim `/offline/i`, `/otomatis lewat/i`, dan `/transaksi tanpa internet/i`.
4. **Bahasa Indonesia & sapaan "Anda":**
   - Seluruh teks antarmuka pada berkas yang ditinjau memakai Bahasa Indonesia sehari-hari dan sapaan **"Anda"** (tidak ditemukan sapaan "kamu").
5. **Perilaku bisnis, kunci idempotensi, dan `useSay()` / `wordsFor()`:**
   - Pengelolaan `newIdempotencyKey()` pada `pos-screen.tsx`, `pos-checkout.tsx`, `pos-bill-detail.tsx`, `pos-bill-modals.tsx`, dan `shift-card.tsx` tetap utuh.
   - Aturan rokok (`hasTobacco`, kategori rokok hanya kasir), cetak struk & tag laundry, serta pemetaan kata `"barang"` → `"layanan"` / `"Produk"` → `"Layanan"` lewat `useSay()` di `product-list-screen.tsx`, `product-editor.tsx`, `product-detail-screen.tsx`, `pos-screen.tsx`, `pos-checkout.tsx`, `pos-bill-modals.tsx`, `order-detail.tsx`, dan `confirm-form.tsx` tetap terjaga.
6. **Hierarki heading pada landing page:**
   - `FeatureShowcases` memakai `<p>` untuk judul fitur dan `<div>` untuk daftar poin sehingga urutan `h1 → h2` dan pengecekan `h3`/`h4` pada `landing.spec.ts` tetap valid tanpa loncatan tingkat heading.

---

## Tindak lanjut integrator (26 Des 2026, branch `fix/ui-moka-review`)

Semua temuan dicocokkan dengan kode lebih dulu. Nomor baris di laporan agak bergeser, tetapi isi temuan 1 sampai 8 dan 11 terbukti benar dan sudah diperbaiki:

- 1: input cari di sheet katalog bill diberi `aria-label`.
- 2: tombol hapus pencarian di Harga hari ini menjadi 48px (tes baru di `harga-harian.spec.ts`, merah dulu pada kode lama: tinggi 32).
- 3: tombol Grid/Daftar memakai teks terlihat sebagai nama (`sr-only sm:not-sr-only`), `aria-label` dibuang.
- 4: "Detail / Cetak" dan "Kosongkan" di panel keranjang desktop min-h-12.
- 5: input harga dan tombol langkah di tabel lebar naik ke 48px.
- 6: tombol Cetak struk / Kirim struk WA satu kolom di bawah 400px.
- 7: pemilih satuan di sheet katalog bill diberi `role="group"`, `aria-label`, dan `aria-pressed`.
- 8: klik nama pembeli di baris tabel tidak lagi memicu pratinjau dua kali (`stopPropagation`).
- 11: kelas mati dihapus (`lg:static`, ternary kembar, `xl:col-span-*`).

Ditunda ke PR pembersihan terpisah (tanpa perubahan perilaku): 9 (komponen `IconTip` ganda), 10 (parser `parsedPieceCount` dan inisial produk ganda), 12 (memecah berkas besar).
