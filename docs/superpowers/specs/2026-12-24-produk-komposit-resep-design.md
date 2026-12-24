# Desain Tahap 1 — Produk Komposit & Resep (F&B / Warung Makan)

Tanggal: 24 Desember 2026  
Status: Keputusan PO 24 Des 2026 sudah masuk (lihat bagian 7); rencana kerja di `docs/superpowers/plans/2026-12-24-resep-bahan-baku-rsp-1.md`. Migrasi baru dijalankan setelah PO menyetujui rencana.  
Cakupan roadmap: Tahap 1 dari 3 (Tahap 2: Transfer & Ringkasan Stok Antar Cabang; Tahap 3: Menu Terlaris, Tutup Shift, Notifikasi Stok Menipis).

---

## 1. Latar Belakang & Tujuan

Pedagang F&B dan warung makan (termasuk yang memiliki beberapa cabang) menjual **menu jadi** (misalnya *Ayam Geprek*, *Es Kopi Susu*), namun belanja kulakannya dalam bentuk **bahan baku mentah** (ayam, beras, cabai, biji kopi, susu, kemasan). Saat ini BakulanKu hanya mengurangi stok produk yang dijual itu sendiri, sehingga:
- Stok bahan baku tidak berkurang otomatis saat menu terjual.
- HPP (modal) menu tidak terhitung otomatis dari harga kulakan bahan bakunya, sehingga Laporan Untung Rugi belum akurat untuk usaha F&B.

**Tujuan:** Memungkinkan pedagang mencatat bahan baku dan menyusun resep pada menu jadi agar setiap penjualan (Kasir maupun pesanan online) otomatis mengurangi stok bahan baku dan menghitung HPP secara akurat dalam satu transaksi database, tanpa memperlambat kasir di jam ramai.

---

## 2. Goals, Non-Goals, dan Anti-Goals

### Goals
1. Pedagang bisa menandai produk sebagai **Bahan Baku** (bisa dikulak, di-opname, dan masuk laporan stok, tetapi tidak tampil di katalog publik pembeli maupun daftar jual Kasir).
2. Pedagang bisa menyusun **resep 1 tingkat** pada produk jadi (daftar bahan baku beserta takaran dalam satuan dasar bahan baku).
3. Saat produk ber-resep terjual (Kasir, tutup *open bill*, atau pesanan online selesai/diserahkan), sistem otomatis memotong stok seluruh bahan bakunya dalam **satu transaksi database**.
4. Kasir **tetap boleh menjual** meskipun stok bahan baku di sistem tercatat 0 atau kurang (stok bahan boleh minus lalu dibereskan saat kulakan/opname).
5. HPP menu otomatis dihitung dari HPP rata-rata tertimbang bahan baku saat transaksi terjadi dan disimpan ke `item_pesanan_modal`, sehingga Laporan Untung Rugi langsung akurat.
6. Saat transaksi dibatalkan (*void*), seluruh stok bahan baku yang terpotong otomatis dikembalikan.
7. Terisolasi penuh per lapak (`toko_id` + PostgreSQL RLS + FK gabungan `(id, toko_id)`).

### Non-Goals (bukan bagian Tahap 1)
- **Resep bertingkat (sub-resep) & produksi batch** (misal masak 1 panci sambal dari 5 bahan lalu dipakai beberapa menu) — disiapkan sebagai fase lanjutan bila dibutuhkan.
- **Modifier / topping opsional per transaksi** yang mengubah komposisi resep secara dinamis saat checkout.
- **Transfer stok antar cabang & stok gabungan** (masuk Tahap 2).
- **Laporan menu terlaris, tutup shift kasir, dan notifikasi stok menipis** (masuk Tahap 3).

### Anti-Goals
- **Jangan memblokir penjualan di Kasir** hanya karena pedagang belum sempat input kulakan bahan baku.
- **Jangan merusak data transaksi atau Laporan Untung Rugi historis** saat resep diubah di kemudian hari.
- **Jangan memperumit alur pedagang kelontong/pasar non-F&B** — bagian resep di form produk bersifat opsional dan terlipat secara default.

---

## 3. Batasan & Aturan Sistem (Constraints)

