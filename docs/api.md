# API BakulanKu (MVP)

> Dibuat otomatis dari `apps/api/src/routes/contract.ts` dengan `pnpm openapi`. Jangan diedit manual.
> Spesifikasi lengkap (bentuk request/response): [openapi.json](openapi.json).

**Status:** sudah berjalan: login, pendaftaran pedagang dan verifikasi admin, kategori, produk, stok, harga harian, toko publik dan katalog, pesanan pembeli (buat, lihat, batalkan), jawaban barang pengganti, pesanan di sisi pedagang (papan, terima, konfirmasi harga, status, batal, selesai dengan kode ambil), pengeluaran, buku kas, dan pengaturan toko. Endpoint lain sudah dijaga, lalu menjawab `501 belum_tersedia`.

## Aturan umum

- Prefix `/v1`. Web memanggil lewat `/api/*` (proxy satu origin).
- Uang: rupiah utuh (integer). Jumlah/berat: string desimal, mis. `"0.25"`. Waktu: ISO 8601.
- Galat selalu `{ "error": { "code": "...", "message": "..." } }`; `message` berbahasa Indonesia.
- Sesi: cookie `__Host-bk_session` (httpOnly, Secure, SameSite=Lax). Pembeli tanpa akun memakai header `X-Order-Token` dari respons pembuatan pesanan.
- `Idempotency-Key` wajib untuk membuat pesanan, pengeluaran, dan perubahan stok, agar kirim ulang saat sinyal buruk tidak membuat data ganda.
- Harga tidak pernah diterima dari pembeli. Satuan dasar barang timbang dan satuan memakai `harga_harian`; satuan lain dan semua barang kemasan memakai harga di produk. Harga grosir berlaku per baris, hanya bila lebih murah.
- Stok selalu dalam satuan dasar. Publik hanya mendapat `available` ya/tidak, tanpa angka stok atau modal.
- Rokok/tembakau tidak tampil di katalog publik dan ditolak di pesanan online; satuannya hanya `bungkus`, `slop`, `dus`.
- Multi-satuan dan harga grosir mulai paket Pedagang; paket Pemula maksimal 100 produk.
- Akses diperiksa sebelum isi request dibaca, berurutan: tanpa sesi `401 perlu_masuk` (admin dan karyawan hanya punya satu sesi aktif: sesi yang diganti oleh masuk di perangkat lain mendapat `401 sesi_diganti` satu kali); bukan admin `403 tidak_diizinkan`; toko yang bukan tempat pengguna bekerja `404 toko_tidak_ditemukan`; tanpa izin `403 tidak_diizinkan` (percobaan aksi sensitif dicatat di audit log); fitur di luar paket `403 fitur_paket`; aksi sensitif (pembatalan atau koreksi transaksi, stok opname, ubah rekening, pasang atau lepas WhatsApp lapak, kelola karyawan) tanpa konfirmasi kode WhatsApp yang masih segar `403 reauth_required`. Untuk melanjutkan: `POST /auth/reauth/request`, lalu `POST /auth/reauth/verify`, lalu ulangi aksinya (berlaku beberapa menit untuk sesi itu saja; permintaan yang hanya meminta konfirmasi tidak dicatat sebagai penolakan di audit log).
- Request yang mengubah data dari situs lain ditolak `403 asal_tidak_diizinkan`.

## Alur pesanan

1. `POST /stores/{slug}/orders` → `baru`. Bila toko mengaktifkan terima otomatis, semua barang kemasan, dan stok cukup, langsung diterima.
2. Dari `baru`, pedagang memilih:
   - `POST .../accept` (hanya bila `canAcceptDirectly`) → `bayar_saat_ambil` / `menunggu_bayar`, total memakai harga saat pesanan dibuat; atau
   - `POST .../confirm-price` → `konfirmasi_harga`. Tanpa pengganti, sistem langsung meneruskan. Bila semua barang habis, pesanan dibatalkan sistem.
3. Bila ada pengganti, pesanan menunggu `POST /orders/{orderId}/substitutions`. Setelah semua dijawab, pesanan lanjut (atau batal bila tidak ada barang tersisa). Pedagang bisa menarik tawaran yang tidak dijawab.
4. `POST .../status {disiapkan}` → `disiapkan`
5. `POST .../status {siap_diambil}` → `siap_diambil`, kode ambil dibuat dan dikirim via WA
6. `POST .../pickups {code, paymentChannel}` → `selesai`: pembayaran, kas, stok, dan HPP dicatat dalam satu transaksi

## Auth

| Endpoint | Kegunaan | Akses |
|---|---|---|
| `POST /v1/auth/otp/request` | Kirim kode OTP lewat WhatsApp | publik |
| `POST /v1/auth/otp/verify` | Verifikasi OTP dan buat sesi (cookie) | publik |
| `POST /v1/auth/reauth/request` | Kirim kode OTP untuk konfirmasi aksi sensitif ke nomor Anda sendiri | login |
| `POST /v1/auth/reauth/verify` | Konfirmasi kode: aksi sensitif dibuka beberapa menit untuk sesi ini | login |
| `POST /v1/auth/logout` | Akhiri sesi | login |
| `POST /v1/auth/logout-all` | Akhiri sesi di semua perangkat | login |
| `GET /v1/auth/sessions` | Perangkat yang sedang masuk dengan akun ini (paling banyak 20) | login |
| `DELETE /v1/auth/sessions/{sessionId}` | Akhiri satu perangkat yang masuk (diaudit; sesi yang sedang dipakai sama dengan keluar) | login |
| `GET /v1/me` | Profil, toko, dan izin pengguna | login |
| `PATCH /v1/me` | Ubah nama profil pengguna (tanpa nomor HP) | login |

