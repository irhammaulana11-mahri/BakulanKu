# Open bill di menu Kasir — rancangan

Status: disetujui PO 16 Des 2026. Tanggal: 16 Des 2026.

## Maksud

Pedagang (kafe, toko kue, warung makan) sering melayani pelanggan yang memesan, lalu menambah pesanan beberapa kali sebelum membayar. Kasir sekarang hanya bisa satu transaksi sekali jalan: barang dipilih, dibayar, selesai. Open bill menambahkan "bill terbuka" yang bisa diisi bertahap lalu dibayar di akhir. Hanya di menu Kasir; pesanan online tidak berubah.

## Keputusan PO (16 Des 2026)

- Stok **berkurang saat barang masuk ke bill**, bukan saat dibayar.
- Bill dibuka **kasir atas permintaan pelanggan**, dikenali dengan **nama pemesan**.
- **Maksimal 5 bill terbuka** per toko pada satu waktu.
- Pembayaran di akhir **sama dengan penjualan Kasir biasa** (tunai, QRIS lapak, bon) dan hasilnya pesanan `selesai` seperti biasa.
- Pendekatan **A**: bill adalah pesanan Kasir (`sumber = 'kasir'`) dengan status baru `bill_terbuka`.

## Tujuan

- Bill tersimpan di server: HP mati atau ganti perangkat/karyawan tidak menghilangkannya.
- Stok, HPP, dan kas tetap benar tanpa logika baru yang menggandakan yang sudah teruji.
- Bill terbuka tidak pernah dihitung sebagai uang masuk.

## Bukan tujuan

- Tidak ada meja/nomor meja, split bill, pindah bill antar meja, diskon, atau pembayaran sebagian. Satu bill dibayar penuh dengan satu cara.
- Tidak ada pelanggan yang melihat bill sendiri (tanpa link lacak, tanpa WA).
- Bukan bagian pesanan online; tidak muncul di papan pesanan online maupun di hitungan pesanan terbuka per nomor.
- Tidak ada transaksi offline (aturan proyek).

## Pendekatan yang dipertimbangkan

- **A (dipilih):** bill = pesanan Kasir berstatus `bill_terbuka`. Memakai item pesanan, mutasi stok, biaya item (HPP), pembatalan Kasir yang sudah ada.
- **B (ditolak):** tabel bill terpisah lalu dijadikan pesanan saat dibayar. Stok keluar terikat ke item pesanan (`stok_mutasi.item_pesanan_id`, unik per item untuk jenis `keluar`) dan harus berkurang sebelum pesanan ada, jadi harus mengubah tabel append-only dan menggandakan logika harga/stok/HPP.

## Perilaku

**Membuka bill.** Kasir mengisi nama pemesan (2–40 huruf) dan barang pertama. Membuat pesanan Kasir `bill_terbuka`, nama pemesan di `nama_pembeli`, tanpa nomor HP (`-` seperti Kasir biasa). Ditolak bila sudah ada 5 bill terbuka di toko itu (`bill_penuh`). Hitungan dan pembuatan dilakukan di bawah kunci per toko supaya dua kasir tidak bisa sama-sama melewati batas.

**Menambah barang.** Barang dan jumlah dihargai di server dengan aturan yang sama dengan Kasir (harga hari ini, grosir, satuan, timbang, tembakau boleh karena tatap muka). **Harga dibekukan saat barang ditambahkan.** Stok keluar saat itu juga, dengan HPP saat itu, di transaksi database yang sama dengan penambahan item. Stok kurang → ditolak seperti Kasir biasa (`stok_kurang`). Barang yang sama ditambahkan lagi menjadi baris baru (setiap penambahan punya harga dan HPP-nya sendiri).

**Mengurangi / membatalkan satu baris.** Kasir bisa membatalkan satu baris bill selama bill masih terbuka. Stok kembali dengan nilai biaya saat keluar (mutasi `penyesuaian`, seperti pembatalan Kasir), baris ditandai dibatalkan dan total berkurang. Tidak ada ubah jumlah di tempat: batalkan baris lalu tambah lagi.

**Membayar.** Memakai aturan penjualan Kasir yang sama: `tunai`, `qris_di_lapak`, atau `bon` (izin `bon.kelola` dan fitur paket bon seperti sekarang; batas bon pelanggan dicek). Dalam satu transaksi: pembayaran + catatan kas (atau piutang bon), status menjadi `selesai`, `completedAt` diisi. Stok tidak diambil lagi (sudah keluar saat ditambahkan). Idempoten: membayar dua kali dengan kunci yang sama mengembalikan hasil pertama. Bill kosong (semua baris dibatalkan) tidak bisa dibayar, hanya ditutup.

**Membatalkan seluruh bill.** Semua baris dikembalikan ke stok, status `dibatalkan`, alasan wajib, tercatat di audit (`kasir.bill_dibatalkan`). Karena belum ada uang yang bergerak, kasir boleh membatalkan bill terbuka; setelah dibayar, pembatalan memakai void Kasir yang sudah ada (pemilik, 24 jam).

