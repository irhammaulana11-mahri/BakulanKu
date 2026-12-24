# Memasang BakulanKu di server (tanpa Docker)

Untuk Ubuntu dengan nginx, PostgreSQL, Redis, dan Cloudflare Tunnel yang dipakai bersama aplikasi lain.
Semua perintah dijalankan **di server** oleh pemilik server. Agen tidak memegang akses server atau secret produksi.

```
Cloudflare Tunnel → nginx :80 → web (Next) 127.0.0.1:3200 → API 127.0.0.1:4000
                                              worker ─┴─ PostgreSQL + Redis (nomor database sendiri)
```

| Tempat | Isi |
|---|---|
| `/var/www/bakulanku/src` | kode dari GitHub dan skrip deploy, milik root |
| `/var/www/bakulanku/releases` | hasil build tiap rilis (tiga terbaru disimpan), milik root |
| `/var/www/bakulanku/app` | penunjuk ke rilis yang sedang berjalan |
| `/etc/bakulanku` | `app.env`, `worker.env` (login database worker, hanya dibaca layanan worker) dan `migrate.env` (secret, dibuat otomatis) |
| `/srv/data/bakulanku/foto` | foto produk (`<toko>/<id>.jpg` atau `.webp`), ditulis API; `PHOTO_DIR` di `app.env` |
| `/srv/data/bakulanku/backup` | backup database dan konfigurasi, 3 kali sehari; semua disimpan 3 hari, lalu satu per hari sampai 14 hari, lalu satu per minggu sampai 8 minggu, selalu minimal 2 terbaru (`rotate-backups.sh`, hanya jalan setelah dump baru terbaca ulang); `backup/foto` menyalin foto yang belum ada (foto tidak pernah berubah, jadi salinan itu lengkap) |

## Pencadangan dari menu admin
Menu **Pencadangan** di panel admin menampilkan riwayat (harian, sebelum migrasi, atas permintaan) dan tombol "Cadangkan sekarang". Aplikasi
hanya mencatat permintaan di tabel `cadangan_database`; `bakulanku-backup-request.timer` (tiap 10 detik) menjalankan `backup-request.sh`, yang
membuat dump sebagai root lewat `backup.sh`. File dump **tidak** bisa diunduh lewat web (isinya data semua toko); ambil dari
`/srv/data/bakulanku/backup/db` lewat server. Server yang sudah terpasang cukup menjalankan `update.sh` (memasang unit baru).

### Jadwal, batas simpan, dan pemeriksaan dari menu (migrasi 0057)
Jam pencadangan (WIB, 1 sampai 6 jam) dan batas simpan dipilih admin di menu; disimpan di tabel `pengaturan_cadangan` (satu baris). Yang menjalankannya tetap skrip root:
- `bakulanku-backup-scheduled.timer` (tiap menit, menggantikan `bakulanku-backup.timer` tiga kali sehari yang dinonaktifkan `update.sh`) menjalankan `backup-scheduled.sh`: melapor ke menu bahwa penjadwal hidup, ruang disk bebas, dan ukuran database; lalu memulai satu backup `harian` bila ada jam yang lewat sejak yang terakhir (server mati lalu hidup: dikejar satu kali). Isi baris pengaturan tidak dipercaya: yang bukan daftar `HH:MM` persis membuatnya tidak melakukan apa pun. Slot terakhir dicatat di `backup/.last-scheduled-slot`.
- `rotate-backups.sh` membaca empat angka batas simpan dari tabel (di luar batas atau tabel belum ada: nilai bawaan 3, 17, 73, dan 2 terbaru), dan menandai baris riwayat yang berkasnya dihapus (`berkas_dihapus_pada`).
- Tombol "Periksa" di menu mengisi `verifikasi_status = 'diminta'`; `backup-request.sh` memanggil `verify-backup.sh`: berkas ada, ukuran dan checksum (`sha256`, dicatat `backup.sh`) sama dengan catatan, dan `pg_restore --list` bisa membacanya. Tidak memulihkan apa pun. Hasil dan catatan singkat ditulis ke baris riwayat.
- Aplikasi tetap tidak membaca atau menulis folder backup. Pemulihan, unduh, dan unggah dump tidak ada di menu (keputusan PO 16 Des 2026).

`update.sh` mengambil cadangan `sebelum_migrasi` lebih dulu, dan setelah rilis sehat menghapus cadangan `sebelum_migrasi` yang lebih lama (hanya yang terbaru disimpan, berkas konfigurasi pasangannya ikut). Cadangan terjadwal dan yang diminta dari menu mengikuti rotasi `rotate-backups.sh` (lihat tabel di atas). Riwayat di menu tidak dihapus.

