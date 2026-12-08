# Kelayakan Android (AND-00, tahap inventaris)

Tanggal: 8 Desember 2026 · Read-only · tidak ada konfigurasi Next/Capacitor yang diubah, **tidak ada proof-of-concept dibangun**. Bagian "belum diuji" jelas ditandai.

## 1. Fakta dari repo (`apps/web`, Next.js 16 App Router)

| Hal | Bukti |
|---|---|
| Semua halaman dirender dinamis | output `next build`: 31 dari 33 route `ƒ (Dynamic)`; hanya `/icon.svg` dan `/manifest.webmanifest` statis |
| Sebab utama | `app/layout.tsx:21` memanggil `await headers()` agar nonce CSP per request disuntikkan; `src/proxy.ts` (middleware) membuat nonce + header CSP |
| API lewat rewrite same-origin | `next.config.ts`: `/api/:path*` → `API_INTERNAL_URL`; komentar: "so session cookies need no CORS" |
| Header keamanan lewat `headers()` Next | HSTS, nosniff, DENY, no-referrer |
| Sesi | cookie `__Host-bk_session` (`HttpOnly; Secure; SameSite=Lax`, host-only); tidak ada `cookies()`, server action, atau API route Next di `apps/web/src` (grep kosong) |
| Route dinamis | `/[slugToko]`, `/pesanan/[orderId]`, `/pedagang/pesanan/[orderId]`, `/pedagang/produk/[productId](/ubah)`; `[slugToko]` tidak terbatas (slug dibuat pedagang kapan saja) |
| PWA | `app/manifest.ts`, `public/sw.js` (hanya fallback `/offline`), `register-sw.tsx` |
| Rendering sisi klien | halaman data memuat lewat klien API (`lib/api`, `use-load.ts`) — keuntungan: UI sudah bisa berbicara ke API tanpa server component |

## 2. Opsi (dari `ANDROID-DELIVERY-STRATEGY.md`)

### A. Next.js + Capacitor dengan aset lokal (static export) — **tidak layak apa adanya**
- `output: 'export'` tidak mendukung `rewrites`, `headers()`, `proxy`/middleware, dan memerlukan `generateStaticParams` untuk route dinamis. Repo memakai semuanya; `[slugToko]` mustahil dienumerasi saat build.
- Memaksa ekspor berarti: hapus nonce CSP dari server (CSP berbasis hash/`unsafe-inline` di meta), ganti `/[slugToko]` dengan route klien (query/hash), pindahkan rewrite ke URL API absolut + CORS + auth token. Itu pekerjaan setara opsi B tetapi merusak web.
- Rekomendasi: **jangan**.

### B. Web Next.js tetap, `apps/mobile` (React + Vite + Capacitor) untuk pembeli/pedagang
- Cocok dengan strategi dokumen: bagikan `packages/shared`, buat klien API dari OpenAPI (`docs/openapi.json` ada).
- **Perubahan wajib yang disetujui product owner:** autentikasi. Cookie `__Host-` host-only tidak dapat dipakai dari origin `https://localhost`/`capacitor://localhost` ke API lintas origin. Perlu skema token (akses pendek + refresh, penyimpanan aman native) dan CORS/Origin khusus — menyentuh kode auth 🔒.
- Duplikasi UI nyata: ± 20 layar pembeli/pedagang harus dibangun ulang (komponen `components/ui` di web berbasis Tailwind/shadcn dapat disalin, tetapi rute/layout tidak).
- Biaya pemeliharaan tertinggi, fleksibilitas native tertinggi (FCM, kamera, printer).

### C. PWA (+ pembungkus TWA/Bubblewrap bila perlu Play Store) untuk pilot
- Sudah ada manifest + service worker + 360px lolos e2e; tidak ada perubahan auth/cookie. Web push tersedia di Android Chrome.
- TWA memuat PWA produksi lewat Digital Asset Links; **belum diverifikasi** bahwa manifest memenuhi syarat Play (ikon maskable, `id`, tangkapan layar) — `manifest.ts` tidak saya periksa rinci.
- Keterbatasan: kamera barcode lewat browser (BarcodeDetector tidak merata), tanpa printer Bluetooth, push tidak seandal FCM.

## 3. Perbandingan

| Kriteria | A | B | C |
|---|---|---|---|
| Layak di repo sekarang | tidak | ya, dengan perubahan auth | ya |
| Perubahan auth/cookie | ya (dan merusak web) | ya | tidak |
| Biaya awal | tinggi | tinggi | rendah |
| Biaya pemeliharaan | tinggi | tinggi (dua UI) | rendah |
| FCM/kamera/printer | ya | ya | terbatas |
| Risiko keamanan baru | sedang | sedang (token di perangkat) | rendah |
| Siap untuk pilot 1 pasar | tidak | lama | **ya, tercepat** |

## 4. Rekomendasi

1. **Pilot: C (PWA, TWA hanya bila Play Store dibutuhkan)** — tidak menyentuh auth, memakai 100% kode yang ada.
2. **Jangka menengah: B** bila kebutuhan native (FCM andal, barcode, printer thermal) terbukti, **setelah** rancangan token auth disetujui. Jangan A.
3. Prasyarat apa pun yang dipilih: UX-01/UX-02 (UI), idempotency key untuk aksi offline (API sudah idempoten pada pesanan; kasir offline C22 belum ada), keputusan umur sesi (SEC-04).

## 5. Belum diuji (perlu persetujuan/perangkat)

- POC Capacitor/TWA, cold start, ukuran AAB, RAM di Android 2–3 GB, FCM, kamera, printer, deep link status pesanan, cookie di WebView.
- Validasi manifest PWA untuk Play, Digital Asset Links, `sw.js` di perangkat nyata (lihat UX-05).

Berhenti di sini untuk persetujuan product owner (keputusan #6).
