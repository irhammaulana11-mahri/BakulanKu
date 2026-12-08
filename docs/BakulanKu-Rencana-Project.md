# BakulanKu — Rencana Project

> Digitalisasi toko dan lapak pasar (UMKM): sayur-mayur, daging/ikan, bumbu, sampai sembako dan barang kelontong: pemesanan lewat WhatsApp, aplikasi Android, dan web; pembayaran di muka atau saat ambil; pembukuan pedagang otomatis.

Versi dokumen: 0.4 · 8 Desember 2026 · Status: PRD baseline + addendum tata kerja agent dan kanal Web/Android

Addendum pelaksanaan: `docs/README-AGENT.md`, `docs/AI-TEAM-OPERATING-MODEL.md`, `docs/UI-UX-REMEDIATION-PLAN.md`, dan `docs/ANDROID-DELIVERY-STRATEGY.md`.

Mockup: https://claude.ai/artifact/A9yUiQYumQDiMNMZZxuxGL

---

## 1. Latar belakang

Alur belanja di pasar saat ini masih manual:

1. Pembeli menyerahkan daftar belanja ke toko (lisan atau kertas).
2. Pedagang menghitung dan mencatat total harga.
3. Pembayaran dilakukan di awal, atau setelah barang disiapkan.
4. Barang disiapkan, lalu dibawa pembeli setelah lunas.

Masalahnya: pembeli harus antre menunggu, pesanan lewat chat mudah tercecer, bon pelanggan tercatat di buku yang mudah hilang, dan pedagang tidak tahu untung bersihnya.

## 2. Tujuan

- Pembeli bisa memesan lewat **WhatsApp, aplikasi Android, atau web**.
- Pembayaran fleksibel: **di muka (QRIS/VA)** sebelum barang disiapkan, atau **saat barang diambil**.
- Pedagang punya **pencatatan pengeluaran** dan **pembukuan keuangan** (kas, laba rugi, bon/piutang).
- Pedagang baru bisa **bergabung sendiri** lewat landing page.

## 3. Alur pesanan baru

| # | Status | Siapa | Keterangan |
|---|---|---|---|
| 1 | **Baru** | Pembeli | Pesan via WA, Android, atau web (link toko) |
| 2 | **Konfirmasi harga** | Pedagang | Cek stok, sesuaikan berat/harga, kirim **total final** |
| 3 | **Menunggu bayar / Bayar saat ambil** | Pembeli | Bayar QRIS di muka, atau pilih bayar saat ambil |
| 4 | **Disiapkan** | Pedagang | Barang disiapkan |
| 5 | **Siap diambil** | Sistem | Notifikasi WA + **kode ambil** (QR / 4 digit) |
| 6 | **Selesai** | Pedagang | Scan kode ambil; bila belum lunas, bayar di tempat. Transaksi otomatis masuk buku kas |

Status tambahan: **Dibatalkan** (oleh pembeli sebelum disiapkan, atau oleh pedagang dengan alasan).

Langkah kunci: **konfirmasi harga final**, karena harga pasar berubah harian dan banyak barang dijual per timbangan.

Konfirmasi dibuat **pintar** agar toko kelontong tidak repot:
- Pesanan yang **semua barangnya harga tetap** (barang kemasan) dan stoknya cukup → total langsung final; pedagang cukup tekan **Terima** (atau terima otomatis bila diaktifkan).
- Pesanan yang berisi **barang timbangan**, atau ada **stok kurang** → masuk langkah konfirmasi: sesuaikan berat, tandai habis, atau tawarkan **pengganti** (mis. merek lain/ukuran lain) yang harus disetujui pembeli.

## 3a. Jenis barang, satuan, dan stok

Lapak di pasar tidak hanya menjual sayur. Banyak yang berjualan seperti toko kelontong/toserba: sabun, beras, minyak goreng, gula, kopi sachet, mi instan, telur, dan sebagainya. Karena itu setiap produk punya **jenis**:

| Jenis | Contoh | Harga | Stok | Perlu konfirmasi? |
|---|---|---|---|---|
| **Timbang** | Sayur, cabai, daging, ikan, beras curah, gula curah | Per kg, berubah harian | Opsional (perkiraan) | Ya, berat final |
| **Satuan/ikat** | Kangkung per ikat, kelapa per butir | Per satuan | Opsional | Hanya jika habis |
| **Kemasan** | Sabun, kopi sachet, minyak 2 L, beras 5 kg, mi instan | Tetap | **Wajib dilacak** | Tidak (kecuali stok kurang) |