## Pendaftaran

| Endpoint | Kegunaan | Akses |
|---|---|---|
| `GET /v1/markets` | Daftar lokasi (pasar atau kawasan) | publik |
| `POST /v1/merchant-registrations` | Daftar sebagai pedagang | publik |
| `POST /v1/merchant-registrations/{registrationId}/otp` | Kirim kode OTP ke nomor pendaftar (setelah foto lapak diterima; juga untuk kirim ulang) | publik |
| `POST /v1/merchant-registrations/{registrationId}/photo` | Kirim satu foto lapak (JPEG, PNG atau WebP, maksimal 5 MB; hanya dilihat admin) | publik |
| `POST /v1/merchant-registrations/{registrationId}/verify` | Verifikasi nomor pendaftar | publik |
| `GET /v1/merchant-registrations/{registrationId}` | Status pendaftaran | publik |

## Admin

| Endpoint | Kegunaan | Akses |
|---|---|---|
| `POST /v1/admin/auth/login` | Masuk admin platform: surel, kata sandi, dan kode authenticator (tanpa nomor HP) | publik |
| `GET /v1/admin/totp` | Apakah kode authenticator sudah dimasukkan | admin |
| `POST /v1/admin/totp/verify` | Masukkan kode authenticator (berlaku selama sesi admin: paling lama 8 jam) | admin |
| `GET /v1/admin/merchant-registrations` | Antrean verifikasi pedagang | admin |
| `GET /v1/admin/merchant-registrations/{registrationId}/photo` | Foto lapak dari pendaftar (tidak pernah publik) | admin |
| `GET /v1/admin/merchant-registrations/{registrationId}/slug-suggestions` | Link toko yang masih bebas untuk sebuah pendaftaran, terbaik dulu | admin |
| `POST /v1/admin/merchant-registrations/{registrationId}/approve` | Setujui: buat toko, pemilik, uji coba 30 hari, kirim link onboarding | admin |
| `POST /v1/admin/merchant-registrations/{registrationId}/reject` | Tolak pendaftaran | admin |
| `POST /v1/admin/merchant-registrations/{registrationId}/cancel` | Batalkan pendaftaran yang tidak pernah memasukkan kode WhatsApp (tanpa pesan ke nomornya, diaudit) | admin |
| `GET /v1/admin/stores` | Daftar toko, bisa dicari dan disaring | admin |
| `GET /v1/admin/stores/{targetStoreId}` | Detail toko tanpa data keuangan (pembukaan dicatat di audit) | admin |
| `POST /v1/admin/stores/{targetStoreId}/status` | Nonaktifkan atau aktifkan toko (alasan wajib, diaudit, pemilik dikabari lewat WhatsApp) | admin |
| `GET /v1/admin/stores/{targetStoreId}/reviews` | Rating & ulasan toko, nomor pembeli disamarkan (moderasi) | admin |
| `DELETE /v1/admin/stores/{targetStoreId}/reviews/{reviewId}` | Hapus ulasan tidak pantas (alasan wajib, diaudit) | admin |
| `GET /v1/admin/users` | Daftar pengguna, bisa dicari | admin |
| `GET /v1/admin/users/{userId}` | Detail pengguna dan toko tempatnya bekerja (pembukaan dicatat di audit) | admin |
| `POST /v1/admin/stores/{targetStoreId}/support-access` | Buka akses bantuan ke satu toko (tiket dan alasan wajib, maksimal 8 jam, tercatat di audit) | admin |
| `GET /v1/admin/stores/{targetStoreId}/support-access` | Akses bantuan yang sedang berlaku untuk toko ini | admin |
| `GET /v1/admin/stores/{targetStoreId}/orders-today` | Jumlah pesanan hari ini per status, hanya saat akses bantuan berlaku (pembacaan dan penolakan dicatat di audit) | admin |
| `GET /v1/admin/stores/{targetStoreId}/subscription` | Paket, masa berlaku, dan tagihan toko (hanya baca) | admin |
| `POST /v1/admin/stores/{targetStoreId}/subscription/change` | Ubah paket toko secara manual (tiket dan alasan wajib, diaudit) | admin |
| `GET /v1/admin/plan-requests` | Antrean permohonan paket (yang menunggu diperiksa lebih dulu) dan jumlahnya | admin |
| `GET /v1/admin/plan-requests/{requestId}/proof/{proofId}` | Bukti transfer sebuah permohonan | admin |
| `POST /v1/admin/plan-requests/{requestId}/approve` | Setujui: tagihan lunas dibuat dan paket toko berubah (diaudit) | admin |
| `POST /v1/admin/plan-requests/{requestId}/refuse` | Tolak dengan alasan (diaudit); paket tidak berubah | admin |
| `GET /v1/admin/platform/prices` | Harga paket per siklus (kosong = belum diatur, 0 = gratis) | admin |
| `PUT /v1/admin/platform/prices` | Atur harga paket per siklus (tiket dan alasan wajib, diaudit) | admin |
| `GET /v1/admin/platform/bank-account` | Rekening penerima langganan (nomor hanya empat angka terakhir) | admin |
| `PUT /v1/admin/platform/bank-account` | Ganti rekening penerima langganan (tiket dan alasan wajib, diaudit) | admin |
| `POST /v1/admin/stores/{targetStoreId}/invoices` | Terbitkan tagihan langganan (jumlah dari tabel harga) | admin |
| `POST /v1/admin/stores/{targetStoreId}/invoices/{invoiceId}/mark-paid` | Tandai tagihan lunas: paket dan masa berlaku toko ikut berubah dalam satu transaksi | admin |
| `POST /v1/admin/stores/{targetStoreId}/invoices/{invoiceId}/cancel` | Batalkan tagihan yang belum dibayar | admin |
| `GET /v1/admin/audit` | Catatan audit, bisa disaring menurut kategori, hasil, toko, dan tanggal | admin |
| `GET /v1/admin/backups` | Riwayat pencadangan database (60 terakhir) | admin |
| `POST /v1/admin/backups` | Minta pencadangan sekarang (satu per waktu, diaudit); dikerjakan oleh server | admin |
| `GET /v1/admin/backups/settings` | Jadwal dan batas simpan pencadangan | admin |
| `PUT /v1/admin/backups/settings` | Ubah jadwal (jam WIB) dan batas simpan pencadangan; diaudit, dijalankan oleh server | admin |
| `POST /v1/admin/backups/{backupId}/verify` | Minta pemeriksaan keutuhan satu pencadangan (satu per waktu, diaudit); dikerjakan oleh server | admin |
| `GET /v1/admin/summary` | Ringkasan angka untuk halaman pertama admin (hari ini menurut WIB) | admin |
| `GET /v1/admin/whatsapp-failures` | Pesan WhatsApp yang terakhir gagal terkirim (waktu, jenis, toko, kode alasan; tanpa nomor dan isi) | admin |

