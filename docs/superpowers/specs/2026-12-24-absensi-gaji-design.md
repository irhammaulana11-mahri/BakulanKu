# Absensi pekerja dan penggajian: rancangan

Status: menunggu persetujuan PO (24 Des 2026). Belum ada kode. Setiap tahap mengubah skema database, jadi tiap tahap diajukan lagi sebelum migrasinya ditulis (CLAUDE.md, "Selalu tunggu persetujuan product owner").

## Maksud

Pedagang pasar dan UMKM dengan jenis dagangan berbeda-beda mempekerjakan orang dengan cara berbeda: ada kasir yang memegang uang, helper yang hanya membantu, ada yang digaji harian, mingguan, bulanan, atau bagi hasil. Pemilik butuh mencatat siapa masuk, menghitung gaji dengan adil (termasuk potongan bila tidak masuk), dan melihat gaji itu di laporan kas dan laba rugi tanpa mencatat dua kali.

Permintaan PO (24 Des 2026), apa adanya:
1. Absensi fleksibel: dicatat pemilik, atau pekerja absen sendiri saat masuk ke lapak yang ditentukan dari akun pemilik. Pemilik menentukan siapa kasir (memegang transaksi keuangan), siapa helper, dan tugas lain.
2. Penggajian fleksibel: harian, mingguan, bulanan, atau bagi hasil, dengan potongan bagi yang tidak masuk.
3. Pengeluaran operasional tercatat di laporan kas dan laba rugi.
4. Usulan tambahan boleh, karena jenis pedagangnya beragam.

Keputusan PO: **mulai dari paket Pedagang** (Pedagang dan Juragan; tidak untuk Pemula).

## Tujuan, bukan tujuan, hal yang harus dihindari

Tujuan: absensi yang cukup mudah untuk pedagang di HP Android murah; gaji yang bisa dijelaskan angka demi angka kepada pekerja; satu pembayaran gaji menjadi satu pengeluaran dan satu catatan kas.

Bukan tujuan sekarang: pajak penghasilan (PPh 21), BPJS, absen dengan foto wajah atau pemetaan lokasi, transaksi offline (aturan 16), jadwal shift bertingkat, pembayaran gaji lewat transfer dari aplikasi.

Gagal walau secara teknis jalan: gaji pekerja terlihat oleh pekerja lain, koordinator pasar, atau admin tanpa akses support; hitungan gaji berubah diam-diam setelah dibayar; pembayaran gaji tercatat tanpa kas.

## Temuan tentang kondisi sekarang

- Karyawan adalah akun login (`anggota_toko`, peran `karyawan`, satu akun hanya di satu lapak). Batas akun karyawan: Pemula 1, Pedagang 1, Juragan 5 (`PLAN_LIMITS.employees`).
- Semua karyawan sudah boleh Kasir (`kasir.transaksi` ada di `STAFF_DEFAULTS`). Izin yang bisa diatur pemilik hanya empat (`GRANTABLE_PERMISSIONS`).
- Pengeluaran sudah masuk laporan kas dan laba rugi. Kategori tetap lima: kulakan, transport, retribusi, sewa_lapak, lainnya. Laporan laba rugi sudah memecah pengeluaran per kategori.
- Pembukuan kas dan `audit_log` append-only. Satu transaksi database untuk pengeluaran + kas (aturan 12).

## Pendekatan yang dipertimbangkan

1. **Modul "Tim" bertahap (dipilih).** Tiga tahap, masing-masing satu branch dan satu gerbang lokal. Tahap 1 sudah berguna sendiri.
2. **Satu PR besar.** Lebih cepat selesai di atas kertas, tetapi tidak bisa direview dalam 30 menit dan menyatukan data sensitif dengan perubahan UI.
3. **Hanya kategori pengeluaran "gaji".** Murah, tetapi tidak ada absensi, potongan, atau bagi hasil; pemilik tetap menghitung sendiri di kertas. Tidak memenuhi permintaan.

## Rancangan

### Pekerja terpisah dari akun login (keputusan perancang)

Tabel `pekerja` per lapak: nama, tugas, hari kerja, status aktif, dan penghubung opsional ke akun karyawan (`user_id`). Helper yang tidak punya HP tetap tercatat dan digaji. Bila pekerja punya akun, ia absen sendiri. Satu akun hanya terhubung ke satu pekerja.

### Tugas

Label bebas per pekerja (kasir, helper, penimbang, pengantar, atau yang diketik pemilik), disimpan sebagai teks pendek. **Tugas "kasir" adalah satu-satunya yang membuka izin transaksi keuangan di Kasir.** Perilaku sekarang (semua karyawan boleh Kasir) tidak diubah diam-diam: karyawan yang sudah ada tetap boleh, dan pemilik bisa mencabutnya. Ini keputusan perancang, tandai bila tidak sesuai.

### Absensi (Tahap 1)