**Multi-satuan** untuk barang kemasan dan grosir:
- Setiap produk punya satuan dasar (mis. *sachet*, *pcs*, *kg*) dan satuan jual tambahan dengan isi (mis. 1 *renceng* = 10 sachet, 1 *dus* = 40 pcs, 1 *sak* = 25 kg).
- Harga per satuan jual, plus **harga grosir** opsional (mis. beli ≥ 1 dus atau ≥ 10 kg harga lebih murah).
- Stok selalu disimpan dalam satuan dasar; penjualan per renceng/dus otomatis mengurangi stok dasar.

**Stok & kulakan:**
- Stok berkurang otomatis saat pesanan **selesai** atau transaksi kasir; dicadangkan saat pesanan diterima.
- **Mutasi stok** dicatat sebagai riwayat yang tidak bisa diedit (masuk, keluar, penyesuaian, rusak/kedaluwarsa); koreksi lewat **stok opname**.
- **Kulakan/pembelian** dari pemasok: menambah stok sekaligus mencatat pengeluaran kas dan memperbarui **harga modal (HPP rata-rata)**.
- Peringatan **stok menipis** (batas minimum per produk) dan opsional tanggal kedaluwarsa per kulakan.
- Daftar **pemasok** sederhana (nama, nomor WA) untuk pesan ulang kulakan.

**Katalog induk & barcode:**
- BakulanKu menyediakan **katalog induk** produk kemasan populer (nama, merek, ukuran, barcode, foto). Pedagang cukup **scan barcode** atau cari, lalu isi harga jual & stok sendiri — tidak perlu mengetik dari nol.
- Kasir mendukung **scan barcode** dengan kamera HP.
- Produk yang tidak ada di katalog induk dapat dibuat sendiri; admin dapat menambahkannya ke katalog induk.

**Kategori bawaan** (bisa diubah pedagang): Sayur & buah · Daging, ayam & ikan · Bumbu & rempah · Telur · Beras & tepung · Minyak & gula · Mi & makanan instan · Kopi, teh & minuman · Sabun & perawatan diri · Kebutuhan rumah tangga · Rokok · Lainnya.

**Rokok & produk tembakau** (PP 28/2024 Pasal 434): dilarang dijual ke orang di bawah 21 tahun dan perempuan hamil, dilarang dijual eceran per batang, dan dilarang dijual lewat situs web/aplikasi kecuali ada verifikasi umur. Keputusan awal: kategori Rokok **hanya bisa dijual lewat Kasir (tatap muka)**, tidak tampil di halaman toko publik maupun pesanan WA/aplikasi; sistem tidak mengizinkan satuan "batang". Pesanan online rokok baru dipertimbangkan jika ada verifikasi umur yang memadai.

**Untuk pembeli:** daftar belanja tersimpan & **belanja rutin** (mis. kebutuhan bulanan) bisa dipesan ulang sekali tekan; pembeli bisa memberi izin "boleh diganti merek lain" per barang.

## 4. Peran dan hak akses

Peran melekat **per toko**, bukan per akun (satu orang bisa jadi pemilik di tokonya dan pembeli di toko lain).

| Peran | Ringkasan |
|---|---|
| Admin platform | Verifikasi pedagang, kelola toko, paket langganan, bantuan. Tidak melihat keuangan toko secara default; akses support tercatat di audit log |
| Koordinator pasar (opsional) | Onboarding pedagang di satu pasar, kode referral, laporan gabungan |
| Pemilik toko | Akses penuh ke tokonya |
| Karyawan / kasir | Operasional harian, izin diatur pemilik |
| Pembeli | Pesan, bayar, riwayat, bon miliknya |

| Fitur | Pemilik | Karyawan | Pembeli |
|---|---|---|---|
| Proses pesanan & kasir | ✓ | ✓ | – |
| Konfirmasi harga final | ✓ | ✓* | – |
| Ubah produk & harga | ✓ | ✓* | – |
| Catat pengeluaran | ✓ | ✓* | – |
| Laporan laba rugi & kas | ✓ | – | – |
| Batalkan / koreksi transaksi | ✓ | – | – |
| Kelola karyawan & rekening | ✓ | – | – |
| Bon / piutang | ✓ semua | lihat | miliknya |

