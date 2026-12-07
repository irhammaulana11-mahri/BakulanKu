# T28 — TOTP untuk admin platform 🔒

Branch `feature/t28-totp`. Pembuat: Claude. Reviewer: Antigravity.
Rancangan: `docs/superpowers/specs/2026-12-08-totp-admin-design.md` (disetujui product owner).

## Isi

- Migrasi `0008`: tabel `admin_totp` (kunci terenkripsi AES-256-GCM, penanda kode terpakai) dan `sesi.totp_pada`.
  Aplikasi hanya boleh membaca kunci milik sendiri dan memajukan penandanya.
- API: `GET /v1/admin/totp`, `POST /v1/admin/totp/verify`; penjaga menolak semua rute admin lain tanpa kode yang
  masih berlaku (12 jam). 5 kode salah mengunci 15 menit; tiap percobaan masuk `audit_log`.
- Server: `admin:create` mencetak kunci sekali; `admin:reset-totp` untuk HP hilang. Env baru `TOTP_ENCRYPTION_KEY`.
- Web: layar isian kode di `/admin`.
- Alur penuh (`e2e-full`) kini memasukkan kode dari authenticator; bisa ditonton dengan `--headed` dan `E2E_SLOWMO`.

## Saat dipasang

1. Isi `TOTP_ENCRYPTION_KEY` (API tidak mau start tanpanya) — juga di `.env` lokal.
2. `pnpm db:migrate`.
3. Admin yang sudah ada: `admin:reset-totp -- --phone 08xx`, kalau tidak halaman admin menolaknya.

## Hasil

`pnpm check` 17/17, tes browser 128 lulus, alur penuh 6/6 (juga dengan browser terlihat), Semgrep 0 temuan.

## Review oleh Antigravity — 8 Desember 2026

Verdict: **siap merge**, tanpa temuan wajib atau saran (dicek: melewati faktor kedua, pakai ulang kode, kebocoran
kunci, RLS/grant, regresi login, kesesuaian rancangan).

| Temuan | Tingkat | Tindak lanjut |
|---|---|---|
| Tidak ada tombol Keluar di layar isian kode | kecil | diperbaiki, dengan tes |
| Percobaan sebelum kunci dibuat ikut mengurangi jatah 5 kali | kecil | dibiarkan: paling lama menunggu 15 menit, sekali saat pemasangan |
