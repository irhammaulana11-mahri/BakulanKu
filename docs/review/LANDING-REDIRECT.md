# Review: aplikasi terpasang membuka lapak pengguna yang sudah login

Branch `feature/logged-in-landing-redirect`. Pembuat: Claude Code. Reviewer: Antigravity (baca-saja, keamanan dan kebenaran, 11 Des 2026).
Asal: temuan 1 di `docs/audit/pwa/2026-12-11-hp-nyata/HASIL.md`.

## Ringkasan perubahan
`InstalledAppEntry` di landing: hanya saat `display-mode: standalone`, memanggil `GET /v1/me` yang sudah ada; bila orangnya pemilik atau
karyawan sebuah toko, `router.replace('/pedagang/pesanan')`. Browser biasa tidak melakukan apa pun dan tidak membuat permintaan.
`start_url` tetap `/`. Tidak ada perubahan session, cookie, atau kode auth.

## Hasil uji pembuat
lint 0 peringatan, typecheck bersih, suite e2e 360px 363 dari 363 lulus (LCP 1776 ms), lalu 6 tes `landing-installed` lulus setelah saran review.
**Gerbang lokal penuh (`check-local.sh`) tidak dijalankan** atas arahan product owner (11 Des 2026): merge tanpa gerbang penuh.

## Review oleh Antigravity
Wajib: tidak ada. Status: **siap merge**. Tidak ada kebocoran data atau open redirect (target dikunci `/pedagang/pesanan`); 401, galat, dan
offline diam; tidak ada loop redirect; landing tetap statis untuk browser biasa; admin dan koordinator mendapat `stores: []` sehingga tetap di landing.

- Saran: tambah tes galat non-401 dan jaringan putus, dan ganti `waitForTimeout`. **Diperbaiki**.
- Saran: arahkan langsung ke `/pedagang/pesanan` (hemat satu perpindahan rute). **Diperbaiki**.
- Catatan (aturan 17): setiap `GET /v1/me` menjalankan `findSession()`, jadi membuka aplikasi terpasang memperbarui `lastActiveAt` bila lewat
  `SESSION_TOUCH_SECONDS`, dan sesi yang sudah kedaluwarsa dibersihkan (cookie dihapus, jawaban 401). Itu perilaku yang sama dengan masuk ke `/pedagang`; tidak ada perubahan kebijakan.
- Diketahui: pengguna sempat melihat landing sebentar selama `/v1/me` berjalan; perangkat yang jatuh ke `minimal-ui` tetap di landing (aman).
