# BakulanKu — Rencana Audit dan Perbaikan UI/UX

Versi 1.0 · 8 Desember 2026

## 1. Tujuan

Meningkatkan kualitas tampilan dan pengalaman BakulanKu dari kondisi yang sekarang dianggap kurang memuaskan menjadi aplikasi yang modern, konsisten, ringan, mudah dipelajari, dan nyaman digunakan di web maupun Android.

Perbaikan tidak boleh hanya mengganti warna atau menambahkan efek visual. Prioritasnya adalah hierarki informasi, alur kerja, keterbacaan, kecepatan tindakan, konsistensi komponen, responsivitas, aksesibilitas, dan ketahanan saat jaringan lemah.

## 2. Referensi visual dan batasan akses

Mockup utama: <https://claude.ai/artifact/A9yUiQYumQDiMNMZZxuxGL>

PRD mendeskripsikan 26 layar yang mencakup landing page, pembeli, pedagang, admin platform, dan koordinator pasar. Mockup tersebut harus menjadi referensi visual utama, tetapi catatan CR-01 menyatakan mockup belum mencakup layar kelontong seperti multi-satuan, stok, pengganti barang, kulakan, dan stok opname.

Jika agent tidak dapat membuka Artifact:

1. Jangan mengarang atau mengasumsikan detail visual yang tidak terlihat.
2. Catat bahwa referensi tidak dapat diakses.
3. Minta product owner membagikan akses atau menyediakan export PNG/PDF/screenshot.
4. Sementara itu, gunakan PRD dan design token yang ada sebagai sumber tertulis, bukan mengklaim desain sudah identik dengan mockup.

## 3. Prinsip UI BakulanKu

1. **Pedagang sebagai pengguna utama operasional.** Tugas harian seperti menerima pesanan, mengubah harga, mengurangi stok, mencatat pengeluaran, dan menyelesaikan pembayaran harus bisa dilakukan dengan sedikit ketukan.
2. **Sederhana dan jelas.** Gunakan istilah sehari-hari: “Uang masuk”, “Uang keluar”, “Siap diambil”, “Catat pengeluaran”.
3. **Angka penting terlihat.** Total belanja, berat, harga, stok, dan sisa pembayaran diberi hierarki visual yang kuat.
4. **Sentuhan nyaman.** Target minimum area sentuh 48×48 px; jangan menempatkan aksi berbahaya berdekatan dengan aksi utama.
5. **Terbaca di lapak.** Kontras tinggi, teks cukup besar, dan status tidak dibedakan berdasarkan warna saja.
6. **Tahan jaringan buruk.** Tampilkan status memuat, offline, gagal sinkron, mencoba ulang, dan perubahan yang belum tersimpan secara jelas.
7. **Konsisten lintas kanal.** Pola warna, tipografi, status, ikon, form, dan istilah yang sama untuk Web dan Android; pola navigasi boleh menyesuaikan ukuran/perangkat.

## 4. Design system yang sudah ditentukan

Ikuti token di `CLAUDE.md` dan `apps/web/src/app/globals.css`. Jangan membuat palet baru atau menulis kode warna langsung di komponen.

| Token/elemen | Ketentuan saat ini |
|---|---|
| Aksen utama | Terakota `#B5562E` |
| Aksen gelap untuk teks | `#8F3F1E` |
| Teks utama | `#2B2118` |
| Teks sekunder | `#5A4632` |
| Latar | `#F6F1E7` |
| Permukaan | `#FBF8F2` / putih |
| Garis | `#E7DCC6` |
| Sukses/lunas | Hijau zaitun `#5C6B3A` |
| Font | Plus Jakarta Sans |
| Ikon | Lucide, konsisten dan tidak dekoratif berlebihan |

Perhatian kontras: `#B5562E` di atas krem tidak memenuhi 4,5:1 untuk teks normal. Untuk teks gunakan aksen gelap; terakota dapat menjadi latar tombol dengan teks putih sebagaimana aturan `CLAUDE.md`.

Agent frontend wajib melakukan inventarisasi token dan komponen yang sudah ada sebelum menambah design token atau membuat ulang komponen.

## 5. Ruang lingkup audit visual

Periksa paling sedikit:

### A. Landing page dan pendaftaran

- Header, hero, CTA daftar, manfaat utama, fitur, harga, FAQ, footer.
- Form pendaftaran dan OTP: validasi, langkah aktif, loading, error, sukses, dan tombol kembali.
- Pastikan klaim QRIS, bon, laporan, barcode, dan fitur lain sesuai status yang benar-benar tersedia; fitur yang belum ada harus diberi label rencana/akan datang.

### B. Pembeli

- Halaman toko publik dan pencarian/filter kategori.
- Kartu produk timbang, satuan, dan kemasan.
- Pemilihan satuan, jumlah, harga grosir, stok tersedia/habis.
- Keranjang, checkout, pilihan pembayaran, izin barang pengganti.
- Status pesanan, jawaban pengganti, riwayat, kode ambil.
- Beranda pembeli, bon, profil/akun dan notifikasi.

### C. Pedagang

