# W-18: tinjauan batas laju rute publik (baca-saja)

Dicek terhadap `apps/api/src/routes/contract.ts` dan `apps/api/src/app.ts` pada 10 Des 2026. Tidak ada kode yang diubah.

Dasar: batas global 300 permintaan per menit per alamat IP (Redis, ruang nama sendiri); alamat IP dihitung dari header proxy
hanya sebanyak `trustedProxyHops` lompatan. Rute di bawah punya batas tambahan.

| Rute publik | Batas tambahan | Penilaian |
|---|---|---|
| `POST /auth/otp/request`, `/merchant-registrations`, `/merchant-registrations/:id/otp` | `OTP_MAX_REQUESTS_PER_HOUR` per jam per IP, plus jeda ulang dan hitungan per jam **per nomor** di Redis (`otp.ts`) | Cukup: IP dan nomor dibatasi terpisah, biaya kirim WhatsApp terkendali |
| `POST /auth/otp/verify`, `/merchant-registrations/:id/verify`, reauth | 10 per 15 menit per IP, plus `OTP_MAX_ATTEMPTS` per kode | Cukup |
| `POST /stores/:slug/orders` (tanpa login) | 10 per 10 menit per IP | Cukup untuk satu pembeli; satu IP bersama (pasar, Wi-Fi umum) bisa terkena batas yang sama |
| `GET /stores/:slug`, `/products` | ~~hanya global 300 per menit~~ **60 per menit, ditambahkan 15 Des 2026** | Dinilai ulang: slug toko adalah nama yang mudah ditebak (bukan UUID), jadi bisa dipakai mengikis seluruh katalog; disamakan dengan `/search/stores` |
| `/markets`, `/support-contact`, `GET /merchant-registrations/:id` | hanya global 300 per menit | Tetap cukup: data statis tanpa nilai pencarian, atau id berupa UUID acak |

## Saran (tidak mendesak)
1. Batas pesanan per toko (mis. 60 per jam per `slug`) supaya satu penyerang dengan banyak IP tidak membanjiri satu pedagang dengan pesanan palsu. Perlu keputusan PO soal angka. Kontrak OpenAPI berubah (hanya deskripsi kode 429), jadi satu PR tersendiri.
2. Pantau pesan `429` di log setelah pilot untuk menyetel angka 10 per 10 menit dengan data nyata.
3. Pastikan `trustedProxyHops` di server sesuai rantai Cloudflare dan nginx (sudah ada di daftar periksa `deploy/README.md`); salah angka membuat semua orang berbagi satu batas.

## Revisi 15 Desember 2026
Dua rute katalog publik yang semula dinilai "cukup" diberi batas tambahan setelah tinjauan ulang (bagian W-03 tahap 1): slug dapat ditebak, berbeda dari ID pendaftaran yang UUID acak. Lihat `docs/audit/pentest/AI-TAHAP-1-2026-12-15.md`.