Mengikuti aturan tetap BakulanKu (`AGENTS.md`):
- **Uang & Stok:** Uang `BIGINT` rupiah (tidak pernah float); stok dan takaran resep `DECIMAL(12,3)` dalam satuan dasar, dihitung lewat helper di `packages/shared`.
- **Append-only & Atomisitas:** `stok_mutasi` dan `kas` tetap *append-only*. Pengurangan stok semua bahan baku, pencatatan kas, dan perubahan status pesanan berjalan dalam **satu transaksi database**.
- **RLS & Keamanan:** Tabel baru yang memiliki `toko_id` wajib mengaktifkan RLS, policy `toko_id`, FK gabungan `(id, toko_id)`, serta tes isolasi lintas toko.
- **Rokok/Tembakau:** Produk tembakau tidak boleh ditandai sebagai bahan baku maupun memiliki resep.
- **Paket (`canUse()`):** Mengikuti keputusan PO 12–13 Des 2026 (Pemula memiliki semua fitur Pedagang kecuali `stock_report`), fitur resep aktif untuk semua paket dengan batas kuota produk aktif Pemula (100 produk aktif) tetap berlaku. *(Keputusan PO 24 Des 2026: bahan baku **tidak** dihitung dalam kuota 100 produk aktif Pemula; hanya produk yang dijual.)*
- **Kontrak OpenAPI & Persetujuan PO:** Perubahan skema DB wajib mendapat persetujuan PO sebelum migrasi dijalankan; kontrak OpenAPI dibekukan dalam 1 PR sebelum implementasi frontend paralel.

---

## 4. Pendekatan yang Dipertimbangkan (Approaches)

| Opsi | Ringkasan | Trade-off | Keputusan |
|---|---|---|---|
| **Opsi A — Resep 1 Tingkat (Menu → Bahan Baku)** | Produk jadi menunjuk langsung ke daftar bahan baku + takaran. Penjualan langsung memotong bahan baku dan menjumlahkan HPP bahan. | Belum mendukung sub-resep/produksi batch harian, tetapi cepat dipakai pedagang warung makan, nol risiko resep melingkar, dan langsung menyatu dengan kulakan/opname/untung rugi. | **Dipilih** |
| **Opsi B — Resep Bertingkat + Produksi Batch** | Menambah entitas bahan setengah jadi dan alur "Catat Produksi" sebelum dijual. | Terlalu rumit untuk keseharian warung makan/UMKM tahap awal dan berisiko membuat pedagang enggan mencatat. | Ditunda untuk fase lanjutan |

---

## 5. Rancangan Detail

### 5.1 Perubahan Skema Database
1. **Tabel `produk` (`products`):**
   - Tambah kolom `bahan_baku boolean NOT NULL DEFAULT false` (`isIngredient`).
   - Constraint:
     - `CHECK (NOT bahan_baku OR lacak_stok)` — bahan baku wajib melacak stok.
     - `CHECK (NOT (bahan_baku AND tembakau))` — produk tembakau tidak bisa menjadi bahan baku.
2. **Tabel baru `resep_item` (`recipe_items`):**
   - `id uuid PRIMARY KEY`
   - `toko_id uuid NOT NULL REFERENCES toko(id)`
   - `produk_id uuid NOT NULL` (produk induk / menu jadi)
   - `bahan_id uuid NOT NULL` (produk bahan baku)
   - `jumlah numeric(12,3) NOT NULL` (takaran per 1 satuan dasar produk induk, dalam satuan dasar bahan baku)
   - `dibuat_pada timestamptz NOT NULL DEFAULT now()`
   - `diperbarui_pada timestamptz NOT NULL DEFAULT now()`
   - Constraint & Indeks:
     - FK gabungan `(produk_id, toko_id)` → `produk(id, toko_id)`
     - FK gabungan `(bahan_id, toko_id)` → `produk(id, toko_id)`
     - `UNIQUE (toko_id, produk_id, bahan_id)`
     - `CHECK (produk_id <> bahan_id)`
     - `CHECK (jumlah > 0)`
     - Index `(toko_id, produk_id)` dan `(toko_id, bahan_id)`
     - RLS aktif + policy berbasis `toko_id` (sama seperti tabel milik toko lainnya).
3. **Tabel `stok_mutasi` (`stock_movements`):**
   - Perbarui unique index `mutasi_sekali_per_item` dari `(item_pesanan_id) WHERE jenis = 'keluar'` menjadi `(item_pesanan_id, produk_id) WHERE jenis = 'keluar'`.
   - Alasan: 1 baris `item_pesanan` pada menu komposit menghasilkan 1 mutasi `keluar` untuk **masing-masing** `bahan_id` yang berbeda, sambil tetap menjamin idempotensi (tidak ada bahan yang terpotong dua kali untuk item pesanan yang sama).