## Pengaturan platform

| Endpoint | Kegunaan | Akses |
|---|---|---|
| `GET /v1/support-contact` | Kontak bantuan dan profil footer (publik) | publik |
| `GET /v1/plan-prices` | Harga paket yang diatur admin (publik; kosong = belum diatur, 0 = gratis) | publik |
| `GET /v1/admin/settings` | Pengaturan platform | admin |
| `PUT /v1/admin/settings` | Simpan nomor WhatsApp bantuan, nama aplikasi, deskripsi, dan email PIC (diaudit) | admin |
| `GET /v1/admin/wa-gateways` | Daftar gateway WhatsApp platform dan status ujinya | admin |
| `PUT /v1/admin/wa-gateways/{gatewayId}` | Simpan alamat, ID sesi, dan kunci gateway (kunci disegel, tidak bisa dibaca lagi; perubahan mematikan gateway sampai diuji ulang; diaudit) | admin |
| `POST /v1/admin/wa-gateways/{gatewayId}/test` | Uji gateway: worker mengirim satu pesan ke nomor admin sendiri | admin |
| `POST /v1/admin/wa-gateways/{gatewayId}/activate` | Pakai gateway ini untuk semua pesan WhatsApp (hanya setelah lolos uji; diaudit) | admin |
| `POST /v1/admin/wa-gateways/deactivate` | Matikan gateway aktif: pesan kembali lewat pengaturan bawaan server (diaudit) | admin |

## Toko publik

| Endpoint | Kegunaan | Akses |
|---|---|---|
| `GET /v1/search/stores` | Cari lapak menurut nama, lokasi, atau barang yang dijual | publik |
| `GET /v1/stores/{slug}` | Profil toko | publik |
| `GET /v1/stores/{slug}/products` | Katalog dengan harga terbaru | publik |
| `GET /v1/stores/{slug}/products/{productId}/photo/{photoId}` | Foto produk di katalog (hanya produk yang tampil di katalog) | publik |
| `GET /v1/stores/{slug}/reviews` | Rating & ulasan pembeli (tanpa nomor HP) | publik |

## Pesanan pembeli

