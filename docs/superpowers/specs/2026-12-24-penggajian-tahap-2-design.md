# Penggajian pekerja (Tahap 2): rancangan

Tanggal: 24 Desember 2026. Status: menunggu persetujuan PO (ada perubahan skema DB).
Induk: `2026-12-24-absensi-gaji-design.md` (bagian "Penggajian"). Tahap 1 (pekerja dan absensi) sudah di `main`.

## Tujuan

Pemilik menetapkan gaji tiap pekerja (harian, mingguan, bulanan, atau bagi hasil), melihat slip per periode dengan angka demi angka (potongan tidak masuk, bonus, kasbon), lalu membayarnya. Satu pembayaran = satu pengeluaran kategori `gaji` dan satu catatan kas, dalam satu transaksi database. Hasilnya otomatis muncul di laporan kas dan laporan untung rugi.

Bukan tujuan: PPh 21, BPJS, lembur otomatis dari jam, transfer gaji dari aplikasi, pembayaran dari QRIS.
Gagal walau jalan: slip berubah diam-diam setelah dibayar; gaji terlihat oleh pekerja lain, koordinator, atau admin tanpa akses support; pembayaran tanpa kas; slip dibayar dua kali.

## Keputusan PO

- Bagi hasil dihitung dari **omzet kotor** (24 Des 2026): uang masuk dari penjualan pada periode, sama dengan angka "Uang masuk dari penjualan" di laporan kas, setelah dikurangi pembatalan.

## Pendekatan

| Opsi | Ringkasan | Hasil |
|---|---|---|
| A. Slip dihitung server saat dilihat, dibekukan saat dibayar | Draf selalu hitung ulang dari absensi dan aturan terbaru; saat dibayar, angka disalin ke tabel slip dan tidak berubah lagi | **Dipilih** |
| B. Slip disimpan dari awal dan diedit | Mudah, tetapi angka bisa bergeser diam-diam dan sulit dijelaskan | Ditolak |
| C. Hanya kategori pengeluaran "gaji" | Tidak ada potongan atau slip; pemilik hitung di kertas | Ditolak (tidak memenuhi permintaan) |

## Aturan hitung (rupiah bulat, tidak pernah float)

Periode: harian dibayar per rentang tanggal yang dipilih pemilik; mingguan Senin sampai Minggu; bulanan satu bulan kalender, semua di zona waktu toko. Tidak boleh dua slip aktif untuk pekerja dan rentang yang beririsan.

| Jenis | Gaji pokok |
|---|---|
| `harian` | tarif harian × (hari hadir + hari izin/sakit yang dibayar). Tidak ada potongan terpisah: hari tidak masuk memang tidak dibayar |
| `mingguan`, `bulanan` | nominal tetap per periode, dikurangi potongan tidak masuk |
| `bagi_hasil` | persen (disimpan basis poin, 1% = 100) × omzet kotor periode, pembulatan ke bawah. Tanpa potongan tidak masuk otomatis; pemilik boleh menambah baris potongan manual |

Potongan tidak masuk (mingguan, bulanan): `floor(gaji pokok ÷ jumlah hari kerja terjadwal periode)` per hari tidak dibayar. Hari kerja terjadwal = hari kerja pekerja (`hari_kerja`) dalam periode, tidak termasuk hari berstatus `libur`. Hari tidak dibayar = `alpa`, ditambah `izin` dan/atau `sakit` bila aturan menyatakan tidak dibayar. Aturan gaji punya dua tanda: `izin_dibayar` dan `sakit_dibayar`. Bawaan: sakit dibayar, izin tidak.
Hari terjadwal tanpa catatan absensi: **tidak dipotong** dan ditampilkan sebagai peringatan "N hari belum dicatat" di slip, agar pemilik bisa mengisinya dulu. Ini keputusan perancang: lebih baik pekerja tidak dirugikan karena lupa mencatat.
Tambahan: baris manual `bonus` dan `lembur` (menambah) dan `potongan` (mengurangi), tiap baris punya keterangan dan jumlah > 0.
Kasbon: potongan cicilan yang dipilih pemilik, tidak boleh melebihi sisa kasbon dan tidak boleh membuat total di bawah 0.
Total bayar = gaji pokok − potongan tidak masuk + bonus + lembur − potongan manual − cicilan kasbon, minimal 0.

## Uang dan kas