### 5.2 Aturan Bisnis & Alur Transaksi
- **Validasi Resep:**
  - `produk_id` tidak boleh memiliki `bahan_baku = true` dan tidak boleh `tembakau = true`.
  - Setiap `bahan_id` wajib memiliki `bahan_baku = true` (sehingga otomatis mencegah resep bertingkat / siklus melingkar).
  - Produk yang sudah memiliki baris resep tidak dapat diubah menjadi `bahan_baku = true` sebelum resepnya dikosongkan.
  - Bahan baku yang masih dipakai dalam resep produk lain tidak dapat dihapus keras; bila dinonaktifkan (`aktif = false`), API tetap mengizinkan namun UI menampilkan daftar menu yang terdampak.
- **Katalog Publik & Kasir:**
  - Endpoint katalog publik (`/[slugToko]`) dan daftar produk jual Kasir (`/pedagang/kasir`) otomatis menyaring `bahan_baku = false`.
  - Menu jadi yang memiliki resep tampil dan dijual seperti produk biasa (mendukung satuan jual bila ada; pengurangan bahan baku selalu dikalikan terhadap kuantitas satuan dasar produk induk yang terjual).
- **Pengurangan Stok saat Penjualan (Kasir, Open Bill, Pesanan Online):**
  - Saat transaksi selesai/diserahkan dalam 1 transaksi DB:
    - Jika produk memiliki baris `resep_item`: **jangan** potong stok produk induk; potong stok setiap `bahan_id` sebesar `qty_dasar_menu × resep_item.jumlah` sebagai baris `stok_mutasi` (`jenis = 'keluar'`, `item_pesanan_id = orderItem.id`, `produk_id = bahan_id`).
    - Jika stok bahan baku kurang atau 0: **tetap lanjutkan transaksi** (stok bahan diizinkan negatif).
    - Jika produk tidak memiliki resep: perilaku eksisting tidak berubah sama sekali.
- **Perhitungan HPP (Modal) & Laporan Untung Rugi:**
  - Pada saat penjualan, sistem membaca HPP rata-rata tertimbang masing-masing bahan baku dari riwayat mutasi/kulakan bahan tersebut.
  - Jika seluruh bahan baku dalam resep memiliki HPP yang diketahui: `hpp_item = sum(qty_dasar_menu × resep_item.jumlah × hpp_rata_rata_bahan)` (dibulatkan ke `BIGINT` rupiah), lalu disimpan ke `item_pesanan_modal`.
  - Jika ada minimal satu bahan baku yang belum memiliki riwayat kulakan (HPP belum diketahui): simpan `null` di `item_pesanan_modal` (mengikuti aturan jujur BakulanKu agar laporan untung rugi tidak menampilkan laba semu terlalu tinggi), dan tampilkan pengingat di UI agar pedagang mencatat kulakan bahan baku.
- **Pembatalan / Void Penjualan:**
  - Saat penjualan kasir di-void (`POST /pos-sales/:orderId/void`) atau pesanan dibatalkan setelah stok sempat keluar: sistem membaca seluruh mutasi `keluar` yang terkait `item_pesanan_id` (baik produk biasa maupun seluruh bahan baku resep) dan mencatat mutasi pembalik dalam 1 transaksi DB.
- **Perubahan Resep:**
  - Mengubah atau menghapus bahan pada resep hanya berlaku untuk transaksi setelah perubahan disimpan; riwayat mutasi dan HPP transaksi lama tidak diubah.

### 5.3 Alur Antarmuka (Web — Mobile, Tablet, Desktop)
1. **Daftar Produk (`/pedagang/produk`):**
   - Tambah filter jenis tampilan: `Semua` · `Produk Dijual` · `Bahan Baku`.
   - Produk bahan baku menampilkan badge `Bahan baku` dan stok terkini (dengan penanda khusus bila stok `<= 0`).
   - Menu jadi yang memiliki resep menampilkan badge `Resep · N bahan`.