| Endpoint | Kegunaan | Akses |
|---|---|---|
| `POST /v1/stores/{slug}/orders` | Buat pesanan tanpa login | publik |
| `POST /v1/orders/lookup` | Lacak pesanan dengan kode dan nomor WhatsApp pemesan | publik |
| `POST /v1/orders/find/request` | Kirim kode WhatsApp untuk mencari pesanan; jawabannya sama untuk nomor yang tidak punya pesanan | publik |
| `POST /v1/orders/find/verify` | Tukar kode WhatsApp dengan daftar pesanan (berjalan dan 30 hari terakhir) beserta link-nya (tanpa sesi) | publik |
| `GET /v1/me/orders` | Pesanan saya: daftar pesanan (berjalan dan 30 hari terakhir) untuk nomor yang sedang masuk, beserta link-nya | login |
| `GET /v1/orders/{orderId}` | Status, total final, dan kode ambil | link pesanan / login |
| `POST /v1/orders/{orderId}/cancel` | Batalkan sebelum disiapkan | link pesanan / login |
| `POST /v1/orders/{orderId}/confirm-phone` | Pembeli menekan "Ya, ini pesanan saya": nomor terbukti milik pemesan | link pesanan / login |
| `POST /v1/orders/{orderId}/resend-confirmation` | Kirim ulang pesan konfirmasi ke WhatsApp pemesan (satu per menit, tiga kali) | link pesanan / login |
| `POST /v1/orders/{orderId}/add-on` | Tambah barang ke pesanan yang belum siap: menjadi pesanan tambahan dengan kode sendiri | link pesanan / login |
| `POST /v1/orders/{orderId}/substitutions` | Setujui atau tolak barang pengganti | link pesanan / login |
| `POST /v1/orders/{orderId}/review` | Beri atau ubah rating untuk toko (hanya setelah pesanan selesai) | link pesanan / login |
| `POST /v1/orders/{orderId}/proof` | Kirim bukti bayar (pesanan bayar di muka; foto atau PDF, maksimal 5 MB) | link pesanan / login |
| `GET /v1/orders/{orderId}/proof/{proofId}` | Bukti bayar yang dikirim pembeli (tidak pernah publik) | link pesanan / login |

## Pesanan pedagang

| Endpoint | Kegunaan | Akses |
|---|---|---|
| `GET /v1/merchant/stores/{storeId}/orders` | Papan pesanan | `pesanan.lihat` |
| `GET /v1/merchant/stores/{storeId}/orders/{orderId}` | Detail pesanan | `pesanan.lihat` |
| `GET /v1/merchant/stores/{storeId}/orders/{orderId}/proof/{proofId}` | Bukti bayar dari pembeli | `pesanan.proses` |
| `POST /v1/merchant/stores/{storeId}/orders/{orderId}/payment/accept` | Pembayaran masuk: uang dicatat (pembayaran dan buku kas) dan pesanan disiapkan, dalam satu transaksi | `pesanan.proses` |
| `POST /v1/merchant/stores/{storeId}/orders/{orderId}/payment/refuse` | Pembayaran belum masuk: pembeli diberi tahu dan boleh mengirim bukti lagi | `pesanan.proses` |
| `POST /v1/merchant/stores/{storeId}/orders/{orderId}/resend-message` | Kirim ulang pesan WhatsApp ke pembeli yang gagal terkirim | `pesanan.proses` |
| `POST /v1/merchant/stores/{storeId}/orders/{orderId}/accept` | Terima langsung: semua barang kemasan dan stok cukup | `pesanan.proses` |
| `POST /v1/merchant/stores/{storeId}/orders/{orderId}/items/{itemId}/withdraw-substitute` | Tarik tawaran pengganti yang belum dijawab (barang jadi habis) | `pesanan.konfirmasi_harga` |
| `POST /v1/merchant/stores/{storeId}/orders/{orderId}/confirm-price` | Timbang dan kirim total final | `pesanan.konfirmasi_harga` |
| `POST /v1/merchant/stores/{storeId}/orders/{orderId}/status` | Tandai disiapkan / siap diambil | `pesanan.proses` |
| `POST /v1/merchant/stores/{storeId}/orders/{orderId}/cancel` | Batalkan dengan alasan (diaudit); `noShow` bila pembeli tidak datang. Pesanan yang sudah dibayar: kas dibalik | `pesanan.batalkan` |
| `POST /v1/merchant/stores/{storeId}/pickups` | Scan kode ambil: selesai dan masuk buku kas | `pesanan.proses` |

## Pengaturan toko

