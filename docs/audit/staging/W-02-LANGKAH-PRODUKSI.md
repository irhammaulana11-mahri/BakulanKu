# W-02: urutan pemasangan di server (produksi masih kosong)

Disusun BK-BE, 15 Des 2026. **Dijalankan oleh PO di server**; agen tidak punya akses server atau secret (aturan 8). Berkas ini hanya urutan kerja.
Daftar periksa yang diisi tetap `CHECKLIST.md` (salin ke `HASIL-<tanggal>.md`). Kode yang dipasang: `main` terbaru (migrasi `0000`–`0048`, 49 berkas).
PostgreSQL: dipakai klaster 18 yang sudah ada (keputusan PO 15 Des 2026), tidak memasang 16.
Karena servernya dipakai bersama WAZAP dan aplikasi lain, `bootstrap.sh` dan `setup.sh` berhenti **sebelum mengubah apa pun** bila ada yang bentrok.

## Siapkan dulu (tanpa menyentuh server)
| # | Hal | Dari siapa |
|---|---|---|
| 1 | Hostname, mis. `bakulanku.bolinggo.org`, dan izin menambah public hostname di Cloudflare Tunnel | PO |
| 2 | WAZAP: satu sesi `CONNECTED` dan satu API key scope `messages:send` (jangan dikirim ke agen) | PO |
| 3 | Nomor `ALERT_PHONE` untuk peringatan server | PO |
| 4 | Nomor HP, nama, dan email admin pertama; kata sandi dipilih saat dibuat; satu HP dengan aplikasi authenticator | PO |
| 5 | Nama pasar pertama dan kotanya (tanpa pasar, pedagang tidak bisa mendaftar) | PO |
| 6 | Akun UptimeRobot (atau sejenis) untuk `/api/health/ready` | PO |

## Urutan di server
1. **Pasang.** `scp deploy/bootstrap.sh server:/tmp/` lalu `sudo bash /tmp/bootstrap.sh <hostname>`. Skrip menampilkan kunci publik deploy key: pasang di GitHub (repo, Settings, Deploy keys, hanya baca), lalu skrip melanjutkan. Token WAZAP ditanyakan tanpa gema.
2. **Cloudflare.** Tunnel, Public hostname `<hostname>` ke `http://localhost:80`; SSL/TLS, Always Use HTTPS aktif.
3. **Alamat IP asli.** Buka situs dari HP dengan data seluler, lalu `sudo tail -3 /var/log/nginx/bakulanku.access.log`. Alamat di awal baris harus alamat HP, bukan `127.0.0.1` atau `10.x`. Bila bukan, batas OTP dipakai bersama semua orang: tambahkan alamat cloudflared ke `set_real_ip_from` di `/etc/nginx/sites-available/bakulanku`.
4. **Unggahan 5 MB lewat nginx (BE-04).** Dari situs, daftar sebagai pedagang uji sampai langkah foto lapak dan unggah foto sekitar 4–5 MB. Harus berhasil, bukan 413. Satu foto di atas 8 MB harus ditolak dengan pesan yang jelas.
5. **Masuk admin.** `https://<hostname>/admin/masuk` dengan email, kata sandi, dan kode authenticator (tanpa OTP WhatsApp).
6. **Cadangan dan pulih.** Di menu Pencadangan tekan "Cadangkan sekarang" (baris `atas_permintaan` berhasil dalam sekitar 1 menit), lalu `sudo /var/www/bakulanku/src/deploy/restore-test.sh`. Cadangan yang belum pernah dipulihkan belum bisa dipercaya.
7. **Pemeriksaan otomatis.** `sudo /var/www/bakulanku/src/deploy/check.sh`; simpan keluarannya.
8. **Pemantau luar.** Pasang UptimeRobot ke `https://<hostname>/api/health/ready`.
9. **WAZAP (untuk BE-03).** Catat apakah alamat WAZAP di `app.env` berupa nama yang menunjuk alamat publik atau alamat lokal (`127.0.0.1`). Kirim hasilnya ke agen (alamat saja, tanpa token); itu menentukan apakah penjaga alamat WAZAP bisa diaktifkan.

## Bukti yang dikumpulkan
Salin `CHECKLIST.md` ke `HASIL-<tanggal>.md` dan isi **Hasil** dan **Bukti** (keluaran perintah, tanpa secret, tanpa nomor HP penuh, tanpa isi `/etc/bakulanku`). Butir yang paling penting: B3 (jumlah migrasi 49), D13 (menu Pencadangan), D16 (RLS `webhook_event`), unggahan 5 MB (langkah 4), `restore-test.sh`, `check.sh`.

## Sebelum pentest (W-03) dan sebelum buka untuk pedagang
- Pentest boleh di server ini selama masih kosong (`W-03-LINGKUP.md` perlu nama penguji, tanggal, hostname, dan alamat IP penguji).
- Sesudah pentest: kosongkan data uji dan **ganti semua secret** (`TOTP_ENCRYPTION_KEY` lewat `ganti-kunci` bila perlu, token WAZAP, kata sandi admin), lalu buat ulang admin dan pasar.
- Jangan membuka untuk pedagang nyata sebelum W-02, W-03 dan persetujuan PO tercatat.

## Kalau salah
`sudo bash /var/www/bakulanku/src/deploy/teardown.sh` membersihkan pemasangan (meminta mengetik nama database; cadangan dan `src` dipertahankan). Aplikasi lain tidak disentuh.