- **Kasbon dicatat saat diberikan** sebagai pengeluaran kategori `gaji` dengan satu catatan kas keluar (uang benar-benar keluar). Slip kemudian memotong cicilan **tanpa** uang bergerak. Dengan begitu total pengeluaran gaji seluruhnya sama dengan gaji kotor, dan tidak ada angka ganda.
- **Membayar slip** = satu transaksi: kunci slip, hitung ulang dan bekukan angka (rincian disalin ke baris slip), buat satu `pengeluaran` kategori `gaji` sebesar total bayar, satu baris `kas` keluar, kurangi sisa kasbon, `audit_log`. Total 0 (semua terpotong) tetap bisa "dibayar" tanpa pengeluaran dan kas.
- **Idempoten:** kunci idempotensi pada pembayaran; membayar slip yang sudah dibayar menjawab 409 `sudah_dibayar`.
- **Membatalkan slip dibayar** (sensitif, hanya pemilik): memakai jalur batal pengeluaran yang sudah ada (kas pembalik), mengembalikan sisa kasbon, status `dibatalkan`, `audit_log`. Slip dibatalkan tidak bisa dibuka lagi; pemilik membuat slip baru.
- Kategori pengeluaran `gaji` ditambahkan ke `EXPENSE_CATEGORIES`; sumber kas tidak perlu nilai baru bila kas pengeluaran sudah memakai sumber `pengeluaran`.

## Skema (perlu persetujuan PO; migrasi 0063, ditulis tangan)

Semua tabel punya `toko_id`, RLS, FK gabungan `(id, toko_id)`, tanpa DELETE, tes isolasi.

- `aturan_gaji`: `pekerja_id`, `berlaku_dari date`, `jenis` (harian, mingguan, bulanan, bagi_hasil), `nominal bigint` (rupiah; untuk bagi hasil kosong), `persen_bp int` (basis poin, hanya bagi hasil), `izin_dibayar bool`, `sakit_dibayar bool`. Riwayat tidak ditimpa: aturan baru = baris baru; yang berlaku adalah baris dengan `berlaku_dari` terbesar ≤ awal periode.
- `kasbon`: `pekerja_id`, `jumlah`, `sisa`, `tanggal`, `catatan`, `pengeluaran_id` (kas keluar saat diberikan). `sisa` hanya berkurang lewat slip dibayar (dan naik lagi bila slip dibatalkan).
- `slip_gaji`: `pekerja_id`, `periode_awal`, `periode_akhir`, `jenis`, rincian beku (`gaji_pokok`, `potongan_absen`, `tambahan`, `potongan_manual`, `potongan_kasbon`, `total`, hitungan hari hadir/izin/sakit/alpa/terjadwal), `status` (draf, dibayar, dibatalkan), `pengeluaran_id`, `dibayar_oleh`, `dibayar_pada`. Slip draf tidak disimpan; baris tabel baru dibuat saat dibayar. Unik per pekerja dan `periode_awal` selama status dibayar.
- `slip_gaji_baris`: rincian beku per slip (jenis baris, keterangan, jumlah bertanda).

## API (kontrak dibekukan di PR sendiri)

Tag "Tim", fitur `workforce`, izin `tim.kelola`: `GET/PUT /workers/{id}/pay-rule`, `GET /payslips/preview?workerId&from&to` (hitung tanpa menyimpan, menerima baris manual di query body POST preview), `POST /payslips` (bayar), `POST /payslips/{id}/cancel` (sensitif), `GET /payslips`, `GET/POST /workers/{id}/advances`. Pekerja berakun: `GET /payslips/me` (hanya miliknya yang sudah dibayar; izin `absensi.mandiri`). Kode galat baru: `aturan_belum_ada`, `periode_beririsan`, `sudah_dibayar`, `kasbon_melebihi_sisa`, `periode_belum_selesai` (slip tidak boleh untuk periode yang belum berakhir, kecuali harian sampai hari ini).

## Layar web

Tab keempat "Gaji" di `/pedagang/tim`: daftar pekerja dengan aturan aktif, tombol "Atur gaji" (laci), pilih periode, kartu slip dengan rincian baris demi baris dan peringatan hari belum dicatat, tombol "Bayar gaji" (konfirmasi, 48px), kasbon per pekerja. Pekerja berakun melihat "Slip saya" di layar Absen. Teks Bahasa Indonesia "Anda"; gaji tetap "Dalam Pengembangan" di landing dan bantuan sampai selesai dan lulus gerbang.

## Urutan kerja

PR 1 skema + RLS + tes isolasi (migrasi 0063, perlu persetujuan PO). PR 2 hitung (modul murni di `packages/shared`, tes tabel angka dulu). PR 3 kontrak. PR 4 API. PR 5 web. Pada tahap eksekusi dijadikan satu branch `feat/tim-gaji` dengan commit per bagian, bila Anda setuju.

## Diserahkan kepada pelaksana

Nama kolom Drizzle bahasa Inggris, bentuk persis respons, cara menghitung omzet kotor dari query laporan kas yang ada, penataan layar, dan seed contoh.
