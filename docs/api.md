# API BakulanKu (MVP)

> Dibuat otomatis dari `apps/api/src/routes/contract.ts` dengan `pnpm openapi`. Jangan diedit manual.
> Spesifikasi lengkap (bentuk request/response): [openapi.json](openapi.json).

**Status: kontrak saja.** Semua endpoint memvalidasi input lalu menjawab `501 belum_tersedia`.

## Aturan umum

- Prefix `/v1`. Web memanggil lewat `/api/*` (proxy satu origin).
- Uang: rupiah utuh (integer). Jumlah/berat: string desimal, mis. `"0.25"`. Waktu: ISO 8601.
- Galat selalu `{ "error": { "code": "...", "message": "..." } }`; `message` berbahasa Indonesia.
- Sesi: cookie `bk_session` (httpOnly, Secure, SameSite=Lax). Pembeli tanpa akun memakai header `X-Order-Token` dari respons pembuatan pesanan.
- `Idempotency-Key` wajib untuk membuat pesanan dan pengeluaran, agar kirim ulang saat sinyal buruk tidak membuat data ganda.
- Harga tidak pernah diterima dari pembeli; server menghitung dari `harga_harian`.
- Toko yang bukan milik pengguna dijawab `404`; anggota tanpa izin dijawab `403` dan percobaan aksi sensitif dicatat di audit log.

## Alur pesanan

1. `POST /stores/{slug}/orders` → `baru`
2. `POST .../confirm-price` → `konfirmasi_harga`, lalu sistem langsung memindahkan ke `bayar_saat_ambil` (MVP)
3. `POST .../status {disiapkan}` → `disiapkan`
4. `POST .../status {siap_diambil}` → `siap_diambil`, kode ambil dibuat dan dikirim via WA
5. `POST .../pickups {code, paymentChannel}` → `selesai`, pembayaran lunas dan satu baris kas dibuat dalam satu transaksi

## Auth

| Endpoint | Kegunaan | Akses |
|---|---|---|
| `POST /v1/auth/otp/request` | Kirim kode OTP lewat WhatsApp | publik |
| `POST /v1/auth/otp/verify` | Verifikasi OTP dan buat sesi (cookie) | publik |
| `POST /v1/auth/logout` | Akhiri sesi | login |
| `GET /v1/me` | Profil, toko, dan izin pengguna | login |

## Pendaftaran

| Endpoint | Kegunaan | Akses |
|---|---|---|
| `GET /v1/markets` | Daftar pasar | publik |
| `POST /v1/merchant-registrations` | Daftar sebagai pedagang | publik |
| `POST /v1/merchant-registrations/{registrationId}/otp` | Kirim ulang OTP | publik |
| `POST /v1/merchant-registrations/{registrationId}/verify` | Verifikasi nomor pendaftar | publik |
| `GET /v1/merchant-registrations/{registrationId}` | Status pendaftaran | publik |

## Admin

| Endpoint | Kegunaan | Akses |
|---|---|---|
| `GET /v1/admin/merchant-registrations` | Antrean verifikasi pedagang | admin |
| `POST /v1/admin/merchant-registrations/{registrationId}/approve` | Setujui: buat toko, pemilik, uji coba 30 hari, kirim link onboarding | admin |
| `POST /v1/admin/merchant-registrations/{registrationId}/reject` | Tolak pendaftaran | admin |

## Toko publik

| Endpoint | Kegunaan | Akses |
|---|---|---|
| `GET /v1/stores/{slug}` | Profil toko | publik |
| `GET /v1/stores/{slug}/products` | Katalog dengan harga terbaru | publik |

## Pesanan pembeli

| Endpoint | Kegunaan | Akses |
|---|---|---|
| `POST /v1/stores/{slug}/orders` | Buat pesanan tanpa login | publik |
| `GET /v1/orders/{orderId}` | Status, total final, dan kode ambil | link pesanan / login |
| `POST /v1/orders/{orderId}/cancel` | Batalkan sebelum disiapkan | link pesanan / login |

## Pesanan pedagang

| Endpoint | Kegunaan | Akses |
|---|---|---|
| `GET /v1/merchant/stores/{storeId}/orders` | Papan pesanan | `pesanan.lihat` |
| `GET /v1/merchant/stores/{storeId}/orders/{orderId}` | Detail pesanan | `pesanan.lihat` |
| `POST /v1/merchant/stores/{storeId}/orders/{orderId}/confirm-price` | Timbang dan kirim total final | `pesanan.konfirmasi_harga` |
| `POST /v1/merchant/stores/{storeId}/orders/{orderId}/status` | Tandai disiapkan / siap diambil | `pesanan.proses` |
| `POST /v1/merchant/stores/{storeId}/orders/{orderId}/cancel` | Batalkan dengan alasan (diaudit) | `pesanan.batalkan` |
| `POST /v1/merchant/stores/{storeId}/pickups` | Scan kode ambil: selesai dan masuk buku kas | `pesanan.proses` |

## Produk

| Endpoint | Kegunaan | Akses |
|---|---|---|
| `GET /v1/merchant/stores/{storeId}/products` | Daftar produk | `produk.lihat` |
| `POST /v1/merchant/stores/{storeId}/products` | Tambah produk | `produk.ubah` |
| `PATCH /v1/merchant/stores/{storeId}/products/{productId}` | Ubah produk | `produk.ubah` |

## Harga harian

| Endpoint | Kegunaan | Akses |
|---|---|---|
| `GET /v1/merchant/stores/{storeId}/daily-prices` | Harga hari ini dan kemarin | `produk.lihat` |
| `PUT /v1/merchant/stores/{storeId}/daily-prices` | Simpan harga hari ini (banyak sekaligus) | `produk.ubah` |

## Pengeluaran & kas

| Endpoint | Kegunaan | Akses |
|---|---|---|
| `GET /v1/merchant/stores/{storeId}/expenses` | Daftar pengeluaran | `pengeluaran.catat` |
| `POST /v1/merchant/stores/{storeId}/expenses` | Catat pengeluaran (otomatis masuk kas) | `pengeluaran.catat` |
| `POST /v1/merchant/stores/{storeId}/expenses/{expenseId}/void` | Batalkan pengeluaran dengan transaksi pembalik (diaudit) | `kas.koreksi` |
| `GET /v1/merchant/stores/{storeId}/cash/entries` | Buku kas | `kas.lihat_laporan` |
| `GET /v1/merchant/stores/{storeId}/cash/summary` | Uang masuk dan keluar per hari | `kas.lihat_laporan` |
| `POST /v1/merchant/stores/{storeId}/cash/entries/{entryId}/reverse` | Koreksi dengan transaksi pembalik (diaudit) | `kas.koreksi` |