\* izin yang bisa dinyalakan/dimatikan pemilik per karyawan.

Implementasi: tabel `anggota_toko (user_id, toko_id, peran, izin)`; kode memeriksa **izin** (mis. `kas.lihat_laporan`), bukan nama peran.

## 5. Daftar halaman

### Publik (web)
- Landing page pedagang
- Halaman toko publik `bakulanku.id/<nama-toko>`: katalog, keranjang, checkout tanpa wajib login
- Pendaftaran pedagang + OTP WhatsApp
- Kebijakan privasi, syarat layanan, bantuan

### Pembeli — navigasi bawah: Beranda · Pesanan · Bon · Akun
- **Beranda**: toko langganan, cari toko/produk, pesan ulang
- **Toko**: katalog, detail produk, keranjang, checkout (bayar sekarang / saat ambil)
- **Pesanan**: status, total final, bayar QRIS, kode ambil, riwayat
- **Bon**: utang per toko dan riwayat pembayaran
- **Akun**: profil, nomor WA, notifikasi

### Pedagang — navigasi bawah: Pesanan · Kasir · Produk · Kas · Lainnya
- **Pesanan**: papan status, detail, konfirmasi & kirim total, scan kode ambil
- **Kasir**: transaksi pembeli datang langsung, **scan barcode** atau ketuk produk, pilih satuan (pcs/renceng/dus/kg), harga grosir otomatis, struk cetak/WA
- **Produk & stok**: daftar per kategori, tambah dari katalog induk/scan barcode, multi-satuan & harga grosir, **update harga harian** (barang timbang), stok & peringatan stok menipis, **kulakan** dari pemasok, stok opname, riwayat mutasi
- **Kas**: ringkasan hari ini, uang masuk, catat pengeluaran (foto nota), bon pelanggan
- **Lainnya**: laporan laba rugi (termasuk untung per produk & nilai stok), pemasok, pelanggan, pengaturan toko (jam buka, link, cara bayar, rekening), karyawan & izin, langganan BakulanKu, bantuan

### Admin platform (web)
- Dashboard (toko aktif, pesanan, pendapatan langganan)
- Verifikasi pendaftaran pedagang
- Kelola toko & pengguna, pasar & koordinator
- Paket & tagihan langganan
- Audit log, pengaturan sistem, template pesan WA

### Koordinator pasar (web, opsional)
- Pedagang di pasarnya, status onboarding, kode referral, laporan gabungan

## 6. Landing page & alur pendaftaran pedagang

Isi halaman (urut): hero + tombol **Daftar Gratis** → masalah vs solusi → 3 langkah mulai → fitur → harga → formulir daftar → tanya jawab → footer.

Alur join:
1. Formulir maksimal 5 isian: nama, nomor WA, nama toko, pasar, jenis dagangan (+ kode referral opsional).
2. Verifikasi nomor via **OTP WhatsApp**.
3. Status **menunggu verifikasi** di panel admin (bisa dibantu koordinator pasar), maks. 1×24 jam.
4. Disetujui → otomatis peran **pemilik toko** → link onboarding dikirim via WA.
5. Onboarding terpandu: 5 produk pertama, cara bayar, bagikan link toko.

Alternatif: tombol **Daftar lewat WhatsApp** untuk pedagang yang tidak nyaman mengisi formulir.

## 7. Paket harga (usulan)

| Paket | Harga | Isi |
|---|---|---|
| Pemula | Rp0 / selamanya | Link toko & pesanan WA, hingga 100 pesanan/bulan, catat kas & pengeluaran, 1 pengguna |
| **Pedagang** | **Rp29.000 / bulan** | Pesanan tanpa batas, QRIS tercatat otomatis, laporan laba rugi, bon & pengingat, pemilik + 1 karyawan. Uji coba 30 hari |
| Juragan | Rp59.000 / bulan | Semua fitur Pedagang, hingga 5 karyawan, lebih dari satu lapak, ekspor Excel, bantuan prioritas |

- Bayar tahunan: gratis 2 bulan.
- Tagihan gagal: pengingat otomatis via WA hari ke-1 dan ke-5; hari ke-10 toko turun ke paket Pemula (data tidak dihapus).