**Bill yang terlupa.** Tidak dibatalkan otomatis (pembatalan diam-diam mengubah stok). Daftar bill menampilkan lama terbuka, dan bill terbuka dari hari sebelumnya diberi tanda. *Keputusan saya, boleh diubah.*

**Daftar.** Layar Kasir punya daftar bill terbuka (nama, jumlah barang, total sementara, lama terbuka, maksimal 5) dan tombol bill baru. Memilih bill membuka isinya dengan tombol tambah barang, bayar, dan batalkan.

## Bill yang melewati tengah malam (keputusan saya, boleh diubah)

Penjualan Kasir sekarang dihitung dari waktu pesanan dibuat (`createdAt`): daftar riwayat per hari, dan batas 24 jam pembatalan. Untuk bill itu salah, karena uang baru masuk saat dibayar. Aturannya:
- Bill yang sudah dibayar masuk riwayat Kasir dan total harian pada hari **dibayar** (`completedAt`, di zona waktu toko), sama dengan tanggal catatan kasnya.
- Batas 24 jam pembatalan (void) dihitung dari **waktu dibayar**, bukan waktu bill dibuka.
- Bill yang masih terbuka tampil di daftar bill terbuka saja, tidak di riwayat dan tidak di total harian.
- Nomor pesanan Kasir (`#nomor`) tetap dari saat bill dibuka.

## Kunci idempotensi

Membuka bill dan membayar bill adalah dua permintaan terpisah dan masing-masing wajib idempoten (kunci permintaan dari klien, seperti penjualan Kasir sekarang), supaya sinyal lemah atau ketukan ganda tidak membuat bill kembar atau pembayaran ganda. Menambah barang memakai kunci per penambahan, supaya ketukan ganda tidak menambah baris dua kali. Kunci membuka bill dan kunci membayar disimpan di tempat berbeda; pembangun menentukan penyimpanannya.

## Izin dan audit

- Buka, tambah, batalkan baris, bayar, batalkan bill: izin `kasir.transaksi` (sama dengan Kasir).
- Bayar dengan bon: izin dan fitur paket bon seperti sekarang.
- Audit: pembatalan seluruh bill, dan percobaan yang ditolak. Penambahan barang biasa tidak diaudit (sama dengan penjualan Kasir biasa).

## Data

- Nilai enum baru `bill_terbuka` di `status_pesanan` (migrasi, perubahan skema, butuh persetujuan PO sebelum dijalankan). `ALTER TYPE ... ADD VALUE` tidak boleh dipakai di transaksi migrasi yang sama.
- Kolom `item_pesanan` perlu penanda baris dibatalkan: dipakai kolom status item yang sudah ada bila cukup (`tersedia` vs yang lain), kalau tidak ditambah satu nilai. *Diserahkan ke pembangun.*
- `takeFromStock` sekarang mengambil stok semua item `tersedia` sebuah pesanan; indeks unik `mutasi_sekali_per_item` menolak pengambilan ganda. Untuk bill harus hanya mengambil item yang belum punya mutasi `keluar`.
- Tabel `pesanan` sudah punya RLS; tidak ada tabel baru, jadi tidak ada kebijakan RLS baru, tetapi tes isolasi antar toko untuk perilaku baru tetap wajib.

## Titik yang tersentuh

- Status pesanan: `packages/shared/src/order-status.ts`, enum di `schema.ts`, ringkasan per status di `api.ts` (`byStatus`), daftar status di dasbor dan papan pesanan.
- Semua tempat yang menyaring pesanan Kasir atau "belum selesai" harus memperlakukan `bill_terbuka` dengan benar: laporan kas dan untung rugi hanya menghitung yang `selesai`; riwayat Kasir dan total harian tidak boleh memasukkan bill terbuka sebagai penjualan; hitungan batas transaksi bulanan paket Pemula (satu bill = satu transaksi, aturan sama dengan Kasir biasa); hitungan pesanan terbuka per nomor dan per toko tidak boleh menyertakan bill.
- API baru di `apps/api/src/routes/pos-sales.ts` (atau berkas baru `pos-bills.ts`): buka bill, daftar bill terbuka, tambah barang, batalkan baris, bayar, batalkan bill. Kontrak OpenAPI satu PR.
- Web: `apps/web/src/components/merchant/pos/` (daftar bill, isi bill, bayar). Teks Bahasa Indonesia "Anda", tombol ≥ 48px, nyaman di 360px.

## Risiko

- Status baru di enum adalah perubahan yang menyebar: setiap tempat yang mengira status pesanan sudah terdaftar lengkap bisa salah menghitung bill. Tes harus mencakup laporan kas, untung rugi, riwayat Kasir, dasbor, dan kuota.
- Stok tertahan oleh bill yang terlupa; dikurangi dengan batas 5 bill dan tanda bill lama, bukan dihilangkan.
- Dua kasir di perangkat berbeda mengubah bill yang sama: setiap perubahan mengunci baris pesanan, dan penambahan barang memakai kunci stok berurutan seperti Kasir.

## Diserahkan ke pembangun

Bentuk persis rute dan nama field, cara menandai baris yang dibatalkan, pembagian berkas di web, dan teks pesan galat.