2. **Form Tambah / Ubah Produk (`/pedagang/produk/baru`, `/ubah`):**
   - Opsi: **"Tandai sebagai bahan baku (tidak tampil di katalog jual)"** — saat aktif, `Lacak stok` otomatis menyala dan terkunci, sedangkan bagian harga jual/resep disembunyikan.
   - Untuk produk dijual: bagian opsional terlipat **"Resep & Bahan Baku"** berisi:
     - Pemilih bahan baku (hanya menampilkan produk dengan `bahan_baku = true`),
     - Input takaran dalam satuan dasar bahan (dengan bantu konversi cepat bila satuan dasar `kg`/`liter`, mis. input `200 gram` → tersimpan `0,200 kg`),
     - Ringkasan **Perkiraan HPP per porsi** (dihitung dari HPP bahan saat ini) dibandingkan dengan harga jual agar pedagang langsung tahu marginnya.
3. **Kulakan, Stok Opname, dan Laporan Stok:**
   - Bahan baku muncul penuh di pemilih barang **Kulakan Baru**, daftar **Stok Opname**, dan **Laporan Stok Masuk-Keluar** (dilengkapi penanda/filter `Bahan baku`), sehingga alur belanja bahan mentah dan penyesuaian stok minus berjalan mulus.
4. **Kasir (`/pedagang/kasir`):**
   - Tidak ada hambatan saat menjual menu ber-resep. Bila ada bahan baku berstok `<= 0`, transaksi tetap selesai normal dan boleh menampilkan info singkat non-blokir setelah transaksi / di halaman Produk.

---

## 6. Diserahkan kepada Builder / Implementer

- Penamaan file migrasi SQL Drizzle dan penyesuaian seed data contoh (mis. 1–2 contoh bahan baku & menu resep untuk pengujian lokal).
- Detail endpoint API di `packages/shared/src/api.ts` dan `apps/api/src/routes/catalog.ts` (mis. `GET/PUT /merchant/products/:productId/recipe` atau field opsional pada endpoint produk yang sudah ada).
- Helper kalkulasi presisi `DECIMAL(12,3)` dan pembulatan `BIGINT` di `packages/shared`.
- Rangkaian tes otomatis: unit test kalkulasi takaran & HPP resep, tes integrasi transaksi jual + stok minus + void, serta tes isolasi RLS untuk `resep_item`.

---

## 7. Keputusan PO dan hasil pembacaan kode (24 Des 2026)

Keputusan PO:
1. **Tanpa gerbang jenis dagangan.** Resep dan bahan baku tersedia di semua lapak dan semua paket. Bagian "Resep & Bahan Baku" terlipat secara default. Untuk lapak berjenis `makanan_minuman` atau `jajanan_kue`, panduan mulai dan daftar produk menampilkan ajakan "Atur bahan dan resep menu Anda" serta filter Bahan Baku langsung terlihat; untuk jenis lain filter itu muncul setelah ada satu bahan baku. `tanaman_bunga` tidak mendapat ajakan.
2. **Bahan baku tidak dihitung dalam kuota produk aktif Pemula.**
3. Stok bahan boleh minus, dan HPP menu disimpan kosong bila ada bahan yang belum pernah dikulak (sesuai rancangan).

Penyesuaian dari pembacaan kode (pemeriksaan builder, dikerjakan sendiri karena tanpa subagen):
- Semua jalur stok keluar lewat `takeFromStock` (`apps/api/src/routes/pickups.ts`), dipakai Kasir, open bill, dan pengambilan pesanan online. Pengembalian stok: `returnLineToStock` (`pos-bills.ts`, hanya membaca satu mutasi per item, harus mengulang untuk semua bahan) dan void Kasir di `pos-sales.ts` (sudah mengulang semua mutasi item itu).
- Menu ber-resep **tidak boleh melacak stok sendiri** (`lacak_stok = false`), dan produk yang sudah punya resep tidak boleh diubah menjadi melacak stok. Ini mencegah pemotongan ganda.
- Bahan baku harus ditolak sebagai barang jual di tiga jalur: katalog publik (`public-store.ts`), pesanan pembeli (`buyer-orders.ts`), dan harga Kasir (`priceLines`).
- Takaran hasil kali `DECIMAL(12,3)` dibulatkan ke 3 desimal; baris yang membulat ke nol dilewati (kolom `jumlah` tidak boleh 0).
- Daftar produk mendapat parameter `type` (`sale`, `ingredient`, `all`; bawaan `all`). Kasir dan daftar produk memakai `sale`; Kulakan, Opname, dan Laporan Stok memakai `all`.
