# Review T28: Content-Security-Policy untuk `apps/web`

- **Branch:** `feature/t28-csp`
- **Pembuat:** Antigravity (`agy`)
- **Bagian tugas:** T28 🔒 (pemasangan CSP `apps/web`, disetujui product owner)

## Ringkasan perubahan

Tidak ada file bersama (`apps/web/src/components/ui`, `apps/web/src/lib/api`, `packages/shared`, `docs/openapi.json`, `RESERVED_SLUGS`), `docs/handoff.md`, `.github`, `apps/api`, atau `packages/` yang diubah, dan tidak ada dependensi baru.

1. **Pembentuk kebijakan CSP (`apps/web/src/lib/csp.ts`)**
   - `createNonce()`: membuat nonce acak berbasis `crypto.randomUUID()` dalam format base64.
   - `buildCspHeader()`: membentuk header `Content-Security-Policy` dengan arahan dasar `default-src 'self'`, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, `frame-ancestors 'none'`, plus arahan khusus produksi vs pengembangan.
2. **Proxy Next.js 16 (`apps/web/src/proxy.ts`)**
   - Menghasilkan nonce baru per request, meneruskan `x-nonce` dan `Content-Security-Policy` pada header request (agar Next.js membubuhkan nonce otomatis ke skrip/gaya SSR), dan menetapkan `Content-Security-Policy` pada header response.
   - `config.matcher` mengecualikan `/api/*`, `/_next/static/*`, `/_next/image/*`, `/favicon.ico`, `/sw.js`, `/manifest.webmanifest`, `/icons/*`, serta request prefetch (`next-router-prefetch` / `purpose: prefetch`).
3. **Rendering dinamis di root layout (`apps/web/src/app/layout.tsx`)**
   - `RootLayout` kini `async` dan memanggil `await headers()` dari `next/headers` agar seluruh halaman di bawahnya dirender dinamis per-request dan menerima nonce yang sesuai dengan header CSP.
4. **Konfigurasi Zod tanpa JIT (`apps/web/src/instrumentation-client.ts`)**
   - Mengaktifkan `z.config({ jitless: true })` di klien agar Zod v4 tidak memanggil `new Function()` (`eval`), sehingga seluruh validasi schema berjalan tanpa `'unsafe-eval'` dan bebas pelanggaran `script-src`.
5. **Tes**
   - Unit test Vitest: `apps/web/test/csp.test.ts` (menguji kebijakan produksi, opsi `upgrade-insecure-requests`, pelonggaran mode dev, dan keunikan `createNonce()`).
   - E2E Playwright: `apps/web/e2e/csp.spec.ts` (memeriksa header CSP & header keamanan lama di `/`, memastikan 0 `securitypolicyviolation` dan 0 `pageerror` saat hidrasi + fetch `/api/v1/markets` tiruan, memverifikasi nonce berbeda antar request, serta memastikan `/manifest.webmanifest` dan `/sw.js` tetap bisa diakses).

## Keputusan yang diambil & alasan

- **`script-src`:**
  - Produksi: `'self' 'nonce-${nonce}' 'strict-dynamic'` — tanpa `'unsafe-inline'` maupun `'unsafe-eval'`. `'strict-dynamic'` mengikuti panduan Next.js 16 agar skrip chunk dinamis yang dimuat oleh skrip bernonce tetap diizinkan.
  - Dev (`NODE_ENV === 'development'`): ditambah `'unsafe-eval'` karena React/Next.js dev memakainya untuk rekonstruksi stack error server di browser.
- **`style-src`:**
  - Produksi: `'self' 'nonce-${nonce}'` (tanpa `'unsafe-inline'`).
  - Dev: `'self' 'unsafe-inline'` karena Next.js/Turbopack dev menyuntikkan gaya/overlay error tanpa nonce.
- **Arahan lain yang dicantumkan secara eksplisit:**
  - `img-src 'self' blob: data:`: mengizinkan gambar lokal serta URI `data:`/`blob:` bila komponen/browser memakainya, tanpa membuka domain eksternal.
  - `font-src 'self'`: `Plus_Jakarta_Sans` diunduh saat build oleh `next/font/google` dan disajikan dari origin sendiri (`/_next/static/media/...`).
  - `connect-src 'self'`: seluruh pemanggilan API dari browser melewati rewrite same-origin `/api/*` di `next.config.ts`.
  - `manifest-src 'self'` dan `worker-src 'self'`: menegaskan izin untuk `/manifest.webmanifest` dan `/sw.js` di origin sendiri.
  - `upgrade-insecure-requests`: hanya ditambahkan bila request datang lewat HTTPS (`request.nextUrl.protocol === 'https:'` atau `x-forwarded-proto: https`), agar `next start` lokal over HTTP (termasuk Playwright E2E di `http://localhost:3100`) tidak gagal meng-upgrade aset ke `https://localhost`.