| Endpoint | Kegunaan | Akses |
|---|---|---|
| `GET /v1/merchant/stores/{storeId}/blocked-numbers` | Nomor yang tidak boleh memesan di toko ini | `toko.pengaturan` |
| `POST /v1/merchant/stores/{storeId}/blocked-numbers` | Blokir nomor (sensitif: kode WhatsApp, diaudit) | `toko.blokir_nomor` |
| `DELETE /v1/merchant/stores/{storeId}/blocked-numbers/{blockedId}` | Buka blokir nomor (sensitif: kode WhatsApp, diaudit) | `toko.blokir_nomor` |
| `GET /v1/merchant/stores/{storeId}/settings` | Pengaturan pesanan dan jam buka | `toko.pengaturan` |
| `PATCH /v1/merchant/stores/{storeId}/settings` | Ubah pesanan online, terima otomatis, dan jam buka | `toko.pengaturan` |
| `GET /v1/merchant/stores/{storeId}/profile` | Profil lapak, lokasi, patokan lapak, dan titik koordinat peta | `toko.pengaturan` |
| `PATCH /v1/merchant/stores/{storeId}/profile` | Ubah nama lapak, lokasi, patokan lapak, kategori, dan titik koordinat (tanpa nomor HP) | `toko.pengaturan` |
| `POST /v1/merchant/stores/{storeId}/reactivate` | Aktifkan kembali toko yang nonaktif otomatis karena tidak ada transaksi 90 hari (bukan yang dinonaktifkan admin) | `toko.pengaturan` |
| `GET /v1/merchant/stores/{storeId}/bank-account` | Rekening toko (nomor hanya empat angka terakhir) | `toko.pengaturan` |
| `PUT /v1/merchant/stores/{storeId}/bank-account` | Ganti rekening toko. Aksi sensitif: wajib kode WhatsApp, diaudit, dan sesi lain berakhir | `rekening.ubah` |
| `GET /v1/merchant/stores/{storeId}/qris` | QRIS statis milik toko (kodenya juga terlihat pembeli yang memesan) | `toko.pengaturan` |
| `PUT /v1/merchant/stores/{storeId}/qris` | Simpan QRIS statis toko. Aksi sensitif: autentikasi ulang dan diaudit. Kode dinamis atau bernominal ditolak | `rekening.ubah` |
| `DELETE /v1/merchant/stores/{storeId}/qris` | Hapus QRIS toko (aksi sensitif, diaudit). Ditolak (409) bila masih ada pesanan bayar di muka yang belum selesai, atau pengiriman menyala dan toko belum punya rekening | `rekening.ubah` |
| `GET /v1/merchant/stores/{storeId}/wa-settings` | WhatsApp lapak: sesi sendiri dan hasil uji terakhir (kunci tidak pernah ditampilkan) | `toko.pengaturan` |
| `PUT /v1/merchant/stores/{storeId}/wa-settings` | Pasang atau ganti sesi WhatsApp lapak (paket Juragan). Aksi sensitif: wajib kode WhatsApp dan diaudit. Status kembali ke belum_diuji | `wa.ubah` |
| `DELETE /v1/merchant/stores/{storeId}/wa-settings` | Lepas sesi WhatsApp lapak (pesan kembali lewat sesi platform). Aksi sensitif: wajib kode WhatsApp dan diaudit | `wa.ubah` |
| `POST /v1/merchant/stores/{storeId}/wa-settings/test` | Kirim satu pesan uji ke nomor pemilik lewat sesi lapak (paket Juragan). Berjalan di worker: jawab 202, lalu baca statusnya | `toko.pengaturan` |
| `GET /v1/merchant/stores/{storeId}/billing` | Paket, tagihan, dan rekening tujuan transfer (hanya saat ada tagihan belum dibayar) | `langganan.kelola` |
| `GET /v1/merchant/stores/{storeId}/billing/requests` | Permohonan paket, harga yang bisa dipilih, dan rekening tujuan transfer | `langganan.kelola` |
| `POST /v1/merchant/stores/{storeId}/billing/requests` | Ajukan paket (harga dikunci dari harga platform; satu permohonan terbuka per toko) | `langganan.kelola` |
| `POST /v1/merchant/stores/{storeId}/billing/requests/{requestId}/proof` | Unggah bukti transfer (foto atau PDF, maksimal 5 MB, sampai 5 berkas) | `langganan.kelola` |
| `POST /v1/merchant/stores/{storeId}/billing/requests/{requestId}/submit` | Kirim permohonan ke admin untuk diperiksa (perlu minimal satu bukti) | `langganan.kelola` |
| `POST /v1/merchant/stores/{storeId}/billing/requests/{requestId}/cancel` | Batalkan permohonan yang masih terbuka | `langganan.kelola` |
| `GET /v1/merchant/stores/{storeId}/billing/requests/{requestId}/proof/{proofId}` | Bukti transfer (hanya pemilik toko; tidak pernah publik) | `langganan.kelola` |

## Kasir

| Endpoint | Kegunaan | Akses |
|---|---|---|
| `POST /v1/merchant/stores/{storeId}/pos-sales` | Jual langsung di lapak: selesai, dibayar, masuk kas, stok berkurang (satu transaksi) | `kasir.transaksi` |
| `GET /v1/merchant/stores/{storeId}/pos-sales` | Penjualan kasir pada satu hari (hari ini bila tanpa tanggal), terbaru dulu | `kasir.transaksi` |
| `POST /v1/merchant/stores/{storeId}/pos-sales/{orderId}/void` | Batalkan penjualan kasir: barang kembali ke stok, uang dibalik di buku kas (pemilik, diaudit) | `pesanan.batalkan` |
| `POST /v1/merchant/stores/{storeId}/pos-bills` | Buka bill untuk pembeli yang masih belanja: stok langsung dipesan | `kasir.transaksi` |
| `GET /v1/merchant/stores/{storeId}/pos-bills` | Bill yang masih terbuka di toko ini, terlama dulu | `kasir.transaksi` |
| `POST /v1/merchant/stores/{storeId}/pos-bills/{orderId}/items` | Tambah barang ke bill terbuka | `kasir.transaksi` |
| `POST /v1/merchant/stores/{storeId}/pos-bills/{orderId}/items/{itemId}/cancel` | Batalkan satu barang di bill terbuka: stok kembali | `kasir.transaksi` |
| `POST /v1/merchant/stores/{storeId}/pos-bills/{orderId}/pay` | Bayar bill terbuka: selesai, masuk kas atau bon (satu transaksi) | `kasir.transaksi` |
| `POST /v1/merchant/stores/{storeId}/pos-bills/{orderId}/cancel` | Batalkan seluruh bill terbuka: stok kembali | `kasir.transaksi` |
| `GET /v1/merchant/stores/{storeId}/shifts/current` | Shift kasir yang sedang buka (kalau ada) dan saran modal awal dari shift terakhir | `kasir.transaksi` |
| `GET /v1/merchant/stores/{storeId}/shifts` | Riwayat semua shift kasir lapak: modal awal, uang seharusnya, uang dihitung, selisih | `kas.lihat_laporan` |
| `POST /v1/merchant/stores/{storeId}/shifts` | Buka shift kasir dengan modal awal laci (satu shift terbuka per lapak; diaudit) | `kasir.transaksi` |
| `POST /v1/merchant/stores/{storeId}/shifts/{shiftId}/close` | Tutup shift dengan uang tunai yang dihitung; selisih wajib dijelaskan, tidak menulis buku kas (diaudit) | `kasir.transaksi` |

