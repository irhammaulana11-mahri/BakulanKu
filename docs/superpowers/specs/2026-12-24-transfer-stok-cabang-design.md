# Desain Tahap 2 (RSP-2) — Transfer & Ringkasan Stok Antar Cabang

Tanggal: 24 Desember 2026  
Status: **Disetujui PO (24 Des 2026)** — direvisi mengikuti audit kode & RLS (`toko.parent_id`, `SECURITY DEFINER`, `limitsFor`).  
Urutan eksekusi: Dikerjakan setelah **RSP-3A**, **RSP-3B**, dan **RSP-3C** selesai (mengikuti aturan 1 PR kontrak pada satu waktu).  
Paket: **Juragan** (ditegakkan lewat batas `stalls` pada `limitsFor`, bukan `canUse('multi_store')`).

---

## 1. Latar Belakang & Tujuan

Pedagang yang mengelola lebih dari satu lapak (kelontong maupun F&B/warung makan) sering melakukan kulakan besar di satu lapak utama/dapur pusat lalu membagikan sebagian barang atau bahan baku ke cabang lain. Saat ini setiap cabang di BakulanKu terisolasi ketat per `toko_id` (PostgreSQL RLS), sehingga pemindahan stok harus dicatat manual dua kali dan rawan selisih jumlah maupun HPP.

**Tujuan:**
1. Memungkinkan pemilik memindahkan stok barang/bahan baku dari satu cabang ke cabang lain dalam **satu transaksi atomik**, lengkap dengan perpindahan nilai HPP rata-rata tertimbang.
2. Menyediakan **Ringkasan Stok Semua Cabang** khusus pemilik paket Juragan agar mudah memantau stok di tiap cabang dari satu halaman.

---

## 2. Goals, Non-Goals, dan Anti-Goals

### Goals
1. Pemilik paket Juragan (memiliki ≥ 2 lapak aktif dalam satu hierarki `toko.parent_id`) dapat membuat **Transfer Stok Antar Lapak** (Lapak Asal → Lapak Tujuan) berisi 1 atau lebih barang.
2. Mutasi `keluar` di Lapak Asal dan mutasi `masuk` di Lapak Tujuan terjadi secara **atomik dalam satu transaksi database** melalui fungsi PostgreSQL `SECURITY DEFINER` yang memverifikasi kepemilikan yang sama.
3. Nilai HPP rata-rata tertimbang dari Lapak Asal otomatis terbawa ke Lapak Tujuan (tanpa menyentuh buku kas).
4. Pemilik memilih/memetakan produk tujuan secara eksplisit (dengan **saran otomatis** jika nama & satuan dasar sama persis), atau menyalin produk baru ke Lapak Tujuan sambil memilih kategori tujuan.
5. Halaman **Ringkasan Stok Semua Cabang** menampilkan stok per cabang dengan filter pencarian, kategori, dan stok menipis/habis.
6. Seluruh transfer dan pembatalannya tercatat di `audit_log`.

### Non-Goals
- **Master katalog/SKU tunggal lintas cabang** (produk tiap lapak tetap berdiri sendiri).
- **Transfer 2 langkah (*Dikirim → Diterima*)** — ditunda ke fase lanjutan bila dibutuhkan.
- **Transfer antar pemilik/akun berbeda** atau **penagihan/arus kas internal antar cabang**.

### Anti-Goals
- **Jangan mengubah kebijakan RLS tabel eksisting menjadi longgar** — tetap jaga isolasi 1 `toko_id` per transaksi biasa, dan isolasi transaksi lintas 2 lapak hanya di dalam fungsi `SECURITY DEFINER` yang teraudit ketat.
- **Jangan mengandalkan pencocokan otomatis murni dari nama** yang rapuh terhadap typo (*"Gula 1 kg"* vs *"Gula pasir 1kg"*).
- **Jangan membuka data stok cabang lain ke karyawan cabang** — khusus **pemilik**.

---

## 3. Keputusan Desain (Disetujui PO 24 Des 2026)

1. **Transaksi lintas 2 lapak via `SECURITY DEFINER`:**
   - Memakai fungsi PostgreSQL `SECURITY DEFINER` (selaras dengan pola `terima_otomatis_pesanan`) agar pengurangan stok di Lapak Asal dan penambahan stok di Lapak Tujuan 100% atomik tanpa melonggarkan policy RLS tabel `stok_mutasi`/`produk_stok`.
   - Di dalam fungsi, wajib verifikasi bahwa:
     - `dari_toko_id <> ke_toko_id`,
     - Keduanya berada dalam satu grup induk yang sama (`coalesce(parent_id, id)` identik), dan
     - Pengguna pemanggil adalah anggota aktif berperan `pemilik` di **kedua** lapak tersebut, serta paket memenuhi batas `stalls > 1` di `limitsFor`.
2. **Transfer langsung 1 langkah (`selesai`):**
   - Begitu pemilik mengonfirmasi transfer, stok asal berkurang dan stok tujuan bertambah seketika. Pembatalan tersedia lewat fungsi `SECURITY DEFINER` pembalik (bila stok tujuan masih mencukupi) + tercatat di `audit_log`.
3. **Pencocokan barang manual + saran otomatis:**
   - Pemilik memilih produk asal lalu memilih produk tujuan (sistem memberi saran otomatis jika ada produk di Lapak Tujuan dengan nama & satuan dasar sama persis).
   - Jika produk belum ada di Lapak Tujuan, tersedia aksi **"Salin ke Lapak Tujuan"** yang **mewajibkan pemilik memilih `kategori_id` milik Lapak Tujuan** (karena kategori bersifat per lapak dan status `tembakau` mengikuti kategori).