- Satu baris per pekerja per hari: status `hadir`, `izin`, `sakit`, `alpa`, `libur`; jam masuk dan pulang opsional; catatan; siapa mencatat dan dari mana (`pemilik` atau `mandiri`).
- Pekerja dengan akun menekan Masuk dan Pulang di lapaknya sendiri. Absen mandiri hanya untuk dirinya, hanya di lapak tempat akunnya bekerja, hanya untuk hari ini (zona waktu toko, aturan data), tanpa lokasi atau foto.
- Pemilik mencatat atau mengoreksi untuk siapa pun dan tanggal mana pun. Koreksi mencatat nilai lama dan baru di `audit_log` (aksi sensitif, hanya pemilik).
- Rekap per pekerja per bulan: hari hadir, izin, sakit, alpa, jam kerja bila ada.
- Hari kerja per pekerja (mis. Senin sampai Sabtu) dan libur pasar menentukan hari mana yang dihitung sebagai "seharusnya masuk".

### Penggajian (Tahap 2)

- Aturan gaji per pekerja, berlaku dari tanggal tertentu (riwayat tidak ditimpa): `harian`, `mingguan`, `bulanan`, atau `bagi_hasil`, ditambah nominal atau persen.
- Potongan tidak masuk: per hari alpa = gaji pokok dibagi hari kerja periode (bulanan) atau tarif harian; izin dan sakit dapat diatur dibayar atau dipotong.
- Tambahan: bonus dan lembur sebagai baris manual. Kasbon (pinjaman pekerja) dicatat dan dipotong bertahap, karena umum di pasar.
- Satu **slip gaji** per pekerja per periode: rincian angka demi angka, dibekukan saat dibayar. Slip yang sudah dibayar tidak diubah; koreksi lewat slip pembalik (sama seperti kas).
- Membayar slip = satu transaksi database: slip menjadi `dibayar`, satu pengeluaran kategori `gaji`, satu baris kas keluar. Dicatat di `audit_log`.
- Bagi hasil: persen dari dasar tertentu pada periode itu. **Dasar (omzet atau laba) belum diputuskan, lihat pertanyaan terbuka.**

### Pengeluaran operasional (Tahap 3)

Kategori pengeluaran bertambah (gaji dipakai Tahap 2): listrik dan air, kemasan, perawatan, dan lainnya yang ternyata sering dipakai. Laporan kas dan laba rugi sudah memecah per kategori, jadi cukup menampilkannya. Rekap bulanan tim (hadir, gaji, kasbon) masuk di sini.

### Izin dan kerahasiaan

- Izin baru `tim.kelola` (hanya pemilik, tidak bisa diberikan, sensitif: audit lengkap termasuk yang ditolak) untuk pekerja, aturan gaji, koreksi absen, slip.
- Pekerja dengan akun hanya membaca absensi dan slip miliknya sendiri. RLS dan tes isolasi untuk setiap tabel baru dengan `toko_id`; FK gabungan `(id, toko_id)`.
- Koordinator pasar dan admin (tanpa akses support) tidak melihat apa pun dari ini. Nomor HP pekerja tidak masuk log.
- Fitur baru `workforce` di `canUse()` untuk Pedagang ke atas; API menegakkan, UI menyembunyikan. Pemula melihat petunjuk naik paket. Bila paket turun, data tetap tersimpan dan hanya bisa dilihat, tidak ditambah.

## Tahap

1. **Tahap 1:** tabel pekerja, tugas, absensi, absen mandiri, koreksi pemilik, rekap bulanan, fitur `workforce`, izin `tim.kelola`. Layar: Tim di menu pemilik, Absen di layar pekerja.
2. **Tahap 2:** aturan gaji, potongan, bonus, kasbon, slip, pembayaran (pengeluaran + kas), kategori `gaji`.
3. **Tahap 3:** kategori pengeluaran operasional tambahan dan rekap bulanan tim.

Tiap tahap: tes dulu, gerbang lokal lulus dan tercatat, UI 360px, tombol minimal 48px, teks Bahasa Indonesia dengan "Anda", satu PR kontrak OpenAPI pada satu waktu, klaim produk jujur (aturan 16), dan catatan di `docs/handoff.md`.

## Keputusan perancang yang bisa dikoreksi

- Pekerja boleh tanpa akun login.
- Tugas berupa teks bebas; hanya "kasir" yang berhubungan dengan izin Kasir; karyawan lama tetap boleh Kasir.
- Absen mandiri tanpa lokasi atau foto.
- Kasbon termasuk di Tahap 2.
- Pemula tidak mendapat fitur ini (keputusan PO).

## Pertanyaan terbuka untuk PO

1. **Batas jumlah pekerja per lapak.** Akun karyawan tetap 1 di Pedagang. Usulan perancang untuk catatan pekerja (termasuk yang tanpa akun): Pedagang 5 per lapak, Juragan 15 per lapak. Perlu angka dari PO.
2. **Dasar bagi hasil (Tahap 2):** persen dari omzet kotor, atau dari laba? Laba butuh HPP yang lengkap dan hanya akurat bila pedagang rajin mencatat kulakan. Tidak menghalangi Tahap 1.
