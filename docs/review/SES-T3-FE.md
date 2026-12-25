# Review Frontend Tahap 3: Perangkat yang Masuk (`SES-T3-FE`)

**Cakupan:** [signed-in-devices.tsx](file:///media/data/PROJECT/BakulanKu-review-s3/apps/web/src/components/profile/signed-in-devices.tsx), pemasangan di [merchant-profile-screen.tsx](file:///media/data/PROJECT/BakulanKu-review-s3/apps/web/src/components/merchant/profile/merchant-profile-screen.tsx), kontrak di [api.ts](file:///media/data/PROJECT/BakulanKu-review-s3/packages/shared/src/api.ts) & [api.md](file:///media/data/PROJECT/BakulanKu-review-s3/docs/api.md), serta [perangkat-masuk.spec.ts](file:///media/data/PROJECT/BakulanKu-review-s3/apps/web/e2e/perangkat-masuk.spec.ts) (read-only terhadap kode, tanpa menjalankan server/tes).

## Ringkasan

Layar **"Perangkat yang masuk"** sudah siap pakai dan selaras dengan rencana Tahap 3 ([2026-12-25-sesi-perangkat.md](file:///media/data/PROJECT/BakulanKu-review-s3/docs/superpowers/plans/2026-12-25-sesi-perangkat.md)). Teks memakai Bahasa Indonesia sehari-hari dengan sapaan **"Anda"**, tanpa klaim fitur yang belum ada, tanpa hex di komponen (memakai token di [globals.css](file:///media/data/PROJECT/BakulanKu-review-s3/apps/web/src/app/globals.css)), tombol memenuhi `>= 48px`, kontras `>= 4.5:1`, aman di lebar `360px`, serta tidak menampilkan IP atau data sensitif.

**Catatan perilaku perangkat saat ini:** sesuai rencana Tahap 3 (Task 6–7), perangkat yang sedang dipakai ditandai lencana **"Perangkat ini"** dan tombolnya berlabel **"Keluar"** (bukan dinonaktifkan); konfirmasi **"Ya, keluar"** mengakhiri sesi aktif dan mengarahkan ke halaman masuk.

Tidak ada temuan **Tinggi**. Terdapat 2 temuan **Sedang** dan 2 temuan **Rendah** pada penanganan galat penyegaran dan cakupan uji.

## Temuan

| Tingkat | Lokasi | Masalah & Skenario Konkret |
|---|---|---|
| **Sedang** | `apps/web/src/components/profile/signed-in-devices.tsx:58-60` | **Galat saat `reload()` pasca-`DELETE` tertutup data lama.** Skenario: pemilik mengakhiri perangkat lain → `DELETE` sukses (204) lalu memanggil `devices.reload()`. Jika `GET /v1/auth/sessions` gagal (jaringan putus/500), `devices.data` masih berisi daftar lama sehingga kondisi `devices.error && !devices.data` bernilai salah; perangkat yang sudah diakhiri tetap tampil tanpa pesan galat. |
| **Sedang** | `apps/web/e2e/perangkat-masuk.spec.ts:68-82` | **Uji e2e belum mencakup 401, 429, galat jaringan, serta status memuat/kosong.** Skenario: e2e baru menguji 500 pada `GET` dan 404 pada `DELETE`. Belum ada uji untuk respons `401 perlu_masuk`/`sesi_diganti` saat `DELETE`, `429 terlalu_sering`, kegagalan jaringan (`ConnectionError`), status `Memuat perangkat…`, maupun daftar kosong `Belum ada perangkat`, serta belum ada unit test komponen. |
| **Rendah** | `apps/web/src/components/profile/signed-in-devices.tsx:41-46` | **`devices.reload()` tetap dipanggil saat `DELETE` gagal karena 429 atau jaringan.** Skenario: saat pengguna terkena batas laju (`429`) atau sinyal putus ketika menekan "Ya, akhiri", blok `catch` langsung memicu `GET /v1/auth/sessions` tambahan yang juga berisiko gagal dan membebani batas laju. |
| **Rendah** | `apps/web/src/components/profile/signed-in-devices.tsx:42` | **`forgetSignedIn()` tidak dipanggil saat `DELETE` menerima 401.** Skenario: jika sesi sudah kedaluwarsa sebelum tombol ditekan, `isLoginRequired(failure)` langsung `router.push(LOGIN)` sementara penanda `bk_masuk` di `localStorage` tidak dibersihkan (berbeda dengan baris 36). |

## Yang sudah baik

- **Teks & kepatuhan produk:** Sapaan konsisten memakai **"Anda"**, istilah jelas (*"Perangkat yang masuk"*, *"Terakhir aktif … WIB"*, *"masuk lagi dengan kode WhatsApp"*), tanpa bocoran alamat IP, hash token, atau User-Agent mentah (kontrak `signedInDevice` hanya mengirim `id`, `label`, `createdAt`, `lastActiveAt`, `current`).
- **Aksesibilitas & layout 360px:** Memakai `Button` (`min-h-12`), `role="region"` berlabel, `aria-label` unik per perangkat (`Akhiri ${device.label}` / `Keluar dari perangkat ini`), `break-words` + `min-w-0` mencegah gulir samping, konfirmasi dua langkah sebelum `DELETE`, serta `ErrorBlock`/`StatusBlock`/`FormError` untuk status memuat, kosong, dan galat.
- **Pembatasan peran & token desain:** Hanya dipasang untuk `store.role === 'pemilik'` di `merchant-profile-screen.tsx:234`; `perangkat-masuk.spec.ts:84-91` memastikan `karyawan` tidak melihat bagian ini dan tidak memicu `GET /v1/auth/sessions`. Tidak ada nilai warna hex di komponen.
