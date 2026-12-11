# Hasil uji HP nyata (A-20, A-21, A-22), 11 Des 2026

Dijalankan otomatis lewat `adb` (ketuk, geser, tangkapan layar) dan Playwright yang tersambung ke Chrome di HP lewat DevTools.
Lembar kosong: `LEMBAR-UJI.md`. Bukti: tangkapan layar di folder ini.

| Isian | Nilai |
|---|---|
| HP | Samsung SM-A256E, Android 16 |
| RAM | 7,5 GB (jauh di atas sasaran 2 sampai 3 GB: angka RAM dan kecepatan terlalu optimistis untuk HP murah) |
| Chrome | 158.0.8127.107 |
| Cara akses | `http://localhost:3000` lewat `adb reverse` (USB), build produksi `main` di `c744c94` dan sesudahnya |
| Pemasangan | WebAPK sungguhan (`org.chromium.webapk...`); tidak seperti emulator, pintasan terdaftar |

## A-20 Instal, cold start, RAM, jaringan lemah

| No | Hasil | Bukti / angka |
|---|---|---|
| 2.1 Landing | Lulus | Tanpa gulir samping, lebar 384 px (`2.1-landing.png`) |
| 2.2 Dialog instal | Lulus | Nama, ikon, deskripsi, dan tangkapan layar tampil; pilihan "Instal" dan "Buat pintasan" (`2.2-*.png`) |
| 2.3 Ikon di layar utama | **Tidak diuji** | Layar utama HP memuat data pribadi, jadi tidak difoto. Ikon perlu dilihat langsung oleh penguji |
| 2.4 Layar penuh | Lulus | Tanpa bilah alamat; bilah status dan navigasi berwarna terakota (`2.4-layar-penuh.png`) |
| 2.5 Pintasan | Sebagian | Android mencatat tiga pintasan untuk WebAPK; tampilan tekan-lama dan labelnya belum dilihat |
| 2.6 Cold start | Lulus | Peluncuran cangkang 208, 216, 216 ms. Halaman: lihat 2.8 |
| 2.7 RAM | Lulus | Chrome PSS 214 MB setelah beberapa halaman; RAM bebas 4,4 GB dari 7,5 GB. Tidak mewakili HP 2 sampai 3 GB |
| 2.8 Jaringan lemah | Lulus | Tanpa service worker, cache bersih: tanpa throttle FCP/LCP 452 ms; Slow 4G 860 ms; Fast 3G **1664 ms** (anggaran 2500 ms). Muat penuh 4,2 detik di Fast 3G, 507 KB |
| 2.9 Login dan sesi | Lulus | OTP dari `.outbox/wa.log`; keyboard angka muncul, tombol Masuk tetap terlihat. Sesi bertahan setelah aplikasi dimatikan (`/pedagang` langsung membuka papan pesanan) |
| 2.10 Alur pembeli | **Tidak diuji** | |
| 2.11 Ubah status pesanan | Lulus | "Terima": Baru 3 menjadi 2, Disiapkan 0 menjadi 1; tombol setinggi sekitar 135 px (`2.11-setelah-terima.png`) |
| 2.12 Kembali dan tarik-muat-ulang | Lulus | Kembali ke daftar tanpa keluar aplikasi; tarik ke bawah memuat ulang halaman |

Catatan angka 2.8: dengan service worker aktif, halaman pertama tampil dalam 344 ms walau jaringan dilambatkan, karena disajikan dari cache.
Angka di tabel diukur dengan service worker dilewati supaya mewakili pengunjung baru.

## A-21 `/offline` dan pemulihan

Putus koneksi dengan memutus terowongan `adb reverse` (HP benar-benar tidak bisa menjangkau server).

| No | Hasil | Bukti |
|---|---|---|
| 3.1 Halaman offline | Lulus | "Tidak ada sinyal. Halaman ini butuh internet. Periksa sinyal Anda, lalu buka lagi." (`3.1-offline.png`) |
| 3.2 Tanpa klaim offline | Lulus | Teks menyebut butuh internet |
| 3.3 Aksi saat offline | Lulus | "Mulai siapkan" gagal dengan pesan "Tidak ada sinyal. Periksa internet Anda, lalu coba lagi."; status tidak berubah, tidak ada antrean (`3.3-aksi-offline.png`) |
| 3.4 Pemulihan | Lulus dengan catatan | Tidak pulih sendiri dalam 6 detik; tarik ke bawah memulihkan papan pesanan (`3.4-*.png`) |
| 3.5 Putus-nyambung di tengah pesanan | **Tidak diuji** | |
| 3.6 Banner koneksi | **Tidak diuji** | |

## A-22 Paket (toko `sayur-bu-siti`, paket diganti lewat SQL; dikembalikan ke Pedagang)

| Pemeriksaan | Pemula | Pedagang | Juragan |
|---|---|---|---|
| Bon pelanggan | Ditutup: "Fitur ini ada di paket Pedagang. Naikkan paket di menu Lainnya." | Terbuka | Terbuka |
| Kulakan | Ditutup (pesan sama) | Terbuka | Terbuka |
| Stok opname | Ditutup (pesan sama) | Terbuka (minta konfirmasi ulang) | Terbuka (minta konfirmasi ulang) |
| Batas produk | "9 dari 100 barang aktif" tampil | Tanpa batas | Tanpa batas |
| Ekspor Excel di Laporan | Ditutup, ada petunjuk paket | Ditutup, petunjuk ke Juragan | Terbuka |
| Kasir | "Kasir belum tersedia" di semua paket (sesuai status Dalam Pengembangan) | sama | sama |

Belum diuji pada putaran ini: batas karyawan, QRIS, laporan untung rugi, multi-lapak, produk ke-101, turun paket, rokok (aturan 15), koordinator (aturan 3), dan penegakan di API (UI hanya menyembunyikan).

## Temuan

| No | Tingkat | Temuan |
|---|---|---|
| 1 | Rendah | `start_url` `/`: membuka aplikasi terpasang menampilkan landing dengan tombol "Masuk" walau pedagang sudah login. Satu ketukan ekstra. Pertimbangkan arahkan pengguna yang sudah login ke `/pedagang` (bukan mengubah `start_url`, supaya identitas aplikasi tetap) |
| 2 | Rendah | **Diperbaiki** (`fix/offline-retry-link`): halaman `/offline` kini punya tautan "Coba lagi" (HTML biasa, tanpa JS karena hanya HTML dan CSS yang disimpan offline). Sebelumnya tidak ada tombol dan tidak pulih sendiri saat sinyal kembali |
| 3 | Info | Menu Lainnya menampilkan Bon, Kulakan, dan Stok opname juga untuk Pemula; halamannya menjelaskan paketnya, jadi tidak error |
| 4 | Info | HP uji berRAM 7,5 GB. Uji di HP 2 sampai 3 GB (sasaran A-20) tetap terbuka |

## Kesimpulan

A-21 hijau pada yang diuji. A-20 hijau pada yang diuji kecuali ikon di layar utama (2.3), pintasan tekan-lama (2.5), dan alur pembeli (2.10).
A-22 sebagian (gerbang UI sesuai `canUse()`; penegakan API dan batas lain belum). A-36 belum boleh dimulai sampai sisa itu selesai dan satu HP 2 sampai 3 GB dicoba.
