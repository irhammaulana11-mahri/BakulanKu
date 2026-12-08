# Audit keamanan baseline (SEC-00, tahap baca kode)

Tanggal: 8 Desember 2026 · Read-only · `286bf46`. Ini **bukan** pentest dan tidak menggantikan T30.

## 1. Cakupan

Dibaca/dijalankan: `guard.ts`, `session.ts`, `app.ts` (rate limit, origin, log redaction), `routes/contract.ts`, migrasi `0001`–`0009` (RLS, trigger, policy), `log-safe.ts`, `packages/payments/src/webhook.ts`, `next.config.ts`, `proxy.ts` (CSP), `public/sw.js`; seluruh suite tes (lihat BASELINE §3); `pnpm audit --prod`.

**Tidak diperiksa:** konfigurasi server nyata, secret produksi, backup/restore, `deploy/` di server, penyedia WA, Semgrep (tidak terpasang lokal; status CI tidak dapat dilihat), pembacaan ulang seluruh checklist OWASP, probing RLS dinamis di luar tes yang ada, isi `docs/review/T28-*.md` selain judulnya.

## 2. Kontrol yang terbukti (bukti: kode + tes lulus)

| Kontrol (aturan CLAUDE.md) | Bukti |
|---|---|
| Sesi: token acak, hanya SHA-256 disimpan; cookie `__Host-bk_session`, `HttpOnly; Secure; SameSite=Lax`; 30 hari; cabut satu/semua | `apps/api/src/session.ts` |
| Penjaga akses dari kontrak, berjalan sebelum validasi input: 401 → admin + TOTP 403 → bukan anggota 404 → izin 403 (diaudit bila sensitif) → paket 403 | `guard.ts`; tes menelusuri semua route (api 417 lulus) |
| Izin berbasis `hasPermission`, bukan nama peran | `guard.ts` memanggil `hasPermission`/`canUse` |
| RLS aktif; role aplikasi bukan pemilik tabel | 27 pernyataan ENABLE/FORCE RLS, banyak policy di `0001`–`0008`; `rls.test.ts`, `migration-owner.test.ts` lulus |
| Kas, piutang, audit_log, akses_support append-only + anti-TRUNCATE | trigger `tolak_perubahan` di `0001_security.sql` |
| Tembakau tak tampil publik; baris pesanan pembeli wajib `produk_id` (celah CR-01) | `0005_tembakau.sql`; `tobacco.test.ts` lulus |
| Pembatasan origin untuk request pengubah data | `app.ts` (cek `Origin` / `sec-fetch-site`) |
| Rate limit OTP minta/verifikasi/pendaftaran/TOTP, pembuatan pesanan 10/10 menit, aksi pedagang 30/10 menit, penyimpanan di Redis | `contract.ts`, `app.ts` |
| Log: body tidak dicatat; header cookie/authorization/x-order-token dan set-cookie disamarkan; galat DB dibersihkan dari nilai query | `app.ts`, `log-safe.ts` |
| Header: HSTS, nosniff, X-Frame-Options DENY, Referrer-Policy no-referrer, CSP dengan nonce per request | `next.config.ts`, `proxy.ts` |
| Service worker hanya cache `/offline`, tidak cache halaman/API | `public/sw.js` |
| Dependensi produksi | `pnpm audit --prod --audit-level high`: tidak ada kerentanan |
| OTP/TOTP ditangani; kunci TOTP terenkripsi | `otp.ts`, `totp.ts`, `0008_admin_totp.sql`, tes lulus |

## 3. Temuan

