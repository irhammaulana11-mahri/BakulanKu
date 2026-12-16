# Review Gratis Ongkir (Frontend): Web Pembeli & Pedagang (Task 9–12)

- **Branch:** `feature/gratis-ongkir-fe` (dicabang dari `feature/gratis-ongkir`)
- **Pembuat:** Antigravity (`agy`)
- **Reviewer:** Claude Code (`claude`)

## Ringkasan perubahan per task

Tidak ada file bersama (`apps/web/src/components/ui`, `apps/web/src/lib/api`, `packages/shared`, `docs/openapi.json`, `RESERVED_SLUGS`), file backend/API, skema DB, atau file auth yang diubah.

1. **Task 9 — Logika checkout kirim (`apps/web/src/lib/buyer/catalog.ts`, `apps/web/test/buyer-catalog.test.ts`)**
   - Menambahkan field `delivery` (`method: 'ambil_sendiri' | 'kirim'`, `address`, `latitude`, `longitude`) ke `CheckoutFormValues` dan mengekspor `EMPTY_FORM`.
   - Menambahkan kunci `delivery` pada `CheckoutErrors`.
   - Menambahkan fungsi `previewDeliveryFee(store, point)` memakai `distanceKm` dari `@bakulanku/shared` yang mengembalikan `{ ok: true, fee }`, `{ ok: false, reason: 'belum_pilih_titik' }`, atau `{ ok: false, reason: 'di_luar_jangkauan' }`.
   - Memperluas `validateCheckout(values, lines, store, now?)` untuk memvalidasi titik lokasi wajib ada saat `method === 'kirim'` (`"Tandai lokasi pengiriman di peta."`) dan jarak terhadap `store.delivery.radiusKm` (`"Di luar jangkauan pengiriman toko ini."`).
   - Memperluas `buildCreateOrderBody` agar mengirim `delivery` ke API (`{ method: 'kirim', address, latitude, longitude }` atau `{ method: 'ambil_sendiri' }`).
   - Menambahkan 3 unit test di `apps/web/test/buyer-catalog.test.ts` (total 11 tes lulus).

2. **Task 10 — UI checkout kirim & pembaruan fixture (`apps/web/src/components/buyer/cart-sheet.tsx`, `apps/web/e2e/*.spec.ts`, `apps/web/test/support/orders.ts`)**
   - Saat `store.delivery.enabled === true`, menampilkan pilihan radio `Ambil di lapak` / `Kirim ke lokasi` (target ≥ 48px).
   - Saat `Kirim ke lokasi` dipilih: menampilkan catatan bahwa pembeli baru wajib bayar di muka, peta `LocationPickerMap` (dynamic import `ssr: false`), input teks bebas alamat/patokan kirim, pratinjau ongkir langsung dari `previewDeliveryFee` (`Ongkir gratis` / `Ongkir Rp …` / `Di luar jangkauan pengiriman toko ini`), menonaktifkan tombol kirim bila di luar jangkauan, dan menjumlahkan total dengan `sumRupiah` dari `@bakulanku/shared`.
   - Memperbarui fixture `publicStore`, `storeSearchResult`, dan `order` / `merchantOrder` di `apps/web/e2e/` (`alur-pembeli.spec.ts`, `cari-lapak.spec.ts`, `loading-error.spec.ts`, `toko-publik.spec.ts`, `bayar-di-muka.spec.ts`, `kasir.spec.ts`, `keamanan-pesanan.spec.ts`, `kode-ambil.spec.ts`, `lacak.spec.ts`, `pesanan-status.spec.ts`, `pesanan.spec.ts`, `qris.spec.ts`) serta `apps/web/test/support/orders.ts` agar sesuai kontrak `delivery` terbaru.

3. **Task 11 — Pengaturan kirim di profil pedagang (`apps/web/src/components/merchant/profile/merchant-profile-screen.tsx`)**
   - Menambahkan `ProfileSection` **Pengiriman** dengan pola *dirty state* / `Reset` / `Simpan` yang sama dengan seksi lainnya: toggle `Terima pesanan kirim` (nonaktif bila titik koordinat peta lapak belum diisi), input `Radius kirim (km)`, dan input `Biaya kirim (Rp, 0 = gratis)`.
   - Menangani kode galat `lokasi_toko_belum_diisi`, `bayar_di_muka_belum_diatur`, dan `radius_wajib_diisi` dari `ApiError` sebagai pesan inline di seksi Pengiriman.

4. **Task 12 — Info kirim di layar status pesanan (`apps/web/src/components/buyer/order-status-view.tsx`, `apps/web/src/components/merchant/orders/order-detail.tsx`)**
   - Di `order-status-view.tsx`: saat `order.delivery.method === 'kirim'`, menampilkan kartu **Pengiriman ke lokasi** (alamat kirim, jarak `km`, ongkir), baris `Ongkir` di ringkasan pembayaran, label status `Siap dikirim`, dan teks kode/pembayaran yang sesuai untuk kurir/kirim (`Kode terima pesanan`, `Bayar saat sampai`, `Kirim`). Saat `ambil_sendiri`, tampilan tidak berubah.
   - Di `order-detail.tsx`: saat `order.delivery.method === 'kirim'`, menyesuaikan `OrderProgressStepper` (`Siap Dikirim`), `OrderHistoryCard` (`Siap dikirim`), `stepContext`, `pickupText` (`kirim ...`), kartu **Pembeli & Pengiriman** (alamat kirim, jarak `km`, ongkir), baris `Ongkir` di ringkasan pembayaran, dan instruksi kode 4 angka untuk kurir. Saat `ambil_sendiri`, tampilan tidak berubah.

