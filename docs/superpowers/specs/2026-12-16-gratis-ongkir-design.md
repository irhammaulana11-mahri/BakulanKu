# Gratis ongkir: pengiriman disubsidi pedagang dengan kurir sendiri

## Konteks dan tujuan
Setelah fitur rating toko, PO minta lanjut ke fitur pengiriman: pedagang bisa menawarkan kirim barang (pakai kurirnya sendiri, bukan kurir pihak ketiga) ke pembeli di sekitar lapak, dengan ongkir gratis atau berbayar tergantung pengaturan pedagang. Saat ini **tidak ada** konsep alamat pembeli atau pengiriman sama sekali di kode — semua pesanan diasumsikan diambil sendiri di lapak (`pickupCode`). Ini murni fitur baru.

## Keputusan PO (percakapan brainstorming)
- Fitur bisa dinyalakan/dimatikan **per toko** oleh pedagang. Pedagang juga menentukan apakah toko itu bisa kirim atau tidak.
- Kalau bisa kirim dinyalakan, pedagang mengatur **radius (km)** dan di dalam radius itu memilih **gratis** atau **kena biaya kirim** (nominal tetap, bukan per-km).
- Pembeli, saat checkout (hanya kalau toko ini mengaktifkan kirim), memilih **ambil di lapak** atau **kirim ke lokasi**, dan menandai lokasi kirim lewat **titik di peta atau pencarian alamat**, sebelum bayar.
- **Pembeli baru** (nomor HP yang riwayat pesanan **selesai**-nya di toko ini ≤ 3) wajib **bayar di muka** untuk pesanan kirim. **Pembeli lama** (riwayat selesai > 3 di toko ini) boleh **COD** (bayar saat barang sampai).
- Status pesanan: **tidak ada status baru** di database. Alur status yang sudah ada (`baru → diterima → disiapkan → siap_diambil → selesai`) dipakai apa adanya; teks yang dilihat pengguna disesuaikan berdasarkan metode (ambil/kirim) di layar, bukan lewat status baru. Ini pilihan PO: lebih kecil & lebih aman daripada menambah nilai enum `status_pesanan` yang dipakai di banyak tempat.
- Tidak ada pelacakan GPS kurir langsung dan tidak ada integrasi kurir pihak ketiga — "kurir sendiri" berarti staf toko yang sudah ada (pemilik/karyawan dengan izin kelola pesanan).
- **Bukti kirim selesai**: kode yang sekarang disebut "kode ambil" tetap dipakai untuk kirim juga — pembeli sebutkan kode itu ke kurir saat barang sampai, baru pedagang/kurir tandai pesanan selesai. Tidak ada mekanisme bukti baru.
- **Syarat menyalakan "bisa kirim"**: toko harus sudah punya QRIS atau rekening terisi (`toko_bisa_bayar_di_muka`, fungsi yang sudah ada untuk bayar di muka) **sebelum** bisa menyalakan kirim — supaya pembeli baru tidak pernah mentok (COD ditolak karena baru, QRIS ditolak karena toko belum siap bayar di muka). `PATCH .../profile` menolak `delivery.enabled = true` kalau syarat ini belum terpenuhi, pesan jelas menyebut harus isi QRIS/rekening dulu.
- **"Pelanggan lama" (boleh COD) dihitung dari pesanan online saja**: transaksi Kasir tatap muka **tidak ikut dihitung** — konsisten dengan fungsi serupa yang sudah ada (`batas_pesanan_nomor` di `0034_keamanan_pesanan.sql`, yang juga mengecualikan `sumber = 'kasir'`).
- Fitur ini tersedia untuk semua paket langganan (tidak ada keputusan PO yang membatasinya ke paket tertentu) — ini asumsi saya, bisa diubah.
- **Lapak harus sudah punya titik koordinat** (`lintang`/`bujur` toko terisi) sebelum bisa menyalakan kirim, supaya jarak selalu bisa dihitung — ini keputusan saya (bukan ditanyakan ke PO), ditegakkan di validasi `PATCH .../profile` yang sama dengan syarat QRIS/rekening di atas.