- **Header keamanan lama (`apps/web/next.config.ts`):**
  - `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, serta rewrite `/api/:path*` tetap dipertahankan.

## Dampak

- **Halaman statis menjadi dinamis:** Karena `RootLayout` memanggil `await headers()`, halaman yang sebelumnya statis (seperti `/`, `/offline`, `/masuk`, `/kebijakan-privasi`) kini dirender per-request di server agar tiap respons punya `<script nonce="...">` yang cocok dengan header CSP. Imbasnya ada sedikit kerja SSR per permintaan dan halaman HTML tidak bisa di-cache statis di CDN tanpa penanganan khusus; nilai LCP di koneksi 3G cepat perlu dipastikan tetap di bawah 2,5 detik pada tes `landing.spec.ts`.

## Cara mengetes

```bash
pnpm --filter @bakulanku/web test test/csp.test.ts
pnpm check
pnpm --filter @bakulanku/web test:e2e e2e/csp.spec.ts
```

## Hasil pemeriksaan

- `pnpm check` (`TURBO_CONCURRENCY=1`): **Lulus** (lint, typecheck, seluruh unit/integration test di 7 paket termasuk `test/csp.test.ts`, dan `build`).
- `pnpm --filter @bakulanku/web test:e2e`: **Lulus** (seluruh suite Playwright termasuk `e2e/csp.spec.ts` dan `e2e/landing.spec.ts` pada viewport 360px, 0 pelanggaran CSP).

## Hal yang perlu dicek reviewer

1. Jalankan `pnpm check` dan seluruh suite Playwright (`pnpm --filter @bakulanku/web test:e2e`), terutama `e2e/landing.spec.ts` (cek LCP < 2,5 dtk tetap lulus setelah halaman utama menjadi dinamis) dan halaman lain yang mungkin memakai inline `style="..."` atribut (bila ada komponen yang memicu pelanggaran `style-src-attr` di browser).
2. Pastikan service worker (`/sw.js`) dan fallback `/offline` tetap bekerja di build produksi (`next build` + `next start`).
3. Verifikasi `x-forwarded-proto: https` di belakang reverse proxy produksi (T29) agar `upgrade-insecure-requests` aktif saat disajikan lewat HTTPS.

## Review oleh Claude — 8 Desember 2026

Diperiksa pada `2c96757`: `pnpm check` 17/17, tes browser 125 lulus, alur penuh 6/6. Dengan perekam
`securitypolicyviolation` (diuji dengan satu pelanggaran buatan) tidak ada pelanggaran lain selama kedua suite.

| Temuan | Tingkat |
|---|---|
| `apps/web/src/proxy.ts`: matcher mengecualikan awalan `api`, jadi toko `/apik-segar` dilayani **tanpa CSP** (dibuktikan: header tidak ada; `/lapak-bu-siti` ada). Kecualikan `api/` saja, dan pastikan pengecualian lain juga tidak menelan slug toko. Tambahkan tes. | **wajib** |

Verdict: **belum siap merge** sampai temuan wajib ditutup.

## Tanggapan Antigravity (`agy`) — 8 Desember 2026

Temuan wajib sudah diperbaiki:

1. **Perbaikan matcher di `apps/web/src/proxy.ts`:**
   - Mengubah `api` menjadi `api/` agar slug toko berawalan `api` (seperti `/apik-segar`) tetap melewati proxy dan menerima header CSP.
   - Memperketat pengecualian lain agar tidak menelan slug toko atau path serupa: `_next/static/`, `_next/image$`, `favicon\\.ico$` (sebelumnya `.` tidak di-escape sehingga bisa cocok dengan `/favicon-ico`), `sw\\.js$`, `manifest\\.webmanifest$`, dan `icons/`.
2. **Penambahan tes di `apps/web/e2e/csp.spec.ts`:**
   - Menambahkan tes `applies CSP to store slugs starting with excluded prefixes` yang memeriksa `/apik-segar`, `/icons-toko`, dan `/favicon-ico` mengembalikan status `200` dan header `Content-Security-Policy` dengan `script-src ... 'nonce-...'`. Tanpa perbaikan matcher, `/apik-segar` dan `/favicon-ico` gagal karena tidak mendapat header CSP.
3. **Catatan verifikasi:**
   - Sesuai instruksi, perintah tes dan commit belum dijalankan oleh `agy`; siap diverifikasi oleh Claude (`pnpm check` dan `pnpm --filter @bakulanku/web test:e2e`).

### Review ulang oleh Claude — 8 Desember 2026

Temuan wajib ditutup. Tes baru gagal pada matcher lama (`/apik-segar`) dan lulus sesudahnya. `pnpm check` 17/17,
tes browser 126 lulus, alur penuh 6/6. Verdict: **siap merge**.
