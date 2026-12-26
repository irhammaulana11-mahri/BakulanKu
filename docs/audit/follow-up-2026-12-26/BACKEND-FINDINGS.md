# Backend Findings

## DA-BE-001 — P1 — Error laporan barang terlaris tertelan

**Bukti:** `apps/api/src/routes/best-sellers.ts:130-134` menangkap semua error. Setelah `fail(...)` hanya untuk `Refused`, fungsi selalu menjalankan `return null` pada baris 132. `throw error` pada baris 133 tidak terjangkau. Dengan demikian error database, timeout, atau bug tak terduga tidak diteruskan ke error handler Fastify.

**Dampak:** endpoint `/stalls/best-sellers` dan export-nya dapat menjawab tanpa payload normal ketika query salah atau database gagal, atau menyamarkan kegagalan sebagai respons kosong. Monitoring dan klien tidak mendapat respons 5xx yang dapat ditindaklanjuti. Jalur ini baru dan memiliki agregasi lintas lapak.

**Kriteria penerimaan:**

- `Refused` tetap dipetakan ke respons bisnis yang benar dan tidak menghasilkan 500.
- Error non-`Refused` diteruskan ke error handler Fastify dan menghasilkan respons 5xx standar.
- Ada tes handler yang memaksa `rankProducts`/`withContext` gagal dan memastikan error tidak berubah menjadi `null`/200 kosong.
- Endpoint sukses dan export tetap memiliki kontrak OpenAPI yang sama.

## DA-BE-002 — P1 — Estimasi selesai laundry stale setelah isi pesanan berubah

**Bukti:**

- `apps/api/src/routes/pos-bills.ts:41-45,75-81,211-213` hanya menghitung ulang `finalTotal` saat item bill ditambah/dibatalkan; `pickupAt` tidak dihitung ulang.
- Bill awal memang mengisi `pickupAt` dari durasi awal pada `pos-bills.ts:161-165`. Jika kemudian ditambah layanan 72 jam setelah layanan awal 6 jam, timestamp tetap 6 jam.
- `apps/api/src/routes/merchant-orders.ts:247-252` hanya menghitung durasi substitusi bila `order.pickupAt === null`. Pesanan online yang otomatis mendapat estimasi pada saat dibuat memiliki nilai non-null, sehingga penggantian layanan 6 jam menjadi 72 jam tidak memperbarui estimasi.
- Tidak ada penanda yang membedakan `pickupAt` yang dikirim manual oleh pembeli dari `pickupAt` yang dihitung otomatis. Karena itu kondisi `pickupAt !== null` tidak cukup untuk menentukan apakah boleh direkalibrasi.

**Dampak:** pelanggan/pedagang dapat melihat “estimasi selesai” yang lebih cepat daripada durasi layanan final. Ini memengaruhi alur laundry baru pada open bill dan konfirmasi pesanan online, bukan sekadar tampilan.

**Kriteria penerimaan:**

- Bill yang ditambah atau dikurangi layanannya menghitung estimasi dari seluruh baris aktif, dengan durasi maksimum, dalam transaksi yang sama.
- Substitusi online menghitung ulang estimasi bila waktu ambil sebelumnya berasal dari kalkulasi otomatis; waktu yang dikirim eksplisit tetap dipertahankan sesuai keputusan desain.
- Model/DB/API memiliki cara eksplisit membedakan waktu manual dan otomatis, atau aturan produk direvisi dan didokumentasikan dengan jelas.
- Tes mencakup: 6 jam → tambah 72 jam; 72 jam → hapus layanan 72 jam; substitusi 6 jam → 72 jam; serta waktu manual yang tidak berubah.