## Non-tujuan (di luar cakupan versi ini)
- Pelacakan lokasi kurir secara real-time.
- Integrasi kurir pihak ketiga (Gojek/Grab/dll).
- Ongkir bertingkat per jarak (hanya satu radius + satu biaya tetap).
- Mengubah alamat/metode kirim setelah pesanan dibuat.
- Menambah status pesanan baru di database.

## Temuan dari kode yang relevan
- **Peta pemilihan titik sudah ada**: `apps/web/src/components/profile/location-picker-map.tsx` (dipakai saat pedagang isi lokasi lapak, pakai tile MapTiler lewat `NEXT_PUBLIC_MAPTILER_KEY`). Komponennya bisa diadaptasi untuk pembeli menandai titik kirim.
- **Pencarian alamat (geocoding) belum ada** di kode manapun. MapTiler punya Geocoding API terpisah dari tile API; kuncinya (`NEXT_PUBLIC_MAPTILER_KEY`) sudah publik di browser dan dibatasi per-domain di sisi MapTiler — asumsi kunci yang sama bisa dipakai untuk geocoding juga perlu dicek pembuat (lihat "Perlu dicek" di bawah). Kalau tidak bisa, pencarian alamat cukup disembunyikan dan pembeli tetap bisa pilih titik lewat peta saja — fallback yang aman, bukan pemblokir.
- **Toko sudah punya titik koordinat sendiri** (`lintang`/`bujur` di `toko`, kolom publik, sudah tampil di peta "Cari lapak"). Jarak dihitung dari titik ini.
- **RLS `pesanan` menyembunyikan baris dari pemanggil anonim** kecuali lewat token lacak atau sesi pembeli sendiri (ditemukan ulang di fitur rating kemarin). Pembuatan pesanan (`POST /v1/stores/:slug/orders`, handler-nya di **`apps/api/src/routes/buyer-orders.ts`**, bukan `public-store.ts`) berjalan dalam konteks `ANONYMOUS` — jadi menghitung "sudah berapa kali nomor HP ini selesai transaksi online di toko ini" (untuk aturan bayar-dimuka-vs-COD) **tidak bisa** lewat query Drizzle biasa di konteks ini; perlu fungsi SQL `SECURITY DEFINER` baru, sama pola dengan `ringkasan_ulasan_toko`.
- **Bayar di muka sudah punya gerbangnya sendiri**: memilih `paymentMethod: 'qris'` sudah ditolak 409 `bayar_di_muka_belum_tersedia` kalau `toko_bisa_bayar_di_muka(toko_id)` false (toko belum isi QRIS/rekening — fungsi di `0033_bukti_bayar_pesanan.sql`). Fitur ini **tidak menduplikasi** pengecekan itu — cukup pastikan lewat validasi `PATCH .../profile` (lihat Keputusan PO) bahwa toko sudah lolos syarat itu **sebelum** bisa menyalakan kirim, supaya saat pesanan dibuat, `qris` untuk pembeli baru tidak pernah ditolak karena ini.
- **Ada juga `batas_pesanan_nomor`** (`0034_keamanan_pesanan.sql`) — gerbang beda, berbasis nomor yang sering tidak diambil, tidak terkait fitur ini; keduanya bisa menolak 409 yang berbeda secara independen, tidak perlu digabung.
- **Pesan WA `readyForPickupMessage`** (`packages/shared/src/messages.ts`) terkirim otomatis saat status jadi `siap_diambil`, teksnya menyuruh pembeli datang ambil dan sebut kode ke pedagang — ini salah untuk pesanan kirim. Perlu versi kedua, mis. `readyForDeliveryMessage`, dipilih oleh `apps/api/src/routes/merchant-orders.ts` berdasarkan `metode_kirim` saat mengirim notifikasi di transisi status yang sama; isi pesan menyebut kurir akan mengantar, kode tetap disebut ke kurir saat barang sampai (konsisten dengan keputusan "bukti kirim selesai" di atas).
- **`createOrderBody`/`publicStore`/`storeProfile`/`adminStore`** (`packages/shared/src/api.ts`) adalah tempat field baru ditambahkan — pola sudah mapan dari fitur-fitur sebelumnya (rating, nonaktif toko).
- **Uang**: harus `BIGINT` rupiah (`money`/`rupiahSchema` yang sudah ada di `packages/shared`), tidak pernah float — biaya kirim ikut aturan ini.
- **GRANT kolom** pada `toko` perlu entri baru untuk kolom kirim yang baru (pola `0043_toko_location_grant.sql`: `GRANT UPDATE (kolom...) ON toko TO bakulanku_app;`), karena GRANT di proyek ini per-kolom untuk `UPDATE`, bukan per-tabel.
- **`GRANT INSERT ON ... pesanan ...` sudah per-tabel** (bukan per-kolom) — kolom baru di `pesanan` otomatis ikut ter-cover tanpa GRANT tambahan untuk INSERT.