## Cara mengetes

```bash
npx eslint apps/web --max-warnings 0
npx turbo run typecheck test build --filter=@bakulanku/web
E2E_PORT=3110 pnpm --filter @bakulanku/web exec playwright test e2e/alur-pembeli.spec.ts e2e/cari-lapak.spec.ts e2e/loading-error.spec.ts e2e/toko-publik.spec.ts
```

## Hasil pemeriksaan

- `npx eslint apps/web --max-warnings 0`: **Lulus** (0 error, 0 warning).
- `npx turbo run typecheck test --filter=@bakulanku/web`: **Lulus** (3/3 task Turbo sukses; 45 file unit test web lulus, 429 tes lulus, 1 skipped).
- `npx turbo run build --filter=@bakulanku/web`: **Lulus** (`next build` selesai tanpa error).
- E2E pembeli (`alur-pembeli`, `cari-lapak`, `loading-error`, `toko-publik` di `E2E_PORT=3110`): **16/18 lulus**. 2 kegagalan di luar scope pekerjaan ini:
  1. `alur-pembeli.spec.ts:176` — tombol rating `1 bintang`..`5 bintang` (`size-10` / 40×40px, sudah ada sebelum fitur ini) gagal di pemeriksaan `targetSizes >= 48px`.
  2. `cari-lapak.spec.ts:62` — `.bk-pin__ring` tidak muncul karena `NEXT_PUBLIC_MAPTILER_KEY` tidak disetel di lingkungan uji lokal.

## Hal yang ingin dicek reviewer

1. **Gap kontrak `publicStore` vs kebutuhan pratinjau ongkir (Task 9/10):**
   `apiSchema.publicStore` di `packages/shared/src/api.ts` (serta `GET /v1/stores/:slug` di `apps/api/src/routes/public-store.ts`) saat ini belum menyertakan `latitude` dan `longitude` toko (dan `public-store.ts` belum mengisi field `delivery`). Karena aturan tugas melarang menyentuh `packages/shared` dan `apps/api`, `previewDeliveryFee` dan `validateCheckout` di frontend menerima `PublicStore & { latitude?: number | null; longitude?: number | null }` dan melakukan fallback `{ ok: true, fee: store.delivery.fee }` bila koordinat toko belum ada (agar checkout tidak memblokir pengiriman secara keliru sebelum backend mengirim koordinat toko).
2. Kesesuaian teks Bahasa Indonesia (sapaan `"Anda"`, label ambil vs kirim) serta penggunaan token warna dari `globals.css` tanpa hex literal.
3. Penanganan error inline 409 (`lokasi_toko_belum_diisi`, `bayar_di_muka_belum_diatur`, `radius_wajib_diisi`) di `merchant-profile-screen.tsx`.

## Review oleh Claude Code

**Verdict: siap digabung.** Tidak ada temuan wajib yang menghalangi. Diperiksa langsung terhadap diff (bukan hanya klaim ringkasan): tidak ada warna hex baru, tidak ada "kamu", target sentuh ≥48px terpenuhi, total memakai `sumRupiah` (termasuk ongkir), tidak ada file backend/`packages/shared`/`docs/openapi.json`/`RESERVED_SLUGS` yang tersentuh, dan tampilan `ambil_sendiri` di `order-status-view.tsx`/`order-detail.tsx` tidak berubah.

Temuan:
1. **Saran (tindak lanjut terpisah, bukan penghalang gabung):** celah `publicStore` yang dilaporkan sendiri di atas adalah nyata dan dikonfirmasi — `previewDeliveryFee`/`validateCheckout` memang tidak bisa menandai "di luar jangkauan" di sisi klien hari ini karena `publicStore` belum membawa titik koordinat toko, sehingga pemeriksaan jarak jadi dead code dan selalu jatuh ke `{ ok: true, fee: store.delivery.fee }`. Tidak ada risiko uang (biaya yang ditampilkan selalu sama dengan biaya tetap toko; kalau pesanan memang di luar jangkauan, server tetap menolak saat dikirim — hanya pembeli baru tahu belakangan). Akan ditambahkan `latitude`/`longitude` ke `publicStore` dan diisi di `public-store.ts` sebagai perbaikan kecil terpisah oleh Claude Code (ranah backend), sebelum fitur ini dianggap tuntas untuk pedagang sungguhan.
2. **Kecil, tidak menghalangi:** `merchant-profile-screen.tsx` memeriksa kode galat `radius_wajib_diisi` yang tidak pernah dikirim server (server memakai `input_tidak_valid` dari refine zod untuk kasus ini) — baris mati, tidak berbahaya karena validasi di sisi klien sudah mencegah kasus ini terkirim ke server sama sekali. Tidak perlu diperbaiki sebelum gabung.