### Fitur per paket (aturan untuk pengembangan)

| Fitur | Pemula | Pedagang | Juragan |
|---|---|---|---|
| Link toko, pesanan WA/aplikasi/web | ✓ (100 pesanan/bulan) | ✓ tanpa batas | ✓ tanpa batas |
| Konfirmasi harga, kode ambil | ✓ | ✓ | ✓ |
| Catat kas & pengeluaran | ✓ | ✓ | ✓ |
| Bayar saat ambil | ✓ | ✓ | ✓ |
| QRIS tercatat otomatis | – | ✓ | ✓ |
| Kasir (pembeli datang langsung) + scan barcode | ✓ | ✓ | ✓ |
| Produk dari katalog induk, stok dasar | ✓ (hingga 100 produk) | ✓ tanpa batas | ✓ tanpa batas |
| Multi-satuan & harga grosir | – | ✓ | ✓ |
| Kulakan, pemasok, HPP & untung per produk | – | ✓ | ✓ |
| Peringatan stok menipis & stok opname | – | ✓ | ✓ |
| Bon pelanggan & pengingat WA | – | ✓ | ✓ |
| Laporan untung rugi (lihat & kirim WA) | – | ✓ | ✓ |
| **Ekspor laporan ke Excel** | – | – | ✓ |
| Karyawan | – | 1 | hingga 5 |
| Lebih dari satu lapak | – | – | ✓ |
| Bantuan prioritas | – | – | ✓ |

Catatan: di mockup tombol **Ekspor Excel** tampil untuk semua pedagang; saat dibangun, tombol ini hanya aktif di paket Juragan (paket lain melihat ajakan naik paket).
- Biaya transaksi QRIS mengikuti ketentuan penyedia pembayaran.
- Pembanding pasar (Des 2026): Kasir Pintar Pro mulai ±Rp55.000/bulan, majoolite ±Rp50.000/bulan, majoo Starter ±Rp249.000/outlet/bulan.

## 8. Identitas brand

- **Nama**: BakulanKu (dari *bakul*, sebutan pedagang pasar). Cek merek di PDKI, domain, dan akun media sosial sebelum final.
- **Logo**: ikon lapak (atap tenda bergerigi di atas meja dagang), krem di atas kotak terakota.
- **Warna bumi**:

| Peran warna | Hex |
|---|---|
| Aksen utama (terakota) | `#B5562E` |
| Aksen gelap | `#8F3F1E` |
| Teks / cokelat tanah | `#2B2118` |
| Teks sekunder | `#5A4632` |
| Latar krem pasir | `#F6F1E7` |
| Permukaan | `#FBF8F2` / `#FFFFFF` |
| Garis | `#E7DCC6` |
| Hijau zaitun (sukses/lunas) | `#5C6B3A` |

- **Font**: Plus Jakarta Sans.
- **Prinsip UI**: kontras tinggi (terbaca di bawah matahari), tombol ≥48px, angka rupiah besar dan tebal, sesedikit mungkin mengetik (tombol +/−, kg cepat ¼ ½ 1), bahasa sehari-hari ("Uang masuk", bukan "Pemasukan kas").

## 9. Arsitektur sistem

```
Pembeli (WhatsApp) ──► WA Gateway ──┐
Pembeli (Android/PWA) ──────────────┼──► Backend API ──► PostgreSQL
Pedagang (web/PWA) ─────────────────┘        │  ├──► Payment gateway (QRIS)
                                             │  └──► Penyimpanan file
                                             └──► Redis + antrean notifikasi
```

## 10. Spesifikasi teknis

| Lapisan | Pilihan |
|---|---|
| Bahasa | TypeScript end-to-end |
| Backend | Node.js (NestJS atau Fastify), REST + webhook, OpenAPI |
| Database | PostgreSQL + Row-Level Security per `toko_id` |
| Antrean | Redis + BullMQ (notifikasi WA, tugas terjadwal) |
| Frontend | React / Next.js sebagai PWA (tampilan pembeli & pedagang) |
| UI | Tailwind CSS + shadcn/ui, ikon Lucide, animasi Motion |
| Android | Web app dibungkus **Capacitor** (push FCM, printer thermal Bluetooth) |
| Pembayaran | QRIS dinamis via Midtrans / Xendit, webhook idempoten |
| WhatsApp | MVP: WAZAP (Baileys). Produksi: **WhatsApp Business API resmi** |
| Login | OTP via WhatsApp |
| Infrastruktur | VPS data center Indonesia + Cloudflare, backup harian terpisah |