## Perlu dicek oleh pembuat (bukan pemblokir desain)
- Apakah kunci MapTiler yang ada bisa dipakai untuk Geocoding API (bukan cuma tile), dan apakah kuota/plan MapTiler yang dipakai mencakup itu. Kalau tidak, fallback: hanya titik di peta, tanpa pencarian alamat teks, untuk v1.

## Rancangan

### 1. Skema (migrasi baru, tangan seperti 0050/0051 — bukan `drizzle-kit generate`)
Kolom baru di `toko`:
- `bisa_kirim boolean not null default false`
- `radius_kirim_km numeric(5,2)` (nullable; wajib diisi > 0 kalau `bisa_kirim = true`, divalidasi di zod bukan di DB)
- `biaya_kirim bigint not null default 0` (uang rupiah; `0` = gratis dalam radius)

Kolom baru di `pesanan`:
- `metode_kirim text not null default 'ambil_sendiri'` (`CHECK IN ('ambil_sendiri','kirim')` — enum kecil, tidak perlu `pgEnum` terpisah supaya tidak nambah tipe DB baru; atau pakai `pgEnum` baru kalau pembuat lebih suka konsisten dengan `status_pesanan` — pilihan kecil, bebas pembuat)
- `alamat_kirim text` (nullable, hanya diisi kalau `metode_kirim = 'kirim'`)
- `lintang_kirim numeric(9,6)`, `bujur_kirim numeric(9,6)` (nullable)
- `jarak_kirim_km numeric(6,2)` (nullable; dihitung & disimpan saat pesanan dibuat, tidak dihitung ulang)
- `biaya_kirim bigint not null default 0` (beku saat pesanan dibuat — kalau pedagang ubah radius/biaya setelahnya, pesanan lama tidak berubah; sama prinsipnya dengan harga item yang beku saat transaksi)

GRANT: `GRANT UPDATE (bisa_kirim, radius_kirim_km, biaya_kirim) ON toko TO bakulanku_app;` (lewat `PATCH /v1/merchant/stores/:id/profile` yang sudah ada, bukan endpoint baru). Tidak perlu GRANT baru untuk `pesanan` (lihat temuan di atas).

Fungsi SQL baru, `SECURITY DEFINER` (pola sama dengan `ringkasan_ulasan_toko`), dipakai saat `POST /v1/stores/:slug/orders`:
```sql
CREATE FUNCTION riwayat_selesai_pembeli(p_toko uuid, p_no_wa text) RETURNS int
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  -- Hanya pesanan online: transaksi Kasir tatap muka tidak dihitung (keputusan PO), sama prinsipnya
  -- dengan batas_pesanan_nomor yang juga mengecualikan sumber = 'kasir'.
  SELECT count(*)::int FROM pesanan WHERE toko_id = p_toko AND no_wa_pembeli = p_no_wa AND status = 'selesai' AND sumber <> 'kasir'
$$;
```
(Hanya mengembalikan angka, tidak ada data mentah yang keluar — aman dipanggil dari konteks anonim.)

Jarak dihitung dengan rumus haversine biasa (jarak di sekitar satu kota, pembulatan planar/haversine sama-sama cukup akurat) — ditulis sebagai **fungsi murni di `packages/shared`** (mis. `distanceKm(a, b)`), dipakai **baik oleh web** (preview ongkir langsung saat pembeli geser pin, sebelum submit) **maupun API** (hitung ulang & validasi otoritatif saat pesanan dibuat — klien tidak pernah dipercaya untuk biaya kirim, sama prinsipnya dengan harga barang yang sudah ada di `createOrderBody`).