4. **Stok asal tidak boleh kurang:**
   - Berbeda dengan penjualan Kasir/resep (RSP-1) yang membolehkan stok minus agar kasir tidak terhenti, **transfer fisik menolak jumlah melebihi stok asal** agar catatan gudang antar cabang tetap akurat.

---

## 4. Rancangan Detail

### 4.1 Perubahan Skema Database
1. **Tabel baru `transfer_stok` (`stock_transfers`):**
   - `id uuid PRIMARY KEY`
   - `induk_toko_id uuid NOT NULL REFERENCES toko(id)` (ID lapak utama: `coalesce(toko.parent_id, toko.id)` — untuk kepemilikan grup & kebijakan RLS tanpa menambah kolom `pemilik_id`)
   - `dari_toko_id uuid NOT NULL REFERENCES toko(id)`
   - `ke_toko_id uuid NOT NULL REFERENCES toko(id)`
   - `nomor integer NOT NULL` (nomor urut per `induk_toko_id`)
   - `catatan text`
   - `status text NOT NULL DEFAULT 'selesai'` (`selesai` | `dibatalkan`)
   - `dibuat_oleh uuid NOT NULL REFERENCES pengguna(id)`
   - `dibatalkan_pada timestamptz`
   - `dibatalkan_oleh uuid REFERENCES pengguna(id)`
   - `alasan_batal text`
   - `idempotency_key text`
   - `dibuat_pada timestamptz NOT NULL DEFAULT now()`
   - Constraint: `CHECK (dari_toko_id <> ke_toko_id)`, `UNIQUE (dari_toko_id, idempotency_key)`.
   - **RLS & isolasi:** RLS aktif pada `transfer_stok` dan `transfer_stok_item`; policy `SELECT` mengizinkan akses bila `app_store_id()` sama dengan `dari_toko_id`, `ke_toko_id`, atau `induk_toko_id` (plus verifikasi peran pemilik di API). Operasi tulis (`INSERT`/`UPDATE`) hanya dilakukan lewat fungsi `SECURITY DEFINER` transfer.
2. **Tabel baru `transfer_stok_item` (`stock_transfer_items`):**
   - `id uuid PRIMARY KEY`
   - `transfer_id uuid NOT NULL REFERENCES transfer_stok(id)`
   - `dari_toko_id uuid NOT NULL`
   - `ke_toko_id uuid NOT NULL`
   - `dari_produk_id uuid NOT NULL` (FK gabungan `(dari_produk_id, dari_toko_id)` → `produk(id, toko_id)`)
   - `ke_produk_id uuid NOT NULL` (FK gabungan `(ke_produk_id, ke_toko_id)` → `produk(id, toko_id)`)
   - `jumlah numeric(12,3) NOT NULL CHECK (jumlah > 0)` (dalam satuan dasar yang sama)
   - `nilai_hpp bigint NOT NULL DEFAULT 0` (snapshot HPP total yang dipindahkan)
3. **Tabel `stok_mutasi` (`stock_movements`):**
   - Tambah kolom opsional `transfer_id uuid REFERENCES transfer_stok(id)`.
   - Jenis mutasi tetap memakai enum yang sudah ada: `keluar` di Lapak Asal (`jumlah < 0`, `nilai = -nilai_hpp`) dan `masuk` di Lapak Tujuan (`jumlah > 0`, `nilai = +nilai_hpp`).

### 4.2 Validasi & Aturan Bisnis
- Kedua produk (`dari_produk_id` dan `ke_produk_id`) wajib:
  - Memiliki **satuan dasar (`satuan`) yang sama**,
  - `lacak_stok = true` (bukan menu komposit ber-resep, karena menu resep memiliki `lacak_stok = false`),
  - Jika non-`timbang`, `jumlah` wajib bilangan bulat.
- Buku kas (`kas`) **tidak disentuh** karena tidak ada arus uang eksternal.
- Pembatalan transfer mencatat mutasi pembalik (`masuk` di Lapak Asal, `keluar` di Lapak Tujuan) dalam 1 transaksi `SECURITY DEFINER` + entri `audit_log`.

### 4.3 Antarmuka (Web — Mobile, Tablet, Desktop)
1. **Menu Transfer Stok** (tab di `/pedagang/laporan-stok` atau rute `/pedagang/transfer-stok` khusus pemilik Juragan dengan ≥ 2 lapak):
   - Daftar riwayat transfer (nomor, waktu, Dari → Ke, jumlah item, total nilai HPP, status) + detail & tombol Batalkan.
   - Form **Transfer Baru**: pilih Lapak Asal, Lapak Tujuan, pilih barang asal (tampilkan stok asal), pilih barang tujuan (saran otomatis bila nama & satuan cocok, atau tombol **Salin produk** yang meminta pemilihan kategori di Lapak Tujuan), isi jumlah, kirim.
2. **Ringkasan Stok Semua Cabang** (tab di `/pedagang/laporan-stok`, khusus Pemilik Juragan):
   - Menampilkan daftar stok dikelompokkan per cabang (atau filter cabang + pencarian barang) dengan penanda stok menipis/habis dan tombol pintas **Transfer**.

---

## 5. Diserahkan kepada Builder / Implementer

- Implementasi fungsi `SECURITY DEFINER` untuk buat & batal transfer (beserta `SET search_path = public, pg_temp` dan validasi kepemilikan `toko.parent_id` + `anggota_toko`).
- Kontrak OpenAPI dalam 1 PR kontrak tersendiri sebelum implementasi frontend.
- Tes otomatis wajib: tes isolasi RLS lintas pemilik (pemilik A tidak bisa baca/transfer lapak pemilik B), tes atomisitas, tes HPP lintas cabang, dan tes salin produk dengan pemetaan kategori.
