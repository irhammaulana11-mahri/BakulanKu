# T28 — tinjauan OWASP Top 10 (2021)

Penulis: Claude, 8 Desember 2026, terhadap `main` di `6ad4f13`. Tinjauan dari membaca kode, ditambah satu uji header
proxy. Bukan pentest (itu T30). Kode aplikasi tidak diubah di sini.

## Temuan

| ID | Tingkat | Temuan | Perbaikan yang diusulkan | Kapan |
|---|---|---|---|---|
| O-1 | **tinggi** | Alamat IP untuk pembatas bergantung pada konfigurasi yang belum ditulis di mana pun (lihat di bawah). | Reverse proxy di depan Next **menimpa** `X-Forwarded-For`, `TRUSTED_PROXY_HOPS=1`, port API dan Next tidak terbuka ke luar; tulis di `.env.example` dan skrip deploy. | T29, sebelum produksi |
| O-2 | **tinggi** | Admin platform masuk hanya dengan OTP WhatsApp dan sesinya 30 hari. Nomor admin yang dibajak = bisa menyetujui toko dan mengganti nomor bantuan. | TOTP untuk admin dan sesi admin lebih pendek. | T28, menunggu rancangan disetujui |
| O-3 | sedang | Pesanan tanpa login memakai nomor yang tidak diverifikasi: orang lain bisa memesan atas nomor korban sehingga korban menerima WhatsApp. Dibatasi 5/jam per nomor dan 10 per 10 menit per IP. | Keputusan produk (PRD: pesan tanpa akun). Pantau keluhan; kalau perlu, verifikasi nomor yang pertama kali memesan. | keputusan product owner |
| O-4 | sedang | Tidak ada pembersihan data: sesi kedaluwarsa dan pendaftaran yang tidak pernah memasukkan OTP (nama + nomor HP) tersimpan selamanya (`apps/worker/src/jobs/scheduled.ts` masih kosong). | Tugas terjadwal; masa simpan ditetapkan di kebijakan privasi (UU PDP). | sebelum produksi |
| O-5 | sedang | Web tidak mengirim `Strict-Transport-Security`. API memakai helmet, web tidak. | Pasang di Cloudflare atau `next.config.ts`. | T29 |
| O-6 | sedang | Belum ada pemantauan atau peringatan (lonjakan 401/429, error 500, antrean WhatsApp macet). | Bagian "pemantauan" T29. | T29 |
| O-7 | rendah | Orang yang tahu nomor korban bisa menghabiskan jatah 5 OTP/jam sehingga korban tidak bisa masuk satu jam. | Terima untuk sekarang; pembatas per IP (setelah O-1) memperkecilnya. | – |
| O-8 | rendah | Cookie sesi tanpa awalan `__Host-` (sudah `HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/`), dan tidak ada "keluar dari semua perangkat". | Saat mengerjakan sesi lagi. | – |
| O-9 | rendah | `TRUSTED_PROXY_HOPS` tidak ada di `.env.example`. | Ikut O-1. | T29 |

### O-1: kenapa tinggi

Pembatas OTP (`5/jam`), verifikasi (`10/15 menit`), dan pesanan dihitung per IP. Di produksi semua permintaan lewat
rewrite `/api` Next. Diuji dengan server tiruan di port 4000 di belakang `next start`:

```
tanpa header                      -> API menerima X-Forwarded-For: (tidak ada), peer 127.0.0.1
klien kirim X-Forwarded-For palsu -> API menerima X-Forwarded-For: 1.2.3.4
```

Next tidak menambahkan alamat klien dan meneruskan apa pun yang dikirim klien. Akibatnya:

- `TRUSTED_PROXY_HOPS=0` (bawaan): semua orang terlihat sebagai satu IP, jadi **5 permintaan OTP per jam untuk seluruh
  aplikasi**. Satu orang bisa membuat semua pedagang tidak bisa masuk.
- `TRUSTED_PROXY_HOPS=1` tanpa proxy yang menimpa header: penyerang memilih IP-nya sendiri dan melewati pembatas.

## Yang sudah baik