### SEC-01 · P0 (gerbang rilis) · Belum ada verifikasi server dan pentest independen
- **Bukti:** handoff §3: T30 "belum"; T29 "pemasangan dan pemeriksaan di server belum dilakukan".
- **Dampak:** tidak ada bukti bahwa konfigurasi produksi (TLS, firewall, backup/restore, role DB) sesuai. Jangan menyatakan siap produksi.
- **Saran:** product owner menjalankan `deploy/` pada server uji, jalankan `deploy/restore-test.sh` dan `deploy/check.sh`; jadwalkan T30 (login, kas, isolasi toko, order token). **Selesai bila:** hasil `check.sh` + uji pulihkan terdokumentasi; temuan kritis/tinggi T30 ditutup.

### SEC-02 · P1 (sebelum QRIS) · Webhook pembayaran belum tersambung
- **Lokasi:** `packages/payments/src/webhook.ts` (`InMemoryWebhookEventStore` "for tests only"; komentar: store berbasis database "phase 2"); tidak ada route webhook di `apps/api`.
- **Dampak:** aturan #7 (verifikasi tanda tangan, idempoten) hanya teruji di paket, belum di jalur API/DB. Saat QRIS diaktifkan, kas bisa ganda bila implementasi menyimpang.
- **Saran:** tabel klaim event + proses dalam satu transaksi dengan pencatatan kas; tes ganda/urutan terbalik/tanda tangan salah. 🔒 persetujuan product owner. **Ketergantungan:** keputusan fase QRIS. **Selesai bila:** tes duplikat + tanda tangan salah + gagal di tengah lulus.

### SEC-03 · P1 · Peran koordinator belum punya kode
- **Bukti:** `/koordinator` placeholder; tidak ada route API koordinator. Aturan #3 ("koordinator tidak boleh melihat keuangan toko") belum bisa diuji.
- **Saran:** saat dibangun, mulai dari tes penolakan (RLS/kontrak) sebelum UI. **Selesai bila:** tes menunjukkan koordinator 403/tanpa baris pada `kas`, `piutang`, laporan.

### SEC-04 · P2 · Umur sesi dan rotasi
- Sesi 30 hari tetap, tanpa batas tidak aktif/rotasi (`session.ts`). Pencabutan satu/semua ada. Perlu keputusan sebelum Android (penyimpanan token) dan untuk perangkat bersama di lapak.

### SEC-05 · P2 · Semgrep dan CI tidak terverifikasi dari sini
- Lihat BL-06. **Saran:** lihat hasil run terakhir di GitHub Actions sebelum klaim; tambahkan salinan hasil ke handoff.

### SEC-06 · P2 · Rate limit publik lain belum ditinjau
- Terverifikasi: OTP, verifikasi, pendaftaran, TOTP, buat pesanan, aksi pedagang tertentu. Katalog/toko publik dan jawaban pengganti: hanya limit global (nilai tidak saya telusuri). Tinjau pada SEC-00 lanjutan.

### SEC-07 · P2 · Privasi (UU PDP)
- Kebijakan privasi masih draf (T11, perlu persetujuan; `content/facts.ts` memuat nilai `null` seperti `qrisRefund`). Tes retensi ada (`retention.test.ts`, migrasi `0009`). Tidak ada pengiriman PII ke pihak ketiga yang saya temukan selain WA (WAZAP/Cloud API) dan Xendit (sandbox), sesuai PRD; **tidak diperiksa penuh**.

### SEC-08 · P2 · Hygiene repo
- `apps/web/AGENTS.md` dan `BakulanKu.zip` tidak terlacak; pastikan zip tidak ikut commit (bisa memuat dokumen/atau data). Tidak ada secret yang saya lihat di `.env.example`; `.env` lokal berisi nilai dev dan tidak terlacak.

## 4. Ringkasan prioritas

| Prioritas | Item |
|---|---|
| P0 | SEC-01 |
| P1 | SEC-02 (sebelum QRIS), SEC-03 (sebelum koordinator) |
| P2 | SEC-04, SEC-05, SEC-06, SEC-07, SEC-08 |

Tidak ada kerentanan eksploitabel baru yang saya temukan pada kode yang dibaca; ini keterbatasan metode (baca + tes yang ada), bukan jaminan.
