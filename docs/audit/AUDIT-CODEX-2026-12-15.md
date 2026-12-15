# Audit independen oleh Codex (15 Des 2026): laporan dan penilaian

Codex (OpenAI, mode baca-saja, commit `3f7b9ca`) mengaudit repo tanpa diberi temuan audit internal. Laporan aslinya ada di bagian bawah, tidak diubah. Di sini penilaian BK-ORCH atas tiap temuan, setelah saya cocokkan dengan kode dan keputusan PO.

| ID Codex | Penilaian | Alasan |
|---|---|---|
| BK-AUD-01 (Pemula punya fitur Pedagang) | **Bukan celah; dokumen yang tertinggal** | Keputusan PO 12 dan 13 Des 2026: Pemula memiliki semua fitur Pedagang kecuali laporan stok; yang membedakan hanya 100 transaksi per bulan dan 100 produk (`plans.ts:14-23`, `docs/handoff.md` baris 429). Kode sudah benar. Yang salah adalah **aturan 14 di `CLAUDE.md`**, yang masih memuat aturan lama (multi-satuan, grosir, kulakan, opname mulai Pedagang). |
| BK-AUD-02 (landing menyebut "Semua fitur Pedagang") | **Bukan masalah** | Sesuai keputusan PO di atas. |
| BK-AUD-03 (UUID pendaftaran sebagai rahasia) | Info, sudah ditangani | UUID acak; disimpan di `sessionStorage` dan tidak di URL; status pendaftaran dibatasi laju global. Tidak ada tindakan, kecuali memastikan tidak masuk log (sudah, lihat `AUDIT-ULANG-BACKEND.md`). |

## Perbandingan dengan audit internal
- Codex **tidak menemukan** celah isolasi, otorisasi, uang, atau autentikasi; sejalan dengan audit internal dan Antigravity.
- Codex **tidak menemukan** temuan yang ada di audit internal: batas unggah nginx (BE-04), peta Google dan privasi (MAP-01, sudah diperbaiki), blokir nomor tanpa re-auth (BE-01), pengirim WAZAP tanpa penjaga SSRF (BE-03), `webhook_event` tanpa RLS (DB-01). Artinya pemindaian satu auditor tidak cukup; ketiga sumber saling melengkapi.
- Satu temuan baru yang berguna dari Codex: **`CLAUDE.md` aturan 14 tertinggal dari keputusan PO**. `AGENTS.md` adalah salinannya (`pnpm sync:agents`), jadi keduanya perlu diperbarui.
- Vonis "BELUM SIAP" Codex bertumpu pada prasyarat pilot yang memang belum terpenuhi (staging, `check.sh`, restore test, pentest independen), bukan pada kerentanan kode.

---

# Laporan Audit Keamanan & Kualitas BakulanKu

## Temuan

| ID | Severity | File:line | Problem | Impact | Suggested fix |
|---|---|---|---|---|---|
| BK-AUD-01 | Tinggi | [packages/shared/src/plans.ts:14-23](/media/data/PROJECT/BakulanKu-bayar/packages/shared/src/plans.ts:14) | Paket `Pemula` memasukkan `multi_unit`, `wholesale_price`, `purchasing`, dan `stock_opname`. Ini bertentangan langsung dengan aturan 14 yang menetapkan fitur tersebut mulai paket Pedagang. | Pengguna paket gratis dapat memakai fitur berbayar jika API memakai `canUse()` ini. Ini merupakan bypass entitlement dan berpotensi menyebabkan kerugian bisnis. | Hapus fitur tersebut dari `PEMULA`; tambahkan tes kontrak untuk memastikan `canUse()` menolak fitur itu pada Pemula. |
| BK-AUD-02 | Sedang | [apps/web/src/content/plans.tsx:54-59](/media/data/PROJECT/BakulanKu-bayar/apps/web/src/content/plans.tsx:54) | Landing page menampilkan multi-satuan, harga grosir, kulakan/HPP, stok opname, dan peringatan stok sebagai tersedia untuk semua paket. Baris 11 juga menyatakan Pemula memiliki “Semua fitur Pedagang”. | Klaim produk tidak sesuai aturan 14 dan dapat menyesatkan pedagang tentang fitur yang didapat pada paket Pemula. | Tampilkan fitur tersebut hanya mulai Pedagang. Jangan gunakan “Semua fitur Pedagang” untuk Pemula. Tambahkan tes snapshot/komponen untuk matriks paket. |
| BK-AUD-03 | Info | [apps/api/src/routes/registration.ts:2-4](/media/data/PROJECT/BakulanKu-bayar/apps/api/src/routes/registration.ts:2) | Status pendaftaran dan foto diakses berdasarkan UUID pendaftaran sebagai bearer secret. Desain ini konsisten dengan komentar dan RLS, tetapi keamanan akhirnya bergantung pada kerahasiaan UUID yang dikirim ke browser. | Jika UUID pendaftaran bocor, status pendaftaran dapat dibaca dan foto dapat diganti selama status masih menunggu OTP. | Perlu dipastikan melalui threat model/tes bahwa UUID tidak masuk log, analytics, referer, atau URL pihak ketiga. |

