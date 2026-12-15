# W-02: daftar periksa server staging

Disusun BK-BE (Claude Code), 8 Desember 2026; diperbarui 10 Desember 2026 (PostgreSQL, migrasi 0000–0016, WhatsApp per lapak, hasil pra-periksa server). **Dijalankan oleh Product Owner** di server; agen tidak memegang akses server atau secret produksi (CLAUDE.md #8). Sumber langkah: `deploy/README.md`. T29 baru boleh ditandai selesai setelah seluruh daftar ini terisi dengan bukti.

Cara mengisi: salin berkas ini ke `docs/audit/staging/HASIL-<tanggal>.md`, isi kolom *Hasil* dan *Bukti* (keluaran perintah, **tanpa** secret, nomor HP penuh, atau kunci). Jangan tempel isi `/etc/bakulanku/*.env`.

## Identitas uji

| Hal | Isi |
|---|---|
| Tanggal dan penguji | |
| Commit yang dipasang (`git -C /var/www/bakulanku/src rev-parse --short HEAD`) | |
| Hostname staging | |
| Versi Node / PostgreSQL / Redis / nginx | |

## 0. Pra-periksa server (10 Des 2026, dijalankan PO, hanya membaca)

Server staging adalah komputer yang sama dengan WAZAP dan aplikasi lain (`antrian`, `bimbel`, `default`, `wazap` di nginx), jadi **bukan server kosong**. Pemasangan lewat `deploy/bootstrap.sh` (sejak 10 Des aman untuk server yang sudah terisi: PostgreSQL 16 berdampingan, Redis dan Node yang sudah sesuai tidak diubah, Redis tidak di-restart), atau jalur manual `deploy/README.md`.

| Hal | Hasil pra-periksa | Penilaian |
|---|---|---|
| OS | Ubuntu 26.04.1 LTS | Didukung (Ubuntu) |
| `/srv/data` | partisi sendiri `sda1` 458G, kosong 434G, ter-mount | Lulus (syarat A2) |
| Node | `/usr/bin/node` v22.23.4 | Lulus (A1) |
| Redis | menjawab tanpa password, `maxmemory-policy noeviction`, keyspace kosong, hanya `127.0.0.1` | Lulus; WAZAP tampaknya tidak memakai Redis ini. `REDIS_URL` memakai database nomor 3 |
| Port 80 / 4000 / 3200 | hanya 80 (nginx) terpakai; 4000 dan 3200 kosong | Lulus |
| nginx | `nginx -t` sehat | Lulus |
| Alat (`rsync openssl nginx psql redis-cli curl npm git ss`) | tidak ada yang kurang | Lulus |
| RAM / disk | 30 GiB (25 GiB tersedia), `/` kosong 405G | Lulus untuk build Next.js |
| Cloudflare Tunnel | `cloudflared.service` berjalan | Perlu hostname baru (B5) |
| `/root/.ssh` | hanya `authorized_keys` dan `known_hosts` | **Belum ada deploy key** (A4) |
| **PostgreSQL** | **klaster 18 (port 5432), bukan 16** | **Perlu keputusan PO, lihat di bawah** |
| Role dan database `bakulanku*` | belum terjawab (sudo meminta kata sandi) | Ulangi dengan `sudo -u postgres psql ...` |

**Keputusan PO: PostgreSQL.** Proyek ini dibangun dan diuji di PostgreSQL 16 (CLAUDE.md), sedangkan server memakai 18 untuk aplikasi lain. Pilihan:
1. **PostgreSQL 16 berdampingan** di port lain (mis. 5433), lalu `BK_DB_PORT=5433 sudo -E deploy/setup.sh <host>`. Tidak menyentuh klaster 18. Perlu paket `postgresql-16` tersedia untuk Ubuntu 26.04 (cek `apt-cache policy postgresql-16`; bila tidak, sumber PGDG).
2. **Memakai klaster 18.** Migrasi, RLS, trigger dan seluruh tes belum pernah dijalankan di 18; lakukan hanya setelah `pnpm test` dan `pnpm test:e2e:full` dijalankan terhadap PostgreSQL 18 dan lulus. Backup memakai `pg_dump`/`pg_restore` dan `restore-test.sh` harus lulus di versi yang sama.

Diputuskan PO 10 Des 2026: pilihan 1. `bootstrap.sh` mencari klaster 16 lewat `pg_lsclusters`, memasangnya bila belum ada, dan menyimpan portnya di `/etc/bakulanku/deploy.conf` supaya `backup.sh`, `restore*.sh`, dan `admin.sh` memakai klaster yang sama. Periksa: `pg_lsclusters` memperlihatkan 16 dan 18 online di port berbeda; `cat /etc/bakulanku/deploy.conf`.

| Keputusan | Tanggal | PO |
|---|---|---|
| PostgreSQL untuk staging: **16 berdampingan di port lain (5433)**, klaster 18 tidak disentuh | 10 Des 2026 | PO |
| PostgreSQL untuk server pertama: **memakai klaster 18 yang sudah ada** (menggantikan keputusan 10 Des). Syarat dari bagian 0 dipenuhi 15 Des 2026: `db`, `api`, `worker`, `shared` lulus penuh di PostgreSQL 18.7 (2735 tes). `pnpm test:e2e:full` belum dijalankan di 18 | 15 Des 2026 | PO |

## A. Prasyarat

| # | Periksa | Hasil | Bukti |
|---|---|---|---|
| A1 | `which node` bukan di `/home` atau `/root`; Node 22 | | |
| A2 | `/srv/data` ter-mount dari drive kedua (`findmnt /srv/data`) | | |
| A3 | WAZAP: satu sesi `CONNECTED` dan satu API key scope `messages:send` (jangan catat key) | | |
| A4 | Deploy key GitHub hanya-baca: dibuat otomatis oleh `bootstrap.sh` (`/root/.ssh/bakulanku_deploy`, izin 600); skrip menampilkan kunci publik dan menunggu sampai dipasang di GitHub (repo Settings, Deploy keys, tanpa izin tulis). Kunci pribadi tidak ditaruh di `.env` dan tidak pernah ditampilkan | | |
| A5 | Hostname staging ditentukan, dan ada izin menambah public hostname di Cloudflare Tunnel yang berjalan | | |
| A6 | Pilihan PostgreSQL (bagian 0) diputuskan; `psql --version` dan `pg_lsclusters` dicatat | | |
| A7 | Role dan database `bakulanku*` belum ada (`setup.sh` berhenti bila sudah ada) | | |

## B. Pemasangan

| # | Periksa | Hasil | Bukti |
|---|---|---|---|
| B1 | `setup.sh <host>` selesai, atau berhenti sebelum mengubah apa pun dengan alasan jelas | | |
| B2 | `app.env` terisi (WA token, session id, `ALERT_PHONE`); izin berkas `600`, pemilik root | | `ls -l /etc/bakulanku` |
| B3 | `update.sh` selesai: build, migrasi `0000`–`0048` (`select count(*) from drizzle.__drizzle_migrations` sesuai jumlah berkas di `packages/db/migrations`), layanan menyala | | |
| B3a | Server baru lewat `setup.sh` sudah membuat login worker dan pasangan kunci WhatsApp lapak (`/etc/bakulanku/worker.env` berisi `WORKER_DATABASE_URL` dan `WA_SEAL_PRIVATE_KEYS`; `app.env` berisi `WA_SEAL_PUBLIC_KEY`). `add-worker-role.sh` dan `add-wa-seal-keys.sh` hanya untuk server lama. Jangan tempel isinya | | `ls -l /etc/bakulanku` |
| B4 | `systemctl status 'bakulanku-*'`: api, web, worker `active` | | |
| B5 | Cloudflare Tunnel hostname dan **Always Use HTTPS** aktif | | |
| B6 | Admin dibuat (`admin.sh buat-admin`), kunci authenticator disimpan aman; pasar dibuat | | |

## C. Gerbang (syarat G.1–G.3 keputusan PO)

| # | Periksa | Hasil | Bukti |
|---|---|---|---|
| C1 | `deploy/check.sh` keluar dengan kode 0 (`BK_NO_ALERT=1 sudo /var/www/bakulanku/src/deploy/check.sh; echo $?`). Catatan: skrip ini memeriksa layanan, `/health/ready`, halaman web, backup <26 jam, disk <90% | | keluaran + kode keluar |
| C2 | Ada minimal satu backup (`ls /srv/data/bakulanku/backup/db/*.dump`); timer backup aktif (`systemctl list-timers 'bakulanku-*'`) | | |
| C3 | `deploy/restore-test.sh` berhasil dan menampilkan hitungan toko/pengguna/pesanan/kas; database uji dibuang otomatis | | keluaran |
| C4 | Pemulihan konfigurasi: arsip `/srv/data/bakulanku/backup/config/etc-*.tar.gz` ada | | |
| C5 | Pemantau luar (mis. UptimeRobot) ke `/api/health/ready` aktif dan pernah mengirim peringatan uji | | |

## D. Pemeriksaan fungsional dan keamanan dasar

| # | Periksa | Hasil | Bukti |
|---|---|---|---|
| D1 | Alamat klien di `/var/log/nginx/bakulanku.access.log` adalah alamat HP (data seluler), bukan `127.0.0.1`/`10.x`, supaya rate limit per klien berlaku | | satu baris log, alamat disamarkan sebagian |
| D2 | Masuk admin lewat `/admin/masuk` (bukan `/masuk`): OTP WhatsApp, lalu kode authenticator di `/admin` | | |
| D3 | Pendaftaran pedagang → persetujuan admin → pesan WA link onboarding tiba | | |
| D4 | Alur penuh: isi barang → pesanan dari HP pembeli → konfirmasi → kode ambil → kas | | |
| D5 | Header respons: `curl -sI https://<host>/` memuat HSTS, `Content-Security-Policy`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer` | | |
| D6 | Cookie sesi `__Host-bk_session`: `HttpOnly; Secure; SameSite=Lax` (DevTools) | | |
| D7 | Port 3200 dan 4000 hanya `127.0.0.1` (`ss -ltn`) | | |
| D8 | Log tidak memuat nomor HP, OTP, atau token (`journalctl -u bakulanku-api -n 200` dicek manual) | | |
| D10 | WhatsApp lapak: pemilik toko memasang sesi WAZAP tokonya di Lainnya (kode WhatsApp segar), menekan **Uji kirim ke nomor saya**, pesan uji tiba, status menjadi Tersambung; lalu pesanan baru memberi pembeli pesan dari nomor toko. Lepas sesi mengembalikan ke nomor BakulanKu | | |
| D11 | Worker memakai login sendiri: `systemctl show bakulanku-worker -p User` berbeda dari API, dan `sudo -u bakulanku cat /etc/bakulanku/worker.env` ditolak | | |
| D12 | Pengingat tagihan (pukul 09.00 WIB): satu tagihan uji lewat jatuh tempo menghasilkan satu pesan berisi tautan Langganan, tanpa nomor rekening, dan tidak terkirim dua kali pada hari yang sama | | |
| D13 | Menu **Pencadangan** admin (migrasi 0047, rilis 15 Des 2026): ada baris `sebelum_migrasi` berhasil dari `update.sh`; tombol "Cadangkan sekarang" berubah ke berhasil dalam sekitar semenit; `systemctl list-timers 'bakulanku-backup*'` menampilkan timer permintaan (tiap menit) dan timer harian | | |
| D14 | Harga paket publik (migrasi 0046): landing dan `/bantuan` menampilkan harga dari `/admin/pengaturan`, atau "Harga belum diumumkan" bila belum diisi; `curl -s https://<host>/api/v1/plan-prices` mengembalikan daftar tanpa login | | |
| D15 | Nama toko unik (migrasi 0044): query nama kembar sebelum rilis kosong (`docs/review/ROLLOUT-SERVER-0027-0048.md`); mendaftar dengan nama toko yang sudah ada ditolak | | |
| D16 | Tabel `webhook_event` tertutup untuk role aplikasi (migrasi 0048): `select relrowsecurity from pg_class where relname='webhook_event'` bernilai `t`. |
| D9 | Mengubah rilis: `update.sh` gagal sengaja (mis. build rusak di cabang uji) membiarkan rilis lama berjalan | opsional | |

Rilis dari 0016 ke 0048 mengikuti `docs/review/ROLLOUT-SERVER-0027-0048.md`.

## E. Keputusan

| Gerbang | Terpenuhi? | Tanggal | Penanda tangan (PO) |
|---|---|---|---|
| Staging terpasang | | | |
| `check.sh` lulus | | | |
| `restore-test.sh` berhasil dan terdokumentasi | | | |

Temuan yang muncul menjadi task baru (bukan perubahan langsung pada `deploy/`; berkas itu berubah hanya atas permintaan PO, 🔒 deploy).

## Batas yang tetap berlaku
- Backup masih satu server (README "Batas yang perlu diketahui"): catat rencana salinan luar server.
- Foto belum ikut backup (fitur foto belum ada).
- Jangan ganti `TOTP_ENCRYPTION_KEY` tanpa `ganti-kunci` untuk semua admin.
