# Rancangan: TOTP untuk admin platform (T28 🔒)

Status: **menunggu persetujuan product owner** (menyentuh auth dan skema DB). Belum ada kode.

## Tujuan

Nomor WhatsApp admin yang dibajak tidak cukup untuk membuka halaman admin (temuan O-2 di `docs/review/T28-owasp.md`).
Hanya admin platform. Pedagang dan pembeli tidak berubah.

## Pilihan cara

| Cara | Untung | Rugi |
|---|---|---|
| **A. TOTP** (aplikasi authenticator), dipilih | Sesuai rencana T28, tanpa biaya dan tanpa dependensi baru | Masih bisa kena situs tiruan |
| B. Passkey / WebAuthn | Tahan situs tiruan | Perlu pustaka, terikat domain, lebih rumit |
| C. Cloudflare Access di depan `/admin` | Hampir tanpa kode | Bergantung deploy; rute `/api/v1/admin` juga harus ditutup; identitas ke pihak ketiga |

## Cara kerja

1. **Pendaftaran perangkat lewat server, bukan web.** `admin:create` (dan `admin:reset-totp`) mencetak kunci dan tautan
   `otpauth://` sekali di terminal. Pembajak nomor tidak bisa mendaftarkan perangkatnya sendiri. HP hilang = jalankan
   `admin:reset-totp` di server; tidak ada kode cadangan.
2. Masuk tetap dengan OTP WhatsApp. Saat admin membuka halaman admin, diminta kode 6 angka dari authenticator.
3. Rute `auth: 'admin'` di penjaga menolak sesi yang belum melewati langkah itu. Admin yang belum punya kunci ditolak.
4. Berhasil atau gagal dicatat di `audit_log`. Maksimal 5 percobaan per 15 menit. Satu kode tidak bisa dipakai dua kali.
5. Verifikasi berlaku **12 jam**, setelah itu diminta lagi.

## Perubahan skema (migrasi `0008`)

- Tabel `admin_totp`: `user_id` (PK, ke `pengguna`), `kunci_terenkripsi`, `langkah_terakhir` (cegah pakai ulang),
  `dibuat_pada`. RLS: hanya baris milik pengguna itu sendiri.
- Kolom `sesi.totp_pada` (kapan sesi ini lolos TOTP).

Kunci disimpan terenkripsi AES-256-GCM dengan `TOTP_ENCRYPTION_KEY` dari environment.

## Yang berubah di kode

- API: `POST /v1/admin/totp/verify`, pemeriksaan di `guard.ts`, perintah CLI.
- Web: satu layar isian kode di `/admin`.
- Tes: vektor RFC 6238, pakai ulang kode, batas percobaan, sesi kedaluwarsa, non-admin, admin tanpa kunci.

## Setelah dipasang

Admin yang sudah ada harus menjalankan `admin:reset-totp` sekali, kalau tidak halaman admin menolaknya.
