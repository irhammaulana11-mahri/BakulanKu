# Desain Dukungan UMKM Laundry — Ringan + Durasi Otomatis + Tag Keranjang

Tanggal: 25 Desember 2026  
Status: **Disetujui arah Opsi A (25 Des 2026)**; rencana kerja di `docs/superpowers/plans/2026-12-25-umkm-laundry.md`.  
Branch kerja: `feat/umkm-laundry` (migrasi DB dan implementasi baru dijalankan setelah PO menyetujui rencana).

---

## 1. Latar Belakang & Tujuan

UMKM laundry (kiloan dan satuan) pada dasarnya sudah cocok dengan alur inti BakulanKu: terima cucian, timbang berat (`DECIMAL(10,3)`), kirim total harga final, kabari pelanggan via WhatsApp beserta kode ambil saat cucian siap, cetak struk thermal 58mm/80mm, catat bon pelanggan, serta pembukuan kas dan untung rugi.

Namun ada 4 celah kecil yang membuat pengoperasian harian laundry terasa kurang pas bila memakai pengaturan lapak dagangan biasa:
1. Belum ada jenis usaha khusus **Jasa laundry** sehingga istilah *"Barang"* masih muncul di mana-mana.
2. Belum ada **durasi layanan otomatis** (misal *Express 6 jam*, *Kilat 1 hari / 24 jam*, *Reguler 3 hari / 72 jam*) untuk menghitung otomatis perkiraan waktu selesai (`waktu_ambil`).
3. Belum ada kolom khusus **jumlah potong pakaian** (misal `14 potong`) pada pesanan/struk untuk membantu mencegah cucian tertukar.
4. Belum ada **cetak label/tag keranjang cucian** yang ringkas dan mudah dibaca di keranjang cucian.

**Tujuan:** Menambahkan dukungan UMKM laundry secara ringan di atas alur BakulanKu yang sudah ada—tanpa mengubah mesin status pesanan, tanpa mengganggu lapak kelontong/F&B, dan tetap mendukung printer thermal Bluetooth 58mm/80mm maupun cetak browser.

---

## 2. Goals, Non-Goals, dan Anti-Goals

### Goals
1. Menambah jenis usaha `jasa_laundry` (*Jasa laundry*) pada enum `jenis_dagangan` dan `GOODS_CATEGORIES`.
2. Menambah kolom opsional `estimasi_jam` (`serviceDurationHours`, `integer`, 1–720 jam) pada tabel `produk` dengan preset cepat di form produk/layanan (*Express 6 jam*, *Kilat 1 hari / 24 jam*, *Reguler 3 hari / 72 jam*, atau jam bebas).
3. Menghitung otomatis `waktu_ambil` (`pickupAt` = `waktu sekarang + max(estimasi_jam)` dari seluruh layanan dalam pesanan) saat transaksi Kasir, *open bill*, atau penerimaan pesanan online apabila `pickupAt` belum diisi secara eksplisit; tetap dapat diubah manual bila diperlukan.
4. Menambah kolom opsional `jumlah_potong` (`itemPieceCount`, `integer`, 1–9999) pada tabel `pesanan` (dapat diisi saat transaksi Kasir, *open bill*, maupun konfirmasi pesanan online; tampil di detail pesanan, struk thermal, dan tag keranjang).
5. Menyediakan tombol **Cetak Tag Keranjang** pada detail pesanan, *open bill*, dan struk kasir (mendukung printer thermal Bluetooth 58mm/80mm dan cetak browser) yang menampilkan **kode pesanan besar**, **nama pelanggan**, **jumlah potong**, **daftar layanan & kuantitas**, dan **estimasi selesai**.
6. Menyesuaikan istilah ringan (*Layanan* selain *Barang*) khusus untuk lapak berjenis `jasa_laundry`.

### Non-Goals
- Sub-status proses cucian terpisah (*Dicuci / Dikeringkan / Disetrika*).
- Tabel sub-varian durasi per layanan (layanan Reguler dan Express dicatat sebagai layanan terpisah agar kasir cukup memilih sekali dan harga jelas).
- Perubahan alur pembayaran, buku kas, autentikasi/session, atau aturan paket.

### Anti-Goals
- Jangan menambah langkah wajib baru bagi toko kelontong, pasar, atau F&B.
- Jangan memblokir pesanan atau transaksi Kasir bila `estimasi_jam` atau `jumlah_potong` tidak diisi (keduanya bersifat opsional).
- Jangan membuat tabel baru atau melonggarkan kebijakan RLS.

