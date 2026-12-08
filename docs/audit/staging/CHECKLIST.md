# W-02: daftar periksa server staging

Disusun BK-BE (Claude Code), 8 Desember 2026. **Dijalankan oleh Product Owner** di server; agen tidak memegang akses server atau secret produksi (CLAUDE.md #8). Sumber langkah: `deploy/README.md`. T29 baru boleh ditandai selesai setelah seluruh daftar ini terisi dengan bukti.

Cara mengisi: salin berkas ini ke `docs/audit/staging/HASIL-<tanggal>.md`, isi kolom *Hasil* dan *Bukti* (keluaran perintah, **tanpa** secret, nomor HP penuh, atau kunci). Jangan tempel isi `/etc/bakulanku/*.env`.

## Identitas uji

| Hal | Isi |
|---|---|
| Tanggal dan penguji | |
| Commit yang dipasang (`git -C /opt/bakulanku/src rev-parse --short HEAD`) | |
| Hostname staging | |
| Versi Node / PostgreSQL / Redis / nginx | |

## A. Prasyarat

| # | Periksa | Hasil | Bukti |
|---|---|---|---|
| A1 | `which node` bukan di `/home` atau `/root`; Node 22 | | |
| A2 | `/srv/data` ter-mount dari drive kedua (`findmnt /srv/data`) | | |
| A3 | WAZAP: satu sesi `CONNECTED` dan satu API key scope `messages:send` (jangan catat key) | | |
| A4 | Deploy key GitHub hanya-baca terpasang untuk `root` | | |

## B. Pemasangan

| # | Periksa | Hasil | Bukti |
|---|---|---|---|
| B1 | `setup.sh <host>` selesai, atau berhenti sebelum mengubah apa pun dengan alasan jelas | | |
| B2 | `app.env` terisi (WA token, session id, `ALERT_PHONE`); izin berkas `600`, pemilik root | | `ls -l /etc/bakulanku` |
| B3 | `update.sh` selesai: build, migrasi `0000`–`0009`, layanan menyala | | |
| B4 | `systemctl status 'bakulanku-*'`: api, web, worker `active` | | |
| B5 | Cloudflare Tunnel hostname dan **Always Use HTTPS** aktif | | |
| B6 | Admin dibuat (`admin.sh buat-admin`), kunci authenticator disimpan aman; pasar dibuat | | |

## C. Gerbang (syarat G.1–G.3 keputusan PO)

| # | Periksa | Hasil | Bukti |
|---|---|---|---|
| C1 | `deploy/check.sh` keluar dengan kode 0 (`BK_NO_ALERT=1 sudo /opt/bakulanku/src/deploy/check.sh; echo $?`). Catatan: skrip ini memeriksa layanan, `/health/ready`, halaman web, backup <26 jam, disk <90% | | keluaran + kode keluar |
| C2 | Ada minimal satu backup (`ls /srv/data/bakulanku/backup/db/*.dump`); timer backup aktif (`systemctl list-timers 'bakulanku-*'`) | | |
| C3 | `deploy/restore-test.sh` berhasil dan menampilkan hitungan toko/pengguna/pesanan/kas; database uji dibuang otomatis | | keluaran |
| C4 | Pemulihan konfigurasi: arsip `/srv/data/bakulanku/backup/config/etc-*.tar.gz` ada | | |
| C5 | Pemantau luar (mis. UptimeRobot) ke `/api/health/ready` aktif dan pernah mengirim peringatan uji | | |

## D. Pemeriksaan fungsional dan keamanan dasar

| # | Periksa | Hasil | Bukti |
|---|---|---|---|
| D1 | Alamat klien di `/var/log/nginx/bakulanku.access.log` adalah alamat HP (data seluler), bukan `127.0.0.1`/`10.x`, supaya rate limit per klien berlaku | | satu baris log, alamat disamarkan sebagian |
| D2 | Masuk admin lewat OTP WhatsApp, lalu kode authenticator di `/admin` | | |
| D3 | Pendaftaran pedagang → persetujuan admin → pesan WA link onboarding tiba | | |
| D4 | Alur penuh: isi barang → pesanan dari HP pembeli → konfirmasi → kode ambil → kas | | |
| D5 | Header respons: `curl -sI https://<host>/` memuat HSTS, `Content-Security-Policy`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer` | | |
| D6 | Cookie sesi `__Host-bk_session`: `HttpOnly; Secure; SameSite=Lax` (DevTools) | | |
| D7 | Port 3200 dan 4000 hanya `127.0.0.1` (`ss -ltn`) | | |
| D8 | Log tidak memuat nomor HP, OTP, atau token (`journalctl -u bakulanku-api -n 200` dicek manual) | | |
| D9 | Mengubah rilis: `update.sh` gagal sengaja (mis. build rusak di cabang uji) membiarkan rilis lama berjalan | opsional | |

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