### 2. Kontrak & skema zod (`packages/shared/src/api.ts`)
- Field baru di `storeProfile`/`adminStore`: `delivery: z.object({ enabled: z.boolean(), radiusKm: z.number().nullable(), fee: rupiahSchema })`.
- Field baru di `publicStore`/`storeSearchResult.items`: subset publik yang sama (`enabled`, `radiusKm`, `fee`) — dipakai untuk preview ongkir di depan toko sebelum checkout.
- `PATCH /v1/merchant/stores/:id/profile`: body tambahan opsional `delivery: z.object({ enabled: z.boolean(), radiusKm: z.number().positive().max(50).nullable(), fee: rupiahSchema }).optional()`, dengan validasi saat `enabled = true`: `radiusKm` wajib terisi (409 `radius_wajib_diisi`), toko wajib sudah punya titik koordinat (409 `lokasi_toko_belum_diisi`), dan toko wajib sudah lolos `toko_bisa_bayar_di_muka` — QRIS atau rekening terisi (409 `bayar_di_muka_belum_diatur`, pesan menyuruh atur QRIS/rekening dulu).
- `createOrderBody`: tambah `delivery: z.object({ method: z.enum(['ambil_sendiri','kirim']).default('ambil_sendiri'), address: z.string().trim().max(200).optional(), latitude: z.number().optional(), longitude: z.number().optional() }).optional()`, dengan validasi: `method = 'kirim'` mewajibkan `address`+`latitude`+`longitude`.
- `order`/`merchantOrder`: tambah field `delivery: z.object({ method, address: nullable, latitude: nullable, longitude: nullable, distanceKm: nullable, fee: rupiahSchema }).nullable()` (null kalau `ambil_sendiri`, konsisten dengan pola `review: ... .nullable()` di fitur rating).
- `pnpm openapi` setelah kontrak final.

### 3. API
- `apps/api/src/routes/buyer-orders.ts`: `POST /v1/stores/:slug/orders` — kalau `delivery.method === 'kirim'`:
  1. Tolak 409 `pengiriman_tidak_tersedia` kalau `store.bisa_kirim` false.
  2. Hitung jarak dari titik toko ke titik pembeli (`distanceKm` dari `packages/shared`); tolak 409 `di_luar_jangkauan_kirim` (sebut radiusnya di pesan) kalau melebihi `radius_kirim_km`.
  3. Panggil `riwayat_selesai_pembeli(toko_id, no_wa_pembeli)` (hanya pesanan online, lihat skema); kalau hasilnya ≤ 3 dan `paymentMethod !== 'qris'`, tolak 409 `wajib_bayar_dimuka_pelanggan_baru` (pesan: pembeli baru untuk pengiriman wajib bayar di muka). Karena syarat menyalakan "bisa kirim" sudah mewajibkan `toko_bisa_bayar_di_muka`, memilih `qris` di sini tidak akan ditolak 409 `bayar_di_muka_belum_tersedia` yang sudah ada.
  4. Simpan `metode_kirim`, `alamat_kirim`, `lintang_kirim`, `bujur_kirim`, `jarak_kirim_km`, dan `biaya_kirim` (dari kolom toko, dibekukan), tambahkan `biaya_kirim` ke `estimatedTotal`/`finalTotal`.
  `apps/api/src/routes/public-store.ts`: `findStore()`/`GET /v1/search/stores` menambahkan field `delivery` publik (dari kolom toko, tanpa logika tambahan).