## Kategori

| Endpoint | Kegunaan | Akses |
|---|---|---|
| `GET /v1/merchant/stores/{storeId}/categories` | Daftar kategori | `produk.lihat` |
| `POST /v1/merchant/stores/{storeId}/categories` | Tambah kategori | `produk.ubah` |
| `PATCH /v1/merchant/stores/{storeId}/categories/{categoryId}` | Ganti nama atau urutan kategori | `produk.ubah` |

## Produk

| Endpoint | Kegunaan | Akses |
|---|---|---|
| `GET /v1/merchant/stores/{storeId}/products` | Daftar produk, bisa dicari atau lewat barcode | `produk.lihat` |
| `POST /v1/merchant/stores/{storeId}/products` | Tambah produk (paket Pemula maksimal 100) | `produk.ubah` |
| `PATCH /v1/merchant/stores/{storeId}/products/{productId}` | Ubah produk dan satuannya | `produk.ubah` |
| `GET /v1/merchant/stores/{storeId}/products/{productId}/recipe` | Resep menu: bahan, takaran per satuan dasar, dan perkiraan HPP | `produk.lihat` |
| `PUT /v1/merchant/stores/{storeId}/products/{productId}/recipe` | Ganti seluruh resep menu (daftar kosong menghapusnya). Hanya bahan baku; menu tidak boleh melacak stok sendiri | `produk.ubah` |
| `PUT /v1/merchant/stores/{storeId}/products/{productId}/photo` | Pasang atau ganti foto produk (JPEG atau WebP, maksimal 400 KB, boleh tidak ada) | `produk.ubah` |
| `DELETE /v1/merchant/stores/{storeId}/products/{productId}/photo` | Hapus foto produk | `produk.ubah` |
| `GET /v1/merchant/stores/{storeId}/products/{productId}/photo/{photoId}` | Foto produk (alamatnya berubah bila fotonya diganti) | `produk.lihat` |

## Stok

| Endpoint | Kegunaan | Akses |
|---|---|---|
| `GET /v1/merchant/stores/{storeId}/products/{productId}/stock-movements` | Riwayat keluar masuk stok | `stok.lihat` |
| `GET /v1/merchant/stores/{storeId}/stock/low` | Barang yang stoknya habis atau menipis: jumlah semuanya dan beberapa yang paling perlu diisi | `stok.lihat` |
| `GET /v1/merchant/stores/{storeId}/stock/report` | Laporan keluar masuk barang satu periode (maksimal 366 hari): stok awal, masuk, keluar, rusak, penyesuaian, stok akhir per produk | `stok.lihat` |
| `GET /v1/merchant/stores/{storeId}/stock/export` | Unduh laporan keluar masuk barang satu periode sebagai berkas Excel (.xlsx) | `stok.lihat` |
| `POST /v1/merchant/stores/{storeId}/stock-adjustments` | Barang masuk, rusak, atau hitung ulang satu produk (diaudit) | `stok.opname` |
| `GET /v1/merchant/stores/{storeId}/stock-takes` | Daftar stok opname | `stok.opname` |
| `POST /v1/merchant/stores/{storeId}/stock-takes` | Mulai stok opname: semua barang berstok dicatat jumlah di buku saat ini | `stok.opname` |
| `GET /v1/merchant/stores/{storeId}/stock-takes/{stockTakeId}` | Rincian stok opname | `stok.opname` |
| `PATCH /v1/merchant/stores/{storeId}/stock-takes/{stockTakeId}/counts` | Isi hasil hitung barang | `stok.opname` |
| `POST /v1/merchant/stores/{storeId}/stock-takes/{stockTakeId}/finish` | Selesaikan stok opname: selisih tiap barang yang sudah dihitung dicatat sebagai penyesuaian, diaudit | `stok.opname` |

## Karyawan

| Endpoint | Kegunaan | Akses |
|---|---|---|
| `GET /v1/merchant/stores/{storeId}/staff` | Daftar karyawan toko dan batas paketnya (tetap bisa dibaca setelah paket turun, supaya pemilik bisa mencabut). Hanya membaca, jadi tanpa kode WhatsApp | `toko.pengaturan` |
| `POST /v1/merchant/stores/{storeId}/staff` | Tambah karyawan dengan nomor WhatsApp. Aksi sensitif: wajib kode WhatsApp dan diaudit. 409 batas_karyawan bila melebihi paket; 409 nomor_tidak_bisa_ditambahkan bila nomor itu pemilik, admin, atau sudah karyawan | `karyawan.kelola` |
| `PATCH /v1/merchant/stores/{storeId}/staff/{staffUserId}` | Ubah izin karyawan (hanya izin yang boleh diberikan). Aksi sensitif: wajib kode WhatsApp dan diaudit | `karyawan.kelola` |
| `DELETE /v1/merchant/stores/{storeId}/staff/{staffUserId}` | Cabut karyawan: keanggotaan di toko ini dihapus, jadi aksesnya hilang saat itu juga; riwayat pesanan, kas, dan audit tetap. Aksi sensitif: wajib kode WhatsApp dan diaudit | `karyawan.kelola` |