## Server yang sudah terpasang sebelum login worker (W-07d 3x-0)
Jalankan sekali, sebelum `update.sh` yang membawa migrasi untuk worker: `sudo /var/www/bakulanku/src/deploy/add-worker-role.sh`.
Skrip membuat role `bakulanku_worker`, user `bakulanku-worker`, `worker.env`, dan memasang ulang unit worker. Pengembangan dengan volume
Docker lama: buat role itu dengan tangan, atau kosongkan `WORKER_DATABASE_URL` di `.env`.

## Satu perintah (server kosong atau yang sudah dipakai aplikasi lain)
Untuk Ubuntu atau Debian, `bootstrap.sh` memasang semuanya berurutan: PostgreSQL (klaster 18 atau 16 yang sudah menyala dipakai apa adanya; bila tidak ada, 16 dipasang berdampingan; port disimpan di `/etc/bakulanku/deploy.conf`), Redis (`noeviction`, tanpa restart bila sudah sesuai), nginx, Node 22 (dilewati bila sudah ada), kode dari GitHub (membuat kunci deploy dan menunjukkan kunci publiknya kalau belum ada), `setup.sh`, akses WAZAP
(token ditanyakan tanpa gema), `update.sh`, lalu admin dan pasar pertama. Dijalankan ulang, langkah yang sudah selesai dilewati.

```bash
scp deploy/bootstrap.sh server:/tmp/        # kode belum ada di server, jadi salin skripnya
sudo bash /tmp/bootstrap.sh bakulanku.contoh.id
```

Sisanya (Cloudflare Tunnel, pemeriksaan alamat IP, `restore-test.sh`, pemantau luar) dicetak di akhir dan tetap dikerjakan sendiri.

## Sebelum mulai

- Node 22 terpasang untuk seluruh sistem (`which node` bukan di dalam `/home` atau `/root`).
- `/srv/data` ter-mount dari drive kedua.
- Di dashboard WAZAP: satu sesi WhatsApp berstatus `CONNECTED`, dan satu API key dengan scope `messages:send`.
- Di GitHub: deploy key (hanya baca) untuk server, dipasang di akun `root`.

## Pemasangan pertama

```bash
sudo git clone git@github.com:irhammaulana11-mahri/BakulanKu.git /var/www/bakulanku/src
sudo /var/www/bakulanku/src/deploy/setup.sh bakulanku.bolinggo.org
sudo nano /etc/bakulanku/app.env          # WA_WAZAP_TOKEN, WA_WAZAP_SESSION_ID, ALERT_PHONE
sudo /var/www/bakulanku/src/deploy/update.sh      # build, migrasi, nyalakan, periksa
```

`setup.sh` berhenti **sebelum mengubah apa pun** kalau port, nama role, nama database, atau nomor database Redis
sudah dipakai.

Situs nginx mendengarkan di `127.0.0.1:80`, sama dengan situs lain di tunnel yang sama (nginx memilih server berdasarkan alamat dan port lebih dulu, baru nama; situs `listen 80` tidak akan pernah dijangkau di samping situs `127.0.0.1:80`). Hanya bila semua situs lain mendengarkan di semua alamat, pasang dengan `BK_LISTEN=80`.

Lalu di Cloudflare:

1. Tunnel → Public hostname: `bakulanku.bolinggo.org` → `http://localhost:80`.
2. SSL/TLS → Edge Certificates → **Always Use HTTPS** aktif.

Admin dan pasar (tanpa pasar, pedagang tidak bisa mendaftar):

```bash
sudo /var/www/bakulanku/src/deploy/admin.sh buat-admin --phone 08xxxxxxxxxx --name "Nama Anda" --email anda@contoh.id   # kata sandi ditanya di terminal; simpan kunci authenticator
sudo /var/www/bakulanku/src/deploy/admin.sh pasar "Nama pasar" "Kota"
```

## Wajib diperiksa setelah menyala

1. Buka `https://bakulanku.bolinggo.org` dari HP **dengan data seluler**, lalu
   `sudo tail -3 /var/log/nginx/bakulanku.access.log`. Alamat di awal baris harus alamat HP itu, **bukan**
   `127.0.0.1` atau `10.x`. Kalau bukan, batas OTP dipakai bersama semua orang: tambahkan alamat cloudflared ke
   `set_real_ip_from` di `/etc/nginx/sites-available/bakulanku`.
