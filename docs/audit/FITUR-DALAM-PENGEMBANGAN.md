# Rencana: delapan fitur "Dalam Pengembangan"

Disusun 10 Des 2026 atas permintaan PO ("semua dikerjakan"). Aturan tetap: satu fitur = satu branch/PR kecil, kontrak OpenAPI dulu, tes dulu,
dan sebuah fitur **baru keluar dari daftar "Dalam Pengembangan"** (`content/plans.tsx`, `help.tsx`, `terms.tsx`, landing, pesan WA) ketika API, UI,
tes, dan review selesai (aturan 16). Migrasi skema, kode auth, dan kode pembayaran menunggu persetujuan PO per migrasi (tanda 🔒).

## Urutan dan alasannya

| # | Fitur | Yang sudah ada | Yang kurang | Skema? | Paket (`canUse`) |
|---|---|---|---|---|---|
| 1 | **Akun karyawan dan izin** | peran `karyawan`, izin per anggota (`anggota_toko.izin`), `hasPermission`, `karyawan.kelola` (sensitif, reauth, audit), batas karyawan per paket (`PLAN_LIMITS.employees`: 0 / 1 / 5), kebijakan sesi karyawan | API kelola (daftar, tambah, ubah izin, cabut), layar Lainnya, pesan WA undangan, tes isolasi | Tidak | `employees` (Pedagang ke atas) |
| 2 | **Laporan uang masuk/keluar, lalu untung rugi** | `kas` append-only, `pengeluaran`, ringkasan harian | Laporan per periode di zona waktu toko; untung rugi memakai HPP (butuh #4) | Tidak untuk laporan kas; untung rugi memakai kolom HPP yang ada | `profit_report` |
| 3 | **Ekspor Excel** | laporan #2 | Berkas `.xlsx` dibuat di server dari laporan yang sama; tanpa data pribadi pembeli kecuali izin | Tidak | `excel_export` (Juragan) |
| 4 | **Kulakan, HPP, stok opname** | `produk_stok`, `stok_mutasi` (append-only, `opname_id`), `item_pesanan_modal`, pengeluaran kategori `kulakan` | pemasok, kulakan (stok + pengeluaran + kas + HPP rata-rata tertimbang dalam satu transaksi), opname banyak produk, peringatan stok menipis | 🔒 ya: `pemasok`, `kulakan`, `item_kulakan`, `stok_opname` (RLS + FK gabungan + tes isolasi) | `purchasing`, `stock_opname`, `low_stock_alert` |
| 5 | **Bon pelanggan dan pengingat** | tabel `piutang` | API bon dari pesanan/kasir, pelunasan (kas), pengingat WA (pakai antrean worker), layar | 🔒 mungkin (pelanggan, riwayat pelunasan); dicek di rancangan | `customer_credit` |
| 6 | **Lebih dari satu lapak** | membership per toko | Pindah toko di aplikasi, daftar lapak per pemilik, paket per pemilik atau per lapak (keputusan produk), sesi dan peran ganda | 🔒 kemungkinan besar | `multi_stall` (Juragan) |
| 7 | **QRIS bayar di muka** | adapter `packages/payments` (Xendit sandbox), `webhook_event` | skema akun Xendit per pedagang belum dikonfirmasi (`xenditArrangement`), webhook idempoten + kas satu transaksi, tinjauan hukum | 🔒💳 ya, kode pembayaran | `qris` |

Urutan kerja: **1 → 2 → 3 → 4 → 5 → 6 → 7.** Alasannya: #1–#3 tidak mengubah skema; #4 membuka HPP yang membuat untung rugi (#2) jujur, jadi
laporan untung rugi penuh dikerjakan setelah #4 dan sebelumnya hanya laporan "uang masuk dan keluar"; #5–#7 mengubah skema besar atau menyentuh
pembayaran dan butuh keputusan produk dan hukum lebih dulu.

## Yang dibutuhkan dari PO

- #4: persetujuan rancangan skema (`pemasok`, `kulakan`, `item_kulakan`, `stok_opname`) sebelum migrasi ditulis, dan rumus HPP (rata-rata tertimbang, sesuai aturan 13).
- #5: aturan bon (batas per pelanggan? pengingat otomatis berapa kali? pelanggan tanpa HP?).
- #6: apakah paket berlaku per pemilik atau per lapak, dan harga lapak tambahan.
- #7: skema akun Xendit (`xenditArrangement`) dan tinjauan hukum; kode pembayaran menunggu persetujuan eksplisit.

## #1 Akun karyawan: rancangan singkat (dikerjakan pertama)

Tanpa perubahan skema. Semua rute di bawah `/v1/merchant/stores/:storeId/staff`, izin `karyawan.kelola` (sensitif: kode WhatsApp segar, penolakan
diaudit), fitur `employees` lewat `canUse()`, batas jumlah dari `PLAN_LIMITS.employees`.

| Rute | Tugas |
|---|---|
| `GET /staff` | Daftar karyawan: nama, nomor tersamar, izin yang menyala, tanggal ditambahkan |
| `POST /staff` `{ name, phone, grants? }` | Memakai pengguna dengan nomor itu bila sudah ada, kalau tidak membuatnya; membuat `anggota_toko` peran karyawan; kirim WA undangan; menolak admin platform, pemilik toko ini, dan karyawan yang sudah ada; menolak melebihi batas paket (`403 fitur_paket` / `409 batas_karyawan`) |
| `PATCH /staff/:userId` `{ grants }` | Mengubah izin yang boleh diberikan (`GRANTABLE_PERMISSIONS`); izin lain 400 |
| `DELETE /staff/:userId` | Mencabut: hapus keanggotaan dan sesi karyawan itu di toko ini; riwayat (pesanan, kas, audit) tetap |

Audit: `karyawan.ditambah`, `karyawan.izin_diubah`, `karyawan.dicabut` (tanpa nomor lengkap). Karyawan masuk lewat OTP WhatsApp biasa;
`hasPermission` sudah menolak izin di luar daftar. Tes: isolasi antartoko (RLS), karyawan tidak bisa mengelola karyawan, batas paket, sesi dicabut
saat dicabut, izin tidak bisa dinaikkan lewat `grants` yang dirusak. PR: kontrak, API, web (tiga PR berurutan).
