# Temuan

Commit yang diperiksa: `80ff96a` (`main`).

## DA-BE-001: laporan barang terlaris semua lapak menggantung saat error tak terduga

> **Diperbaiki** di `369847c`. Efek menggantung terbukti oleh tes merah (`hung`), bukan lagi hanya hasil membaca kode.

- Status: NEW (sama dengan DA-BE-001 Antigravity, efek dikoreksi)
- Severity: P2
- Area: Backend
- Relasi temuan lama: tidak ada

### Bukti

`apps/api/src/routes/best-sellers.ts`, fungsi `combined`, blok `catch` (sekitar baris 130):

```ts
if (error instanceof Refused) fail(reply, error.status, error.code, error.answer);
return null;
throw error;   // tidak terjangkau
```

Kontrak fungsi: "Returns null once an answer (a refusal) has been sent." Untuk `Refused`, `fail(...)` sudah mengirim jawaban, jadi `null` benar. Untuk error lain tidak ada jawaban yang dikirim, tetapi `null` tetap dikembalikan. Kedua pemanggil menerjemahkan `null` menjadi `reply`:

- `GET .../stalls/best-sellers`: `return (await combined(...)) ?? reply;`
- `GET .../stalls/best-sellers/export`: `if (!report) return reply;`

Handler async Fastify yang mengembalikan `reply` yang belum dikirim berarti "saya akan mengirim nanti". Tidak ada yang mengirim, sehingga request menunggu sampai klien menyerah.

### Expected vs actual

- Seharusnya: error database, timeout, atau bug tak terduga diteruskan ke error handler Fastify dan menghasilkan 5xx.
- Sekarang: request menggantung tanpa respons dan tanpa 5xx, sehingga pemantauan tidak melihat kegagalan.

Catatan: ini hasil pembacaan kode dan perilaku Fastify, bukan hasil menjalankan tes. Tes merah yang memaksa `rankProducts` gagal akan membuktikannya.

### Dampak

Terbatas pada laporan baca-saja milik pemilik Juragan. Tidak ada data yang berubah, tidak ada kebocoran lintas toko, dan tidak ada transaksi uang. Karena itu P2, bukan P1. Yang hilang adalah keterlihatan: tidak ada 5xx dan satu koneksi menggantung per kegagalan.

### Rekomendasi

- Backend: buang `return null` yang salah tempat. Untuk `Refused` kirim jawaban lalu `return null`; untuk lainnya `throw error`.
- Tes: tambahkan tes yang membuat `rankProducts` melempar error biasa dan mengharapkan 500, plus tes bahwa `Refused` (periode terbalik) tetap 4xx. Tulis merah dulu.

### Acceptance criteria

- [ ] `Refused` tetap menjawab 4xx dengan kode yang sama.
- [ ] Error lain menghasilkan 5xx standar, bukan respons menggantung, untuk rute JSON dan rute ekspor.
- [ ] Kontrak OpenAPI tidak berubah.

## DA-BE-002: estimasi selesai laundry (`pickupAt`) basi

> **Diperbaiki** di `0f5a823` dengan opsi kolom penanda (migrasi `0072_waktu_ambil_otomatis`, keputusan PO). Belum dijalankan di server.

- Status: NEW (sama dengan DA-BE-002 Antigravity, cakupan lebih luas)
- Severity: P2
- Area: Backend
- Relasi temuan lama: tidak ada
- Butuh persetujuan PO bila memilih kolom penanda (skema)

### Bukti

`estimateReadyAt` (`packages/shared/src/laundry.ts`) dipakai di tiga tempat dan semuanya satu kali:

- `buyer-orders.ts:248`: pesanan online, dihitung dari `now()` **saat pesanan dibuat**.
- `pos-sales.ts:261` dan `pos-bills.ts:161`: Kasir dan bill terbuka saat dibuat.
- `merchant-orders.ts:247`: saat pedagang mengonfirmasi harga, hanya bila `order.pickupAt === null`.

Akibatnya:

1. **Bill terbuka:** tambah atau batalkan baris di `pos-bills.ts` menghitung ulang `finalTotal`, tetapi tidak `pickupAt`. Layanan 6 jam yang kemudian ditambah layanan 72 jam tetap menampilkan 6 jam.
2. **Pesanan online:** pesanan laundry selalu sudah punya `pickupAt` sejak dibuat, jadi cabang `=== null` di `confirmPrice` tidak pernah jalan untuknya. Penggantian layanan 6 jam menjadi 72 jam tidak mengubah estimasi.
3. **Jangkar waktu (tidak ada di laporan Antigravity):** estimasi pesanan online dihitung dari waktu pesanan dibuat, bukan waktu pedagang mengonfirmasi. Pesanan yang dikonfirmasi 5 jam kemudian untuk layanan 6 jam menampilkan estimasi 1 jam lagi.
4. **Baris "habis" (tidak ada di laporan Antigravity):** durasi dihitung dari baris yang diminta saat pesanan dibuat, sehingga baris yang kemudian ditandai habis tetap ikut menentukan durasi terpanjang.
5. Tidak ada penanda yang membedakan waktu ambil yang diisi pembeli dari yang dihitung otomatis, jadi `pickupAt !== null` tidak cukup untuk memutuskan boleh dihitung ulang.

### Dampak

Pembeli dan pedagang melihat "estimasi selesai" yang lebih cepat dari durasi layanan sebenarnya. Tidak menyentuh uang, stok, atau data lintas toko. Saya menilai P2: salah informasi pada fitur baru, bukan kerusakan fungsi inti.

### Rekomendasi

- **Putusan PO (skema atau aturan):** (a) kolom penanda `pickup_at_auto` lewat migrasi baru 0072; atau (b) tanpa skema: `pickupAt` selalu estimasi otomatis, dan waktu dari pembeli disimpan sebagai permintaan terpisah. Opsi (a) menyentuh skema dan butuh persetujuan eksplisit.
- Backend: satu fungsi yang menghitung ulang `pickupAt` dari semua baris aktif (durasi maksimum, baris habis dikecualikan) dan dipanggil dalam transaksi yang sama dengan tambah, batal, substitusi, dan konfirmasi. Jangkar waktu: saat konfirmasi untuk pesanan online.
- Tes: 6 jam lalu tambah 72 jam; 72 jam lalu hapus layanan 72 jam; substitusi 6 jam ke 72 jam; baris habis tidak ikut menghitung; waktu manual dari pembeli tidak berubah; konfirmasi 5 jam setelah pesanan memakai waktu konfirmasi.

### Acceptance criteria

- [ ] Keenam skenario tes di atas lulus.
- [ ] Waktu yang dikirim pembeli secara eksplisit tidak pernah ditimpa.
- [ ] UI pembeli dan pedagang menampilkan waktu final yang sama dengan API.

## DA-DOC-001: dokumentasi laundry tertinggal

- Status: NEW
- Severity: P3
- Area: Docs

### Bukti

- `docs/handoff.md:1118` masih menulis `0070_umkm_laundry.sql`. Berkas sekarang bernama `0071_umkm_laundry.sql`; `0070` adalah `0070_sesi_perangkat`.
- `docs/plan.md` tidak punya entri laundry sama sekali (`grep -i laundry` kosong), padahal aturan project meminta status task diperbarui di `plan.md` dan `handoff.md`.
- `CLAUDE.md` aturan 16 mendaftar fitur yang boleh tampil sebagai aktif, dan laundry belum ada di daftar itu padahal sudah tampil di UI.

### Rekomendasi dan kriteria penerimaan

Perbaiki lewat PR dokumentasi kecil dan terpisah. `CLAUDE.md` hanya boleh diubah atas arahan PO, lalu `pnpm sync:agents`.

- [ ] `handoff.md` menyebut 0071.
- [ ] `plan.md` punya baris laundry dengan status dan bukti gerbang (`a7d6429`).
- [ ] Keputusan PO soal daftar aturan 16 dicatat.