## Tim

| Endpoint | Kegunaan | Akses |
|---|---|---|
| `GET /v1/merchant/stores/{storeId}/workers` | Daftar pekerja lapak dan batas paketnya (tetap bisa dibaca setelah paket turun) | `tim.kelola` |
| `POST /v1/merchant/stores/{storeId}/workers` | Tambah pekerja, dengan atau tanpa akun karyawan. 409 batas_pekerja bila melebihi paket; diaudit | `tim.kelola` |
| `PATCH /v1/merchant/stores/{storeId}/workers/{workerId}` | Ubah nama, tugas, hari kerja, akun terhubung, atau nonaktifkan pekerja; diaudit | `tim.kelola` |
| `GET /v1/merchant/stores/{storeId}/attendance` | Absensi semua pekerja dalam satu bulan, dengan jumlah per status | `tim.kelola` |
| `GET /v1/merchant/stores/{storeId}/team/recap` | Rekap bulanan tim: hari per status, gaji dibayar, kasbon diberikan dan sisa kasbon per pekerja (pemilik) | `tim.kelola` |
| `PUT /v1/merchant/stores/{storeId}/workers/{workerId}/attendance/{date}` | Catat atau koreksi absensi satu pekerja pada satu hari (pemilik); koreksi mencatat nilai lama dan baru di audit | `tim.kelola` |
| `GET /v1/merchant/stores/{storeId}/attendance/me` | Absensi saya bulan ini (pekerja dengan akun). 404 bukan_pekerja bila akun belum dihubungkan ke pekerja | `absensi.mandiri` |
| `POST /v1/merchant/stores/{storeId}/attendance/me/clock-in` | Absen Masuk hari ini (zona waktu lapak). 409 sudah_tercatat bila hari ini sudah ada catatan | `absensi.mandiri` |
| `POST /v1/merchant/stores/{storeId}/attendance/me/clock-out` | Absen Pulang hari ini. 409 belum_masuk bila belum Masuk | `absensi.mandiri` |
| `GET /v1/merchant/stores/{storeId}/workers/{workerId}/pay-rule` | Aturan gaji yang berlaku dan riwayatnya (tetap bisa dibaca setelah paket turun) | `tim.kelola` |
| `PUT /v1/merchant/stores/{storeId}/workers/{workerId}/pay-rule` | Tetapkan aturan gaji yang berlaku dari satu tanggal (riwayat tidak ditimpa; diaudit) | `tim.kelola` |
| `POST /v1/merchant/stores/{storeId}/payslips/preview` | Hitung slip gaji satu periode tanpa menyimpan. 409 aturan_belum_ada, 400 periode_belum_selesai | `tim.kelola` |
| `POST /v1/merchant/stores/{storeId}/payslips` | Bayar slip: angka dibekukan, satu pengeluaran gaji dan satu kas keluar dalam satu transaksi. 409 sudah_dibayar, periode_beririsan, kasbon_melebihi_sisa | `tim.kelola` |
| `GET /v1/merchant/stores/{storeId}/payslips` | Slip gaji yang sudah dibayar atau dibatalkan, terbaru dulu (tetap bisa dibaca setelah paket turun) | `tim.kelola` |
| `POST /v1/merchant/stores/{storeId}/payslips/{payslipId}/cancel` | Batalkan slip dibayar: kas pembalik, sisa kasbon kembali (pemilik, diaudit) | `kas.koreksi` |
| `GET /v1/merchant/stores/{storeId}/workers/{workerId}/advances` | Kasbon seorang pekerja dan sisanya | `tim.kelola` |
| `POST /v1/merchant/stores/{storeId}/workers/{workerId}/advances` | Beri kasbon: tercatat sebagai pengeluaran gaji dan kas keluar; sisanya dipotong lewat slip | `tim.kelola` |
| `GET /v1/merchant/stores/{storeId}/payslips/me` | Slip gaji saya yang sudah dibayar (pekerja dengan akun). 404 bukan_pekerja bila akun belum dihubungkan | `absensi.mandiri` |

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
| `GET /v1/merchant/stores/{storeId}/cash/report` | Laporan uang masuk dan keluar per periode (maksimal 366 hari) | `kas.lihat_laporan` |
| `GET /v1/merchant/stores/{storeId}/profit/report` | Laporan untung rugi per periode (maksimal 366 hari): penjualan, modal barang, biaya | `kas.lihat_laporan` |
| `GET /v1/merchant/stores/{storeId}/reports/best-sellers` | Barang terlaris satu periode (maksimal 366 hari): jumlah terjual, penjualan, dan untung per barang | `kas.lihat_laporan` |
| `GET /v1/merchant/stores/{storeId}/reports/best-sellers/export` | Unduh barang terlaris satu periode sebagai berkas Excel (.xlsx), paling banyak 200 barang | `kas.lihat_laporan` |
| `GET /v1/merchant/stores/{storeId}/cash/export` | Unduh laporan kas satu periode sebagai berkas Excel (.xlsx), tanpa data pribadi pembeli | `kas.lihat_laporan` |
| `POST /v1/merchant/stores/{storeId}/cash/entries/{entryId}/reverse` | Koreksi dengan transaksi pembalik (diaudit) | `kas.koreksi` |