## Yang diperiksa dan tampak sound

- Guard route memeriksa session, admin/TOTP, membership toko, permission, paket, dan re-authentication di [apps/api/src/guard.ts:69-113](/media/data/PROJECT/BakulanKu-bayar/apps/api/src/guard.ts:69).
- Query tenant memakai `withContext()` dan mengatur `app.user_id`, `app.toko_id`, serta token order di [packages/db/src/context.ts:18-31](/media/data/PROJECT/BakulanKu-bayar/packages/db/src/context.ts:18).
- RLS utama dan fungsi scope toko tersedia di [packages/db/migrations/0001_security.sql:20-39](/media/data/PROJECT/BakulanKu-bayar/packages/db/migrations/0001_security.sql:20).
- Admin hanya membuka jumlah pesanan melalui akses support berbatas waktu di [apps/api/src/routes/admin-support.ts:79-110](/media/data/PROJECT/BakulanKu-bayar/apps/api/src/routes/admin-support.ts:79).
- Buku kas, piutang, audit log, dan mutasi stok memiliki perlindungan append-only di [packages/db/migrations/0001_security.sql:186-226](/media/data/PROJECT/BakulanKu-bayar/packages/db/migrations/0001_security.sql:186) dan [packages/db/migrations/0003_stok.sql:54-80](/media/data/PROJECT/BakulanKu-bayar/packages/db/migrations/0003_stok.sql:54).
- Stok menggunakan row lock saat saldo diterapkan; transaksi Kasir juga menggunakan advisory lock dan idempotency key di [apps/api/src/routes/pos-sales.ts:179-235](/media/data/PROJECT/BakulanKu-bayar/apps/api/src/routes/pos-sales.ts:179).
- OTP memakai Redis TTL, pembatas percobaan, dan hash HMAC di [apps/api/src/otp.ts:63-89](/media/data/PROJECT/BakulanKu-bayar/apps/api/src/otp.ts:63).
- Cookie session memakai `HttpOnly`, `Secure`, `SameSite=Lax` di [apps/api/src/session.ts:24-26](/media/data/PROJECT/BakulanKu-bayar/apps/api/src/session.ts:24).
- Token order disimpan pada URL fragment, bukan query string, sehingga tidak dikirim dalam HTTP request di [apps/web/src/lib/buyer/order-status.ts:18-27](/media/data/PROJECT/BakulanKu-bayar/apps/web/src/lib/buyer/order-status.ts:18).
- Service worker hanya menyimpan halaman offline dan stylesheet; API serta halaman berisi data pribadi tidak dicache di [apps/web/public/sw.js:1-4](/media/data/PROJECT/BakulanKu-bayar/apps/web/public/sw.js:1).
- CSP menetapkan nonce, `object-src 'none'`, `base-uri 'self'`, dan `frame-ancestors 'none'` di [apps/web/src/lib/csp.ts:11-30](/media/data/PROJECT/BakulanKu-bayar/apps/web/src/lib/csp.ts:11).
- Deploy memisahkan user API, worker, dan build; secret worker dipisahkan dari API di [deploy/systemd/bakulanku-worker.service:7-24](/media/data/PROJECT/BakulanKu-bayar/deploy/systemd/bakulanku-worker.service:7).
- Skrip deploy tidak membaca `.env` repo dan menggunakan file secret server melalui `EnvironmentFile`.

## Yang tidak dapat diperiksa

- Tidak menjalankan migrasi, test, build, E2E, atau koneksi database/Redis karena audit diminta read-only.
- Tidak memverifikasi konfigurasi produksi, hak filesystem aktual, binding Redis/PostgreSQL, Cloudflare Tunnel, backup restore, atau lokasi penyimpanan data Indonesia.
- Tidak membaca `.env`, secret, atau menghubungi jaringan.
- Tidak dapat memastikan seluruh kebijakan RLS lulus pada database yang sudah dimigrasikan; hanya inspeksi statis terhadap migrasi dan schema.
- Tidak dapat memverifikasi prasyarat pilot pada staging: `deploy/check.sh`, restore test, `scripts/check-local.sh --record`, dan pentest independen.

VERDICT: BELUM SIAP