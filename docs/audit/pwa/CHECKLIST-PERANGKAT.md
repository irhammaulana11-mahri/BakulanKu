# Daftar cek PWA di HP Android (W-19, W-11a; A-20 sampai A-22)

Diisi oleh PO atau penguji di HP nyata, dengan Chrome. Simpan tangkapan layar dan catatan di folder ini
(`docs/audit/pwa/<tanggal>-<merek-hp>/`). Tidak ada data pribadi nyata di tangkapan layar (nomor HP, nama pelanggan).

BakulanKu butuh internet. Uji ini **tidak** menguji transaksi offline, karena fitur itu belum ada dan tidak boleh diklaim.

## 0. Perangkat

| Isi | Catatan |
|---|---|
| Merek, tipe, RAM (2 GB / 3 GB / lebih) | |
| Versi Android, versi Chrome | |
| Jaringan yang dipakai (Wi-Fi, 4G, 3G) | |
| Alamat yang diuji (staging) | |
| Commit yang diuji | |

## 1. Pemasangan (A-20)

| # | Langkah | Yang diharapkan | Hasil | Catatan |
|---|---|---|---|---|
| 1.1 | Buka alamat di Chrome, tunggu 30 detik | Chrome menawarkan "Pasang aplikasi" (menu ⋮ atau spanduk) | | |
| 1.2 | Pasang | Ikon BakulanKu muncul di layar utama, nama "BakulanKu" | | |
| 1.3 | Lihat ikon | Logo terlihat utuh di bentuk bulat atau squircle (tidak terpotong, tidak ada sudut kosong) | | |
| 1.4 | Dialog pasang | Tangkapan layar HP dan layar lebar tampil, teks Indonesia | | |
| 1.5 | Tekan lama ikon | Pintasan **Pesanan**, **Kasir**, **Kas** tampil dan terbuka ke halaman yang benar | | |
| 1.6 | Buka dari ikon | Layar penuh tanpa bilah alamat, warna bilah status terakota | | |

## 2. Kinerja di HP murah (A-20)

Ulangi tiap ukuran 3 kali dan catat angka tengahnya.

| # | Langkah | Angka | Batas wajar |
|---|---|---|---|
| 2.1 | Cold start (tutup dari daftar aplikasi, buka dari ikon) sampai halaman masuk/beranda terlihat | ... detik | <= 4 detik di Wi-Fi |
| 2.2 | Cold start di 4G lemah | ... detik | <= 8 detik |
| 2.3 | Memori Chrome/aplikasi setelah 5 menit (Pengelola tugas Chrome, atau `adb shell dumpsys meminfo`) | ... MB | tidak ada penutupan paksa |
| 2.4 | Gulir daftar pesanan dan katalog | lancar / tersendat | tanpa tersendat panjang |

## 3. Tanpa sinyal dan pemulihan (A-21, W-11a)

| # | Langkah | Yang diharapkan | Hasil |
|---|---|---|---|
| 3.1 | Buka aplikasi, nyalakan mode pesawat, muat ulang halaman | Halaman **"Tidak ada sinyal"** tampil, tertata (bukan putih polos) | |
| 3.2 | Dalam keadaan itu, coba kirim pesanan atau ubah status | Tidak bisa; tidak ada klaim "tersimpan untuk nanti" | |
| 3.3 | Matikan mode pesawat, muat ulang | Aplikasi normal lagi, tanpa perlu keluar dan masuk | |
| 3.4 | Sinyal putus di tengah halaman | Spanduk "tidak ada sinyal" muncul, hilang sendiri saat sinyal kembali | |
| 3.5 | Perbarui halaman dengan tarik ke bawah | Memuat ulang tanpa merusak tampilan | |

## 4. Alur utama dan paket (A-22)

Uji dengan satu akun per paket: **Pemula**, **Pedagang**, **Juragan**.

| # | Langkah | Pemula | Pedagang | Juragan |
|---|---|---|---|---|
| 4.1 | Masuk dengan OTP WhatsApp | | | |
| 4.2 | Papan pesanan terbuka, tombol terjangkau (>= 48 px) | | | |
| 4.3 | Pembeli memesan lewat link toko, pedagang menerima dan konfirmasi harga | | | |
| 4.4 | Menu mengikuti paket: fitur di luar paket tersembunyi, dan API menolak bila dipaksa | | | |
| 4.5 | Kas dan laporan sesuai paket | | | |
| 4.6 | Tombol kembali Android bergerak masuk akal, tidak keluar dari aplikasi di tengah alur | | | |

## 5. Sesi dan keamanan

| # | Langkah | Yang diharapkan | Hasil |
|---|---|---|---|
| 5.1 | Pemilik: diamkan 30 menit | diminta masuk lagi | |
| 5.2 | Karyawan/kasir: diamkan 15 menit | diminta masuk lagi | |
| 5.3 | Aksi sensitif (ubah rekening, batalkan transaksi) | minta autentikasi ulang | |
| 5.4 | Tutup aplikasi, buka lagi sebelum batas | tetap masuk | |

## 6. Klaim jujur

- [ ] Tidak ada teks yang menyebut transaksi offline, QRIS otomatis, atau fitur "Dalam Pengembangan" sebagai aktif.
- [ ] Semua teks Indonesia, memakai "Anda".

## Kesimpulan

| Lulus / Perlu perbaikan | Temuan yang harus dibereskan sebelum A-30 |
|---|---|
| | |