---

## 3. Pendekatan yang Dipilih & Keputusan Desain

### Pendekatan: Opsi A — Tambahan Kolom Ringan + Preset Durasi + Cetak Tag Thermal
Dipilih karena migrasi DB minimal (1 nilai enum + 2 kolom opsional di tabel ber-RLS eksisting), tidak menyentuh mesin status pesanan, memanfaatkan kolom `waktu_ambil` dan infrastruktur `printer.ts` yang sudah ada, serta berisiko regresi rendah.

### 3.1 Perubahan Skema Database (Migrasi `0071_umkm_laundry.sql`)
1. **Enum `jenis_dagangan`:**
   - `ALTER TYPE jenis_dagangan ADD VALUE IF NOT EXISTS 'jasa_laundry';`
2. **Tabel `produk`:**
   - Tambah kolom `estimasi_jam integer` (`serviceDurationHours`, nullable).
   - Constraint:
     - `CHECK (estimasi_jam IS NULL OR estimasi_jam BETWEEN 1 AND 720)` (maksimal 30 hari).
     - `CHECK (NOT bahan_baku OR estimasi_jam IS NULL)` (bahan baku seperti deterjen/pewangi tidak memiliki durasi layanan).
3. **Tabel `pesanan`:**
   - Tambah kolom `jumlah_potong integer` (`itemPieceCount`, nullable).
   - Constraint:
     - `CHECK (jumlah_potong IS NULL OR jumlah_potong BETWEEN 1 AND 9999)`.
4. **Keamanan & RLS:**
   - Tidak ada tabel baru; kedua kolom berada pada tabel `produk` dan `pesanan` yang sudah memiliki RLS dan policy berbasis `toko_id`.

### 3.2 Logika Perhitungan Durasi & `pickupAt` (`packages/shared`)
- Fungsi murni `estimateReadyAt(baseTime: Date, durationHours: readonly (number | null | undefined)[]): Date | null`:
  - Mengambil durasi terbesar (`Math.max`) dari item yang memiliki `durationHours` positif (`>= 1`).
  - Jika tidak ada item yang memiliki durasi, mengembalikan `null`.
  - Jika ada, mengembalikan `new Date(baseTime.getTime() + maxHours * 3_600_000)`.
- Preset UI di `LAUNDRY_DURATION_PRESETS`:
  - `Express (6 jam)` → `6`
  - `Kilat (1 hari)` → `24`
  - `Reguler (2 hari)` → `48`
  - `Reguler (3 hari)` → `72`
- Aturan pengisian `pickupAt` di API:
  - Jika pemanggil (pembeli/kasir) mengirim `pickupAt` eksplisit, nilai tersebut dipertahankan.
  - Jika `pickupAt` kosong/tidak dikirim saat membuat penjualan Kasir, *open bill*, atau menerima/mengonfirmasi pesanan online, server menghitung `estimateReadyAt(now, itemDurations)` dari daftar layanan di pesanan tersebut dan menyimpannya ke `pesanan.waktu_ambil`.

### 3.3 Cetak Label / Tag Keranjang Cucian (`apps/web`)
- Fungsi formatter di `apps/web/src/lib/merchant/printer.ts` (`formatLaundryTag` & `printLaundryTag`) menghasilkan layout ringkas 58mm/80mm untuk printer thermal Bluetooth, ditambah komponen cetak browser `LaundryTagPrint` (untuk perangkat tanpa printer Bluetooth).
- Konten tag keranjang:
  1. Nama toko & waktu masuk (`WIB`)
  2. **Kode Pesanan (`BK-XXXXXX` / `#nomor`) berukuran besar & tegas**
  3. **Nama pelanggan** (+ nomor HP bila ada)
  4. **Jumlah potong** (bila diisi, mis. `14 potong`)
  5. **Daftar layanan & kuantitas/berat** (tanpa perlu menonjolkan harga)
  6. **Estimasi selesai** (dari `pickupAt`, format WIB) dan **catatan pesanan** (bila ada)

### 3.4 Aturan Paket & Klaim Jujur
- Tersedia untuk semua paket (Pemula, Pedagang, Juragan) karena hanya memperluas jenis usaha, produk, dan pesanan yang sudah ada.
- Mengikuti aturan 16 `AGENTS.md`, dukungan laundry tidak boleh diklaim sebagai fitur aktif di halaman landing, bantuan, atau syarat layanan sebelum seluruh implementasi selesai, direview silang, dan lulus gerbang lokal (`scripts/check-local.sh --record`).