## Kulakan

| Endpoint | Kegunaan | Akses |
|---|---|---|
| `GET /v1/merchant/stores/{storeId}/suppliers` | Daftar pemasok | `kulakan.catat` |
| `POST /v1/merchant/stores/{storeId}/suppliers` | Tambah pemasok | `kulakan.catat` |
| `PATCH /v1/merchant/stores/{storeId}/suppliers/{supplierId}` | Ubah atau nonaktifkan pemasok | `kulakan.catat` |
| `GET /v1/merchant/stores/{storeId}/purchases` | Daftar kulakan | `kulakan.catat` |
| `POST /v1/merchant/stores/{storeId}/purchases` | Catat kulakan: stok masuk dengan modalnya, pengeluaran, dan kas dalam satu transaksi | `kulakan.catat` |
| `GET /v1/merchant/stores/{storeId}/purchases/{purchaseId}` | Rincian kulakan | `kulakan.catat` |
| `POST /v1/merchant/stores/{storeId}/purchases/{purchaseId}/void` | Batalkan kulakan: stok, pengeluaran, dan kas dibalik (diaudit) | `kulakan.batalkan` |

## Lapak

| Endpoint | Kegunaan | Akses |
|---|---|---|
| `GET /v1/merchant/stores/{storeId}/stalls` | Lapak milik pemilik ini (lapak utama dan tambahan) dan batas paketnya | `toko.pengaturan` |
| `GET /v1/merchant/stores/{storeId}/stalls/cash-report` | Laporan uang masuk dan keluar semua lapak pemilik, digabung dan per lapak (paket Juragan, hanya pemilik) | `lapak.kelola` |
| `GET /v1/merchant/stores/{storeId}/stalls/stock` | Stok semua lapak pemilik, per lapak (paket Juragan, hanya pemilik) | `lapak.kelola` |
| `GET /v1/merchant/stores/{storeId}/stalls/transfers` | Riwayat transfer stok antar lapak pemilik (paket Juragan, hanya pemilik) | `lapak.kelola` |
| `POST /v1/merchant/stores/{storeId}/stalls/transfers` | Pindahkan stok dari satu lapak ke lapak lain milik pemilik, dalam satu transaksi (diaudit; buku kas tidak berubah) | `lapak.kelola` |
| `POST /v1/merchant/stores/{storeId}/stalls/transfers/{transferId}/void` | Batalkan transfer stok: barang kembali bila stok di lapak tujuan masih cukup (diaudit) | `lapak.kelola` |
| `POST /v1/merchant/stores/{storeId}/stalls/product-copy` | Salin barang ke lapak lain milik pemilik (stok mulai dari nol) | `lapak.kelola` |
| `POST /v1/merchant/stores/{storeId}/stalls` | Tambah lapak (hanya dari lapak utama, paket Juragan, diaudit) | `lapak.kelola` |
| `GET /v1/merchant/stores/{storeId}/stalls/best-sellers/export` | Unduh barang terlaris semua lapak pemilik (digabung, dengan rincian per lapak) sebagai berkas Excel (.xlsx), paling banyak 200 barang | `lapak.kelola` |
| `GET /v1/merchant/stores/{storeId}/stalls/best-sellers` | Barang terlaris semua lapak pemilik digabung per barang dan satuan (paket Juragan, hanya pemilik) | `lapak.kelola` |

## Bon

| Endpoint | Kegunaan | Akses |
|---|---|---|
| `GET /v1/merchant/stores/{storeId}/customers` | Daftar pelanggan bon dengan sisa utangnya | `bon.lihat` |
| `POST /v1/merchant/stores/{storeId}/customers` | Tambah pelanggan bon | `bon.kelola` |
| `GET /v1/merchant/stores/{storeId}/customers/{customerId}` | Rincian pelanggan bon | `bon.lihat` |
| `PATCH /v1/merchant/stores/{storeId}/customers/{customerId}` | Ubah nama, nomor, batas bon, pengingat, atau nonaktifkan pelanggan | `bon.kelola` |
| `GET /v1/merchant/stores/{storeId}/customers/{customerId}/entries` | Riwayat bon dan pembayaran satu pelanggan | `bon.lihat` |
| `POST /v1/merchant/stores/{storeId}/customers/{customerId}/debts` | Catat bon: barang dibawa, dibayar nanti | `bon.kelola` |
| `POST /v1/merchant/stores/{storeId}/customers/{customerId}/payments` | Catat bayar bon (uang masuk di buku kas, boleh dicicil) | `bon.kelola` |
| `POST /v1/merchant/stores/{storeId}/customers/{customerId}/entries/{entryId}/reverse` | Batalkan catatan bon atau bayar dengan transaksi pembalik (diaudit) | `kas.koreksi` |