- `apps/api/src/routes/store-settings.ts`: `PATCH .../profile` menerima & menyimpan `delivery.*`, menolak sesuai validasi di atas (radius, lokasi toko, bayar di muka), mencatat di `audit_log` kategori `pengaturan` kalau berubah (pola yang sama dengan perubahan nama/pasar yang sudah ada di file ini).
- `apps/api/src/routes/merchant-orders.ts`: `views()`/`view()` menambahkan field `delivery` ke respons pesanan untuk pedagang (pola sama dengan `review` kemarin — ini titik yang paling gampang kelupaan, sudah dua kali jadi 69 tes gagal di fitur sebelumnya). Transisi status ke `siap_diambil` memilih `readyForPickupMessage` atau `readyForDeliveryMessage` berdasarkan `metode_kirim` pesanan.
- `apps/api/src/routes/buyer-orders.ts`: `viewOrder()` juga menambahkan `delivery`.
- `packages/shared/src/messages.ts`: `readyForDeliveryMessage` baru — isi pesan menyebut kurir yang akan mengantar, kode tetap disebut ke kurir saat barang sampai (bukan pembeli datang ke lapak).

### 4. Web
- **Pengaturan pedagang** (`apps/web/src/components/merchant/profile/merchant-profile-screen.tsx`): section baru "Pengiriman" — toggle bisa kirim, input radius (km), input biaya kirim (rupiah, `0` = gratis), memakai pola *dirty state* + `ProfileSection` yang sudah ada di file ini.
- **Checkout pembeli** (`store-front.tsx` atau komponen checkout yang dipakainya — perlu dibaca detail saat implementasi): kalau `store.delivery.enabled`, tampil pilihan "Ambil di lapak" / "Kirim ke lokasi". Pilih kirim → tampil peta (adaptasi `location-picker-map.tsx`) + kotak pencarian alamat (geocoding MapTiler, dengan fallback sembunyikan kalau tidak tersedia — lihat "Perlu dicek"), preview ongkir langsung (`distanceKm` dari `packages/shared`, dibandingkan radius toko) — "Ongkir gratis" / "Ongkir Rp X" / "Di luar jangkauan pengiriman toko ini" (tombol lanjut dimatikan). Kalau pembeli terdeteksi baru (tidak bisa dicek di depan tanpa panggil API — cukup tampilkan info umum "Pembeli baru untuk pesanan kirim wajib bayar di muka" dan biarkan API yang menolak kalau salah pilih metode bayar).
- **Status pesanan** (`order-status-view.tsx`, `merchant/orders/order-detail.tsx`): tampilkan info kirim (alamat, jarak, ongkir) kalau `delivery.method === 'kirim'`, teks "siap diambil" diganti "siap dikirim" dsb sesuai metode — daftar teks persis diserahkan ke pembuat.
- `apps/web/src/lib/api/endpoints.ts`: field baru otomatis ikut lewat skema zod yang sudah ada (`getStoreProfile`, `updateStoreProfile`, `createOrder`, dst.) — tidak perlu endpoint baru.

### 5. Tes
- `apps/api/test/`: pesanan kirim ditolak kalau toko tidak mengaktifkan; ditolak kalau di luar radius (pesan sebut radiusnya); pembeli baru (≤3 riwayat **online** selesai, transaksi Kasir tidak dihitung) wajib `qris`, ditolak kalau pilih `bayar_saat_ambil`; pembeli lama (>3) boleh keduanya; biaya kirim masuk ke `estimatedTotal`; perubahan radius/biaya toko setelah pesanan dibuat tidak mengubah pesanan lama; `GET /v1/search/stores` dan `GET /v1/stores/:slug` membawa `delivery` publik yang benar; `PATCH .../profile` menolak `enabled=true` tanpa radius, tanpa titik koordinat toko, dan tanpa QRIS/rekening; notifikasi WA pada transisi ke `siap_diambil` memakai teks kirim vs ambil sesuai `metode_kirim`.
- `packages/shared/test/`: `distanceKm` (jarak nol di titik sama, jarak masuk akal untuk dua titik berjarak diketahui).
- Gerbang penuh seperti fitur sebelumnya: `eslint .`, `turbo run typecheck test build`, `pnpm openapi`.

## Risiko / perlu persetujuan PO sebelum jalan
- Kolom baru di `toko` dan `pesanan` = perubahan skema, migrasi baru butuh persetujuan eksplisit sebelum dijalankan di DB manapun (sama seperti fitur-fitur sebelumnya).
- Asumsi "tidak ada batasan paket" untuk fitur ini perlu dikonfirmasi PO sebelum rilis (mudah ditambah lewat `canUse()` kalau berubah pikiran, tidak mengubah skema).