Aturan data:
- Uang disimpan **BIGINT rupiah**, bukan float. Berat `DECIMAL(10,3)`.
- Buku kas **tidak bisa diedit**; koreksi = transaksi pembalik (jejak audit).
- Data pelanggan disimpan di Indonesia (sejalan dengan UU PDP).
- Kasir dan pengeluaran bisa **offline**, sinkron saat ada sinyal.
- Target perangkat: Android murah (RAM 2–3 GB), jaringan 3G.

Tabel inti: `toko`, `pengguna`, `anggota_toko`, `pasar`, `kategori`, `katalog_induk`, `produk` (jenis: timbang/satuan/kemasan, barcode, satuan dasar, stok minimum), `produk_satuan` (nama satuan, isi dalam satuan dasar, harga, harga grosir, min. grosir), `harga_harian`, `stok_mutasi` (append-only), `pemasok`, `pembelian` + `item_pembelian` (kulakan), `pesanan`, `item_pesanan` (termasuk produk pengganti & izin ganti), `pembayaran`, `pengeluaran`, `kas`, `piutang`, `langganan`, `tagihan`, `audit_log`.

Aturan tambahan:
- Stok disimpan sebagai `DECIMAL(12,3)` dalam satuan dasar; mutasi stok append-only seperti buku kas.
- Harga modal (HPP) dihitung rata-rata tertimbang dari kulakan; laporan untung per produk = harga jual − HPP saat terjual (disimpan di item transaksi).
- Pengurangan stok dan pencatatan kas untuk satu transaksi dilakukan dalam **satu transaksi database**.

## 11. Keamanan

- Checklist **OWASP ASVS / Top 10**.
- Validasi semua input (zod); rate limit OTP & login.
- Verifikasi tanda tangan webhook (payment gateway, WA).
- Secret di environment/vault, tidak di repo.
- Scan dependensi (Dependabot / `npm audit`) dan kode (Semgrep / scan keamanan AI) di CI.
- Audit log untuk semua transaksi uang dan akses admin.
- Pemisahan data antar-toko dengan RLS, diuji otomatis.
- **Pentest manusia independen** sebelum rilis (login, pembayaran, isolasi data toko).
- Ganti rekening pencairan wajib OTP ke WA pemilik dan tercatat di audit log.
- Admin support membuka data keuangan toko hanya dengan alasan (nomor tiket), tercatat sebagai "Akses support".
- Koordinator pasar hanya melihat status & aktivitas pedagang, **tidak** melihat uang masuk, laporan, atau bon.
- Audit log permanen (tidak bisa diubah/dihapus), disimpan minimal 5 tahun; ekspor log juga tercatat.

## 12. Alur pembangunan dengan AI agent

1. **Fondasi**: PRD (dokumen ini), arsitektur, skema DB, kontrak OpenAPI, design system, dan `CLAUDE.md` / `AGENTS.md` berisi aturan tetap.
2. **Urutan**: backend (skema → pesanan → pembayaran → kas) → frontend dari mockup → integrasi WA & pembayaran (sandbox) → uji end-to-end (Playwright).
3. **Siklus per fitur**: rencana → tes (TDD) → implementasi → review oleh agen lain → review manusia → merge. CI wajib lulus (lint, typecheck, tes, build). Satu branch per fitur, PR kecil.
4. **Batas agen**: tidak punya akses ke server atau secret produksi; bekerja di dev/staging.
5. **Wajib diputuskan manusia**: perubahan skema, kode autentikasi & pembayaran, deploy produksi.

Tool mockup: Claude Design / Google Stitch untuk konsep, uji ke 3–5 pedagang, lalu Claude Code / v0 untuk komponen shadcn/ui.

## 13. Roadmap