2. Masuk lewat halaman admin tersendiri, `https://<domain>/admin/masuk`, dengan email, kata sandi, dan kode authenticator (tanpa OTP WhatsApp). Halaman ini tidak ditautkan dari situs publik.
3. `sudo /var/www/bakulanku/src/deploy/restore-test.sh` — backup yang belum pernah dipulihkan belum bisa dipercaya.
4. Pasang pemantau dari luar (mis. UptimeRobot) ke `https://bakulanku.bolinggo.org/api/health/ready`. Pemeriksaan di
   server (tiap 5 menit, mengabari `ALERT_PHONE`) tidak bisa memberi tahu kalau servernya sendiri mati.

## Rilis berikutnya

```bash
sudo git -C /var/www/bakulanku/src pull --ff-only
sudo /var/www/bakulanku/src/deploy/update.sh      # backup dulu, baru migrasi
```

### Daftar periksa rilis

Sebelum:

1. Pastikan kode sudah di `origin/main` dan gerbang lokal lulus untuk commit itu. Pilih jam sepi: api, web, dan worker restart beberapa detik.
2. Pastikan salinan di server bersih dan lihat isi rilis:
   ```bash
   cd /var/www/bakulanku/src
   sudo git status -sb                      # harus bersih, tanpa perubahan lokal
   sudo git fetch
   sudo git log --oneline HEAD..origin/main
   ```
3. Cek migrasi baru. Kosong berarti tidak ada migrasi:
   ```bash
   sudo git diff --stat HEAD origin/main -- packages/db/migrations
   ```
4. Cek ruang disk untuk build dan cadangan: `df -h /var/www /srv/data`.
5. Cek `/etc/bakulanku/app.env`: `WA_WAZAP_TOKEN` dan `WA_WAZAP_SESSION_ID` wajib terisi (`update.sh` berhenti bila kosong). `NEXT_PUBLIC_MAPTILER_KEY` dibakukan saat build; bila kosong, peta menampilkan "peta tidak tersedia".

Memasang: jalankan dua perintah di atas. Keberhasilan ditandai baris terakhir `Rilis <commit> berjalan.` Urutan `update.sh`: build rilis baru di folder terpisah (rilis lama tetap melayani), cadangan `sebelum_migrasi`, migrasi, alihkan penunjuk `app`, restart api, web, worker, `check.sh`, lalu simpan tiga rilis terbaru.

Sesudah:

1. `systemctl status 'bakulanku-*'` dan `curl -fsS https://bakulanku.bolinggo.org/api/health/ready`.
2. Baca log: `journalctl -u bakulanku-api -u bakulanku-web -u bakulanku-worker -n 100`. Tidak boleh ada error berulang.
3. Buka aplikasi di HP (tutup lalu buka lagi PWA, atau muat ulang keras) dan coba fitur yang berubah di rilis itu.

Larangan: jangan `git pull --rebase`, `git reset --hard`, atau force di server.

## Kalau ada masalah

```bash
systemctl status 'bakulanku-*'
journalctl -u bakulanku-api -u bakulanku-web -u bakulanku-worker -n 100
```

Kalau `update.sh` gagal saat build atau migrasi, rilis lama tetap berjalan.

Kembali ke rilis sebelumnya: `sudo git -C /var/www/bakulanku/src checkout <commit>`, lalu `update.sh`. Migrasi database
tidak ikut mundur. Setelah itu salinan di server berada dalam detached HEAD: sebelum rilis berikutnya jalankan
`sudo git -C /var/www/bakulanku/src checkout main`.

Memulihkan database dari backup (**menimpa data sekarang**; data setelah waktu backup hilang):

```bash
sudo /var/www/bakulanku/src/deploy/restore.sh          # menampilkan daftar backup
sudo /var/www/bakulanku/src/deploy/restore.sh NAMA.dump
```

Kalau `/etc/bakulanku` ikut hilang, kembalikan dulu dari arsip terbaru, kalau tidak kunci admin tidak bisa dibuka:

```bash
sudo install -d -m 700 /etc/bakulanku
sudo sh -c 'tar -xzf "$(ls /srv/data/bakulanku/backup/config/etc-*.tar.gz | tail -1)" -C /etc/bakulanku'
```

## Batas yang perlu diketahui

- Backup ada di server yang sama (drive lain). Aman dari rusaknya satu drive, **tidak** aman kalau servernya hilang,
  terbakar, atau diretas. Salin berkala ke tempat lain.
- Folder foto ada di drive data dan **belum** ikut backup; atur saat fitur foto dibuat.
- Jangan ganti `TOTP_ENCRYPTION_KEY` kecuali siap menjalankan `ganti-kunci` untuk semua admin.

Satu pengecualian pada "tidak mengganggu aplikasi lain": `setup.sh` menambah satu situs nginx dan me-reload nginx.
