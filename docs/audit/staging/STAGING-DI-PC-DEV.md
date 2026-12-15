# Staging sementara di PC dev (keputusan PO, 15 Des 2026)

Staging untuk W-02 dan W-03 dipasang di PC dev, dipakai selama pentest, lalu dihapus lagi dengan `deploy/teardown.sh`. Berkas ini adalah runbook; semua perintah `sudo` dijalankan PO (agen tidak memegang akses root). Daftar periksa tetap `CHECKLIST.md`.

## Yang perlu dipahami sebelum mulai
- **Data terpisah dari dev.** Staging memakai klaster PostgreSQL 16 di port 5433 (sekarang `down`), database `bakulanku`, Redis database nomor 3. Database dev (port 5434) dan Redis dev tidak disentuh. Jangan arahkan `BK_DB_PORT` ke 5434: role `bakulanku_app` di sana milik dev, dan `setup.sh` akan menolaknya.
- **Port 4000 dan 3200 harus kosong.** Staging memakai 4000 (API) dan 3200 (web), sama dengan `pnpm dev` (4000) dan e2e (3200). Selama staging menyala, hentikan dev server di 4000 dan jalankan e2e dengan `E2E_PORT=3300`. Port 3000 dan 3100 tidak terpengaruh.
- **`/srv/data` harus titik mount** (backup tidak boleh jatuh ke disk utama). Di PC dev, pakai bind mount dari folder di drive data: lihat langkah 2.
- **Pentester butuh alamat HTTPS** yang bisa dijangkau dari luar (cookie `__Host-` mewajibkan HTTPS). Pilihan ada di bagian "Akses penguji". PC dev berisi hal lain (proyek lain, nginx milik aplikasi lain): lingkup pentest hanya aplikasi BakulanKu, dan semua layanan lain di PC ini di luar lingkup.
- **Backup tetap berisi data**, walau data uji. `teardown.sh` tidak menghapusnya; hapus sendiri setelah laporan diterima.

## Langkah (PO)
1. Hentikan dev server di 4000 (proses `pnpm dev` milik sendiri). Cek: `ss -ltn | grep -E ':(4000|3200)\b'` kosong.
2. Siapkan `/srv/data`:
   ```bash
   sudo mkdir -p /media/data/staging-data /srv/data
   sudo mount --bind /media/data/staging-data /srv/data
   findmnt /srv/data
   ```
   (Agar bertahan setelah reboot, tambahkan baris bind mount ke `/etc/fstab`; untuk staging sementara boleh diulang manual.)
3. Klaster PostgreSQL 16: `sudo pg_ctlcluster 16 main start`, lalu `pg_lsclusters` menunjukkan `online` di 5433.
4. Kode di tempat yang diminta skrip: `sudo mkdir -p /var/www/bakulanku && sudo git clone <repo> /var/www/bakulanku/src` (atau `deploy/bootstrap.sh <hostname>` yang melakukan 2–5 sekaligus, lihat README).
5. `sudo BK_DB_PORT=5433 /var/www/bakulanku/src/deploy/setup.sh <hostname>`, isi `WA_WAZAP_TOKEN` dan `WA_WAZAP_SESSION_ID` di `/etc/bakulanku/app.env` (boleh dikosongkan bila WhatsApp tidak dipakai; OTP login lewat WhatsApp tidak akan terkirim, jadi untuk uji sebaiknya diisi dengan sesi uji).
6. `sudo /var/www/bakulanku/src/deploy/update.sh`, lalu `sudo deploy/admin.sh` untuk admin pertama dan pasar.
7. Isi `CHECKLIST.md` (bagian B–D) menjadi `HASIL-<tanggal>.md`. Gerbang W-02: `check.sh` lulus dan `restore-test.sh` berhasil.

## Akses penguji (perlu keputusan PO)
- **A. Cloudflare Tunnel ke hostname khusus** (disarankan): `cloudflared` memetakan satu hostname ke `127.0.0.1:80` (nginx). Port PC tidak dibuka ke internet; tutup dengan menghapus hostname. Perlu `cloudflared` terpasang dan izin menambah hostname.
- **B. Penguji lewat VPN/SSH tunnel ke PC**: tanpa hostname publik, tetapi HTTPS lokal perlu sertifikat dan penguji masuk ke jaringan PC dev. Lebih berisiko bagi isi PC.
- Apa pun pilihannya: batasi ke IP penguji bila bisa (Cloudflare Access atau aturan firewall), dan nyalakan hanya selama jendela uji.

## Membersihkan (setelah laporan diterima dan temuan diuji ulang)
1. `sudo /var/www/bakulanku/src/deploy/teardown.sh` (minta mengetik nama database). Menghapus layanan, timer, situs nginx, database `bakulanku` dan lima role, Redis nomor 3, `/var/www/bakulanku` (kecuali `src`), `/etc/bakulanku`, dan tiga pengguna sistem.
2. Hapus hostname di Cloudflare Tunnel (atau aturan firewall/VPN).
3. `sudo umount /srv/data`, hapus `/media/data/staging-data` (berisi backup dan foto uji), dan hapus baris fstab bila ada.
4. `sudo pg_ctlcluster 16 main stop` bila klaster 16 tidak dipakai lagi.
5. Kembalikan dev server ke port 4000; catat tanggal pembersihan di `docs/handoff.md`.

`teardown.sh` hanya diuji sintaksnya (`bash -n`); belum pernah dijalankan sebagai root. Jalankan pertama kali dengan membaca daftar "Akan dihapus" dan jangan memakai `--yes` sampai yakin.