| Fase | Isi | Hasil |
|---|---|---|
| 0. Validasi | Mockup (26 layar, sudah ada) diuji ke 3–5 pedagang dan 10 pembeli | Alur & desain final |
| 1. MVP | Landing + daftar, halaman toko publik, pesanan via link WA, status & notifikasi, bayar saat ambil, catat kas & pengeluaran, verifikasi admin, **produk 3 jenis (timbang/satuan/kemasan) + stok dasar, konfirmasi pintar** | Uji coba di 1 pasar |
| 2. Pembayaran | QRIS otomatis, kode ambil, bon pelanggan | Transaksi non-tunai |
| 3. Operasional | Kasir + scan barcode, katalog induk, multi-satuan & grosir, kulakan/pemasok/HPP, stok opname, laporan laba rugi & untung per produk, karyawan & izin, aplikasi Android (Capacitor) | Paket berbayar aktif |
| 4. Skala | WA Business API resmi, koordinator pasar & referral, multi-lapak | Ekspansi ke pasar lain |

## 14. Daftar mockup

Semua layar ada di satu desain, dibagi per halaman: https://claude.ai/artifact/A9yUiQYumQDiMNMZZxuxGL
Layar bisa dicoba dengan tombol Play (tab, tombol, dan navigasi antar-layar aktif). Nama, angka, dan pasar di dalamnya adalah data contoh; isian bertanda [ ] perlu diganti data asli.

| Halaman | Layar |
|---|---|
| Landing page | Landing page pedagang (hero, masalah vs solusi, 3 langkah, fitur, harga, formulir daftar, tanya jawab) |
| Aplikasi pembeli (6) | 1. Halaman toko · 2. Keranjang & cara bayar · 3. Status & kode ambil · 4. Beranda (toko langganan, pesan ulang) · 5. Bon saya · 6. Akun & notifikasi |
| Aplikasi pedagang (13) | 1. Papan pesanan · 2. Konfirmasi harga final · 3. Harga harian · 4. Kas & pengeluaran · 5. Kasir · 6. Bon pelanggan · 7. Laporan untung rugi · 8. Daftar & verifikasi WA (3 langkah) · 9. Onboarding 5 produk · 10. Menu lainnya · 11. Pengaturan toko (link, jam buka, cara bayar, rekening) · 12. Karyawan & izin · 13. Langganan |
| Admin platform (5) | Dashboard · Verifikasi pedagang · Toko & pasar · Paket & tagihan · Audit log |
| Koordinator pasar (1) | Pedagang saya (kode referral, progres onboarding) |

Belum dibuat mockup-nya: **layar untuk barang kelontong** (produk & stok multi-satuan, scan barcode di kasir, kulakan & pemasok, stok opname, pengganti barang di konfirmasi, belanja rutin pembeli), lalu detail pelanggan, multi-lapak (Juragan), template pesan WA (admin), laporan pasar (koordinator), tampilan tablet/desktop pedagang.

## 15. Pertanyaan terbuka

- Pasar mana yang jadi lokasi uji coba pertama?
- Siapa yang mengoperasikan verifikasi & bantuan pedagang?
- Apakah ada kebutuhan antar barang (kurir), atau tetap ambil sendiri? (Lebih relevan untuk barang kelontong berat seperti beras sak & galon.)
- Sumber data awal katalog induk (barcode produk kemasan): dikumpulkan sendiri saat uji coba, atau kerja sama dengan pemasok/distributor?
- Rokok: cukup di Kasir saja (keputusan awal), atau perlu pesanan online dengan verifikasi umur di fase berikutnya?
- Badan usaha dan rekening penampung untuk langganan & payment gateway.


## 16. Addendum pelaksanaan Web + Android dan peningkatan UI (8 Desember 2026)

Target kanal produk tetap Web dan Android. Keduanya menggunakan backend/API, database, kontrak OpenAPI, serta aturan bisnis yang sama. Landing page, admin platform, dan koordinator pasar tetap web-first; buyer dan pedagang menjadi prioritas aplikasi Android.

Roadmap lama menaruh Android pada fase 3. Untuk menyesuaikan target dua kanal, jalankan technical spike `AND-00` lebih dahulu dan putuskan urutan implementasi berdasarkan bukti kompatibilitas Next.js, Capacitor, session, route dinamis, dan kemampuan native. Jangan langsung mengekspor Next.js atau memasukkan remote URL Capacitor ke build produksi.

Perbaikan visual dilakukan bertahap melalui audit UIR-00, review design system, lalu task per kelompok layar. Detail agent, gate, screenshot, viewport, dan acceptance criteria terdapat di `docs/UI-UX-REMEDIATION-PLAN.md` serta `docs/AI-TEAM-OPERATING-MODEL.md`.