- Papan pesanan dan status pesanan.
- Konfirmasi harga/berat dan tawaran barang pengganti.
- Produk, harga harian, kategori, satuan, stok, stok opname.
- Kas, buku kas, catat pengeluaran, koreksi dan pembatalan.
- Kasir, barcode, kulakan, pemasok, bon pelanggan, laporan.
- Pengaturan toko, jam buka, rekening, karyawan/izin, langganan.

### D. Admin dan koordinator

- Dashboard, verifikasi, daftar toko/pasar, paket/tagihan, audit log.
- Form pengaturan platform, akses support, dan bantuan.
- Dashboard koordinator dan laporan agregat tanpa data keuangan rinci toko.

## 6. Urutan pelaksanaan

**Jangan langsung melakukan redesign massal.** Jalankan urutan berikut:

| ID | Tahap | Keluaran | Status awal |
|---|---|---|---|
| UIR-00 | Audit baseline read-only | Screenshot semua halaman yang sudah ada, daftar masalah per layar, severity, ukuran layar, console/network issue | Menunggu audit |
| UIR-01 | Review design system | Peta token, komponen yang bisa dipakai ulang, komponen bermasalah, rekomendasi layout/navigation | Menunggu UIR-00 |
| UIR-02 | Landing page dan pendaftaran | UI refined + screenshot sebelum/sesudah + e2e daftar/OTP | Menunggu UIR-01 |
| UIR-03 | Buyer storefront dan checkout | UI refined + alur keranjang/checkout/status + e2e | Menunggu UIR-01 |
| UIR-04 | Merchant daily operations | Pesanan, produk/stok, kas; optimasi aksi harian + e2e | Menunggu UIR-01 |
| UIR-05 | Admin dan koordinator | Dashboard, tabel, filter, detail, empty/error state | Menunggu UIR-01 |
| UIR-06 | Polishing lintas kanal | responsive, accessibility, loading/offline/error states, regression check | Menunggu UIR-02–05 |
| UIR-07 | Evaluasi perangkat Android | Uji di perangkat/emulator Android murah dan hasil temuan | Menunggu keputusan Android |

Masing-masing UIR harus dipecah lagi menjadi PR kecil. Hindari satu PR yang mengubah semua halaman.

## 7. Viewport dan pengujian

Uji minimum:

| Kategori | Viewport/alat |
|---|---|
| Android kecil | 360×800 |
| Android umum | 390×844 |
| Tablet portrait | 768×1024 |
| Laptop kecil | 1024×768 |
| Desktop | 1365×900 atau ukuran desktop yang setara |
| Perangkat nyata | Minimal satu Android kelas rendah (target PRD RAM 2–3 GB) setelah tersedia |

Untuk setiap layar kritis, simpan screenshot dengan pola:

`<task-id>/<screen>-<viewport>-before.png`  
`<task-id>/<screen>-<viewport>-after.png`

Keputusan PO (8 Des 2026): screenshot **tidak** di-commit ke Git; lampirkan pada PR (atau arsip di luar repo dengan checksum). Hanya laporan dan `metrics.json` yang masuk repo.

Agent QA harus memeriksa:

- tidak ada horizontal overflow;
- tidak ada elemen tertutup bottom navigation, keyboard, atau bottom sheet;
- tombol utama dan target sentuh sekurangnya 48×48 px;
- kontras teks memenuhi WCAG 2.2 AA sejauh berlaku;
- fokus keyboard terlihat dan urutan tab masuk akal;
- label form dan pesan error jelas;
- empty, loading/skeleton, error, offline, retry, dan success state tersedia;
- tidak ada console error atau request gagal yang tidak ditangani;
- semua alur inti dapat diselesaikan dengan sentuhan, bukan hanya tampak bagus pada screenshot.

Gunakan Playwright dan axe-core yang sudah tercatat di repo. Jangan menghapus tes lama hanya untuk membuat redesign lulus.

## 8. Acceptance criteria UI

Satu task UI baru dapat diajukan merge jika:

- cocok dengan PRD dan mockup yang dapat diakses, atau setiap penyimpangan dijelaskan;
- tidak mengubah business rules atau mengirim harga/stok sensitif dari klien sebagai sumber kebenaran;
- lulus lint, typecheck, test, build, serta e2e yang relevan;
- screenshot before/after disertakan;
- diuji setidaknya di 360px dan desktop;
- tidak ada temuan accessibility atau visual blocker yang belum dijelaskan;
- bahasa UI konsisten dan mudah dipahami pedagang/pembeli;
- tidak ada API/DB change tersembunyi di dalam PR frontend.

Product owner tetap menjadi pihak yang menerima hasil visual akhir.

## 9. Prioritas desain yang perlu diuji ke pengguna

Minta 3–5 pedagang dan beberapa pembeli mencoba prototipe/alur utama. Ukur apakah mereka dapat:

1. Menambahkan barang timbang, satuan, dan kemasan tanpa bingung.
2. Mengubah harga harian dan stok dengan cepat.
3. Menerima pesanan dan menyelesaikan konfirmasi/pengganti.
4. Mencatat pengeluaran dan membaca uang masuk/keluar.
5. Mengetahui pesanan mana yang belum dibayar dan siap diambil.

Jangan menganggap hasil desain bagus hanya karena terlihat modern; validasi harus menggunakan tugas nyata.
