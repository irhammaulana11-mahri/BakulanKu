# T28 — perbaikan temuan OWASP 🔒

Branch `fix/t28-temuan-owasp`. Pembuat: Claude. Reviewer: Antigravity. Rincian per temuan di `T28-owasp.md`.

## Isi

- Auth: cookie `__Host-bk_session` (semua sesi lama harus masuk lagi), `POST /v1/auth/logout-all`.
- Skema: migrasi `0009`, fungsi `bersihkan_data_kedaluwarsa()` (SECURITY DEFINER, masa simpan tertanam).
- Worker: sekarang tersambung ke database (`DATABASE_URL`, role terbatas) untuk pembersihan tiap malam 02.30 WIB.
- API: `TRUSTED_PROXY_HOPS` wajib di produksi; `/health/ready`.
- Web: header HSTS; tombol Keluar dan "Keluar dari semua HP" di Lainnya.

## Hasil

`pnpm check` 17/17, tes browser 130 lulus, alur penuh 6/6 (cookie baru diterima Chromium di localhost), Semgrep 0.

## Review oleh Antigravity — 8 Desember 2026

Verdict: **siap merge**, tanpa temuan wajib.

| Temuan | Tingkat | Tindak lanjut |
|---|---|---|
| Log tugas terjadwal yang gagal bisa membawa nilai query | saran | diperbaiki: penyaring log dipindah ke `packages/db`, dipakai API dan worker, dengan tes |
| Pengantar `api.md` masih menyebut cookie lama | kecil | diperbaiki |