| Kategori | Bukti |
|---|---|
| A01 Kontrol akses | Satu penjaga dari kontrak rute (`guard.ts`): sesi → admin → anggota toko (404) → izin → paket. RLS dengan role terbatas, diperiksa saat start (`assertRestrictedRole`). Percobaan aksi sensitif yang ditolak diaudit. |
| A02 Kriptografi | Token sesi 256-bit, database hanya menyimpan hash. OTP dan token pesanan memakai HMAC dengan secret ≥ 32 karakter dari environment. |
| A03 Injeksi | Query lewat Drizzle berparameter, tidak ada `sql.raw`. Pencarian meloloskan `%` dan `_`. Semua input divalidasi zod. Tidak ada `dangerouslySetInnerHTML`. Ke-20 fungsi `SECURITY DEFINER` mengunci `search_path`. |
| A04 Desain | Buku kas dan audit append-only; pesanan, stok, dan kas satu transaksi; idempotensi pada penulisan uang; kode ambil dikunci setelah 5 salah. |
| A05 Konfigurasi | helmet di API, batas body 100 KB, pemeriksaan `Origin` pada permintaan yang mengubah data, pesan error umum untuk 500. CSP web: branch `feature/t28-csp`. |
| A06 Komponen | `pnpm audit` di CI, Dependabot, dan (branch ini) jeda 7 hari untuk rilis baru, `trustPolicy`, action dikunci ke SHA. |
| A07 Autentikasi | OTP dibatasi per nomor (jeda kirim ulang, per jam, 5 percobaan) dan per IP. Pendaftaran menjawab sama untuk nomor apa pun. |
| A08 Integritas | Lockfile dipakai beku di CI; hanya dua paket boleh menjalankan skrip pemasangan. |
| A09 Log | Header rahasia disensor, body tidak dicatat, error database dibuang nilainya (`log-safe.ts`), ada tes untuk itu. |
| A10 SSRF | Satu-satunya `fetch` keluar menuju URL WhatsApp dari konfigurasi, bukan dari input pengguna. |

## Belum bisa dinilai

- Webhook pembayaran dan WhatsApp (aturan 7): belum ada rutenya.
- `akses_support` dan kelola karyawan/rekening (aturan 4–5): belum ada rutenya.
- Server, TLS, Redis, backup: baru ada di T29.
- CI di GitHub belum pernah jalan (akun terkunci karena tagihan), jadi pemeriksaan otomatis belum menjaga `main`.

## Review oleh Antigravity — 8 Desember 2026

Verdict: **siap merge**, tanpa temuan wajib; klaim tinjauan dicocokkan dengan kode.

| Temuan | Tingkat | Tanggapan |
|---|---|---|
| Job Semgrep dengan `--error` belum pernah dijalankan pada repo ini | saran | Sudah dijalankan lokal dengan versi dan perintah yang sama: 0 temuan. |
| Jeda rilis dan `trustPolicy` bisa menggagalkan pemasangan beku | saran | `pnpm install --frozen-lockfile` lulus; resolusi ulang gagal sampai `ioredis@6.1.1` berumur 7 hari (9 Desember). |
| `loggableError` hanya menyaring error database | kecil | Diingat saat klien pembayaran ditambahkan. |

## Status perbaikan — 8 Desember 2026 (`fix/t28-temuan-owasp`)

| ID | Status |
|---|---|
| O-1 | Sebagian: API menolak start di produksi tanpa `TRUSTED_PROXY_HOPS`. Konfigurasi web server yang menimpa `X-Forwarded-For` dikerjakan di T29. |
| O-2 | Selesai (TOTP admin, sudah di `main`). |
| O-3 | Tidak diubah: keputusan produk. |
| O-4 | Selesai: tugas tiap malam menghapus sesi mati > 30 hari dan pendaftaran tanpa OTP > 7 hari (migrasi `0009`). Teks kebijakan privasi perlu menyebut masa simpan ini. Pendaftaran yang ditolak masih disimpan. |
| O-5 | Selesai: `Strict-Transport-Security` satu tahun, tanpa `includeSubDomains`. |
| O-6 | Sebagian: `/health/ready` memeriksa database dan Redis. Peringatan dan pemeriksaan berkala dikerjakan di T29. |
| O-7 | Diterima. |
| O-8 | Selesai: cookie `__Host-bk_session`, dan "Keluar dari semua HP". |
| O-9 | Selesai. |
