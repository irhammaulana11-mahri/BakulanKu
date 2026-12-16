# Backup terjadwal dan verifikasi dari menu admin (desain)

Status: **menunggu persetujuan PO** (ada perubahan skema DB). Tanggal: 16 Des 2026.

## Latar dan batas
Menu Pencadangan sekarang hanya menampilkan riwayat dan tombol "Cadangkan sekarang". Jadwal (3 kali sehari, 01.30, 11.30, 18.30 WIB) dan retensi tertanam di `bakulanku-backup.timer` dan `rotate-backups.sh`. Acuan tampilan dan alur: menu backup di `BIMBEL-RENG-KRAKSAAN` (`BackupController`, `BackupService`, `BackupPage.jsx`).

Keputusan PO (16 Des 2026): tiru **jadwal dan retensi dari menu** serta **verifikasi backup**. Lokasi penyimpanan tetap `/srv/data/bakulanku/backup`.

**Bukan bagian ini:** pemulihan dari menu, unduh, dan unggah berkas backup. Dump berisi data semua toko; aplikasi tidak boleh membaca atau menulis folder backup. Semua pekerjaan berkas tetap dilakukan skrip root di server. Aplikasi hanya mencatat pengaturan dan permintaan.

## Pendekatan
A. **Pengaturan di DB, penjadwal skrip tiap menit (dipilih).** Mirip `backup:scheduled` di bimbel. Skrip root membaca pengaturan, menjalankan `backup.sh` bila ada slot jatuh tempo. Admin mengubah jadwal tanpa akses server. Biaya: satu timer per menit dan satu tabel.
B. Aplikasi menulis berkas timer systemd. Ditolak: aplikasi akan punya hak menulis konfigurasi root.
C. Jadwal tetap, hanya retensi dari menu. Ditolak: tidak memenuhi permintaan jadwal dari menu.

## Skema (migrasi 0057, perlu persetujuan PO)
**`pengaturan_cadangan`** (satu baris, `id = 1` dengan CHECK; bukan tabel per toko, tanpa `toko_id`):
- `aktif boolean` (default true)
- `jam_jalan text[]` jam HH:MM WIB, 1 sampai 6 isian, default `{01:30,11:30,18:30}`
- `simpan_semua_hari int` (default 3, 1..30), `simpan_harian_hari int` (default 17, 3..90, lebih besar dari yang pertama), `simpan_mingguan_hari int` (default 73, 14..365, lebih besar dari yang kedua), `simpan_terbaru int` (default 2, 2..20)
- `diubah_oleh uuid`, `diubah_pada timestamptz`
- `penjadwal_hidup_pada timestamptz`, `ruang_disk_bebas_bytes bigint`, `ukuran_database_bytes bigint`: ditulis oleh skrip, dibaca aplikasi untuk peringatan "penjadwal tidak berjalan" dan kartu sisa disk.
- RLS: SELECT dan UPDATE hanya `app_is_admin()`. GRANT UPDATE kolom `aktif, jam_jalan, simpan_*, diubah_*` saja untuk `bakulanku_app`; kolom yang ditulis skrip tidak bisa diubah aplikasi.

**`cadangan_database`** (tambahan kolom, skrip yang menulis):
- `sha256 text`, `berkas_dihapus_pada timestamptz` (rotasi menandai, riwayat tidak dihapus)
- `verifikasi_status text` (`diminta|berjalan|lolos|gagal`, null = belum), `verifikasi_diminta_oleh uuid`, `verifikasi_pada timestamptz`, `verifikasi_catatan text`
- GRANT UPDATE hanya kolom `verifikasi_status` dan `verifikasi_diminta_oleh` untuk app, dan policy hanya mengizinkan transisi null/`lolos`/`gagal` menjadi `diminta` pada baris yang berkasnya masih ada.
- Tes isolasi RLS: non-admin tidak melihat dan tidak mengubah.

## Alur
1. **Jadwal.** `bakulanku-backup-scheduler.timer` tiap menit menjalankan `backup-scheduled.sh`: memperbarui `penjadwal_hidup_pada`, membaca pengaturan (nilai divalidasi ulang di skrip: regex jam, rentang angka, karena dianggap tidak tepercaya), bila `aktif` dan ada slot WIB yang lewat tanpa backup `harian` setelahnya, jalankan `backup.sh` jenis `harian`. `bakulanku-backup.timer` lama dinonaktifkan oleh `update.sh`. Server yang tertinggal (mati lalu hidup) mengejar satu backup, tidak banyak.
2. **Retensi.** `rotate-backups.sh` membaca empat angka dari tabel (bukan konstanta) dengan nilai bawaan yang sama bila tabel tidak terbaca. Batas bawah di DB mencegah pengaturan yang menghapus semuanya (minimal 2 terbaru selalu ada).
3. **Verifikasi.** Admin menekan "Periksa" pada satu baris. API mengisi `verifikasi_status = 'diminta'`. `backup-request.sh` (timer yang sama) menjalankan `verify-backup.sh`: berkas ada, ukuran sama dengan catatan, `sha256` sama (backup lama tanpa `sha256`: lewati langkah itu dan catat), dan `pg_restore --list` terbaca. Hasil `lolos` atau `gagal` dengan catatan. Satu verifikasi pada satu waktu. Pemulihan percobaan penuh tetap `restore-test.sh` manual.
4. **Ringkasan.** `GET /v1/admin/backups` menambah: backup terakhir berhasil, jadwal berikutnya (dihitung API dari `jam_jalan`), ruang disk bebas, ukuran total berkas, peringatan penjadwal mati (tidak hidup lebih dari 5 menit) dan backup lama (lebih dari 36 jam, sudah ada).

## Kontrak API (satu PR kontrak; UI menunggu beku)
- `GET /v1/admin/backups` ditambah `summary` dan per baris `verification`, `fileRemoved`.
- `GET /v1/admin/backups/settings` dan `PUT /v1/admin/backups/settings` (body zod, ketat, pesan Indonesia, "Anda").
- `POST /v1/admin/backups/:id/verify` (409 `verifikasi_berjalan`, 404 bila berkas sudah dihapus).
- Semua aksi tercatat di `audit_log` (`cadangan.pengaturan_diubah`, `cadangan.verifikasi_diminta`), termasuk yang ditolak.

## UI (Antigravity setelah kontrak beku)
Kartu ringkasan, panel pengaturan (aktif, jam, retensi) dengan penjelasan akibat retensi dalam bahasa sehari-hari, tombol Periksa per baris dengan status, peringatan penjadwal mati. Target sentuh 48px, 360 sampai 390px, tanpa klaim fitur yang belum ada.

## Tes
API: validasi batas, hanya admin, audit termasuk ditolak, transisi verifikasi, ringkasan. DB: RLS dan GRANT kolom. Skrip (bash, dengan `BK_SKIP_MOUNT_CHECK` dan folder percobaan): slot jatuh tempo, nilai pengaturan jahat ditolak, retensi dari tabel, verifikasi berkas rusak. e2e UI dengan API tiruan.

## Risiko
Retensi yang terlalu pendek menghapus backup lebih cepat: dibatasi bawah di DB dan skrip, tercatat di audit. Penjadwal per menit adalah satu titik gagal: dijaga `penjadwal_hidup_pada` dan `bakulanku-check.timer` yang sudah ada.
