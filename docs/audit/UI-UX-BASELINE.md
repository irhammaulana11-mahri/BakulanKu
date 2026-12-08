# Audit UI/UX baseline (UIR-00)

Tanggal: 8 Desember 2026 · Read-only · Build produksi `286bf46`, API/DB/worker asli (tumpukan e2e-full), data uji buatan.

## 1. Metode dan cakupan

- 53 layar × 5 viewport (360×800, 390×844, 768×1024, 1024×768, 1365×900) = 265 screenshot PNG penuh halaman, nama berkas `<layar>-<viewport>-before.png`.
- **Lokasi arsip (di luar Git, keputusan PO 8 Des 2026):** `/home/irham-maulana/BakulanKu-archive/audit-ui-UIR-00-20261208.tar.gz` (19.331.945 byte, 265 PNG). SHA-256: `2c9f4a3a4e7e35445b2505cb606289b062fa5f7c3745d880fd6dffab2f5a4e25` (berkas `.sha256` di folder yang sama). Terverifikasi 8 Des 2026: checksum cocok, arsip diekstrak, 265 berkas identik byte demi byte dengan aslinya. Ekstrak: `tar -xzf audit-ui-UIR-00-20261208.tar.gz`. Salin arsip ke penyimpanan kedua (disarankan; hanya satu salinan di mesin ini).
- Metrik tiap screenshot di `docs/audit/ui/UIR-00/metrics.json` (satu-satunya berkas yang tinggal di Git): overflow horizontal, elemen interaktif < 48 px (tautan inline dikecualikan), axe WCAG 2.2 AA (hanya 360px), console, jaringan.
- Alur yang dijalani: halaman publik, daftar (kosong, OTP, menunggu), admin (TOTP, antrean, detail, setujui, pengaturan), pedagang (kosong, isi barang, harga, papan pesanan, konfirmasi harga, siap, kode ambil salah/benar, kas, catat pengeluaran), pembeli (toko, keranjang, data pemesan, status baru → selesai, beranda/pesanan/bon/akun), offline.
- Skrip capture ada di luar repo (scratchpad); tidak ada file kode, konfigurasi, atau tes yang diubah.
- **Tidak dicakup:** perangkat Android nyata, keyboard layar/bottom sheet di perangkat, jaringan lambat, layar yang belum ada (lihat BL-03), state error 500 dari API, `/koordinator` dengan peran koordinator (halaman placeholder), pembatalan pesanan, koreksi kas. Tidak semua screenshot saya lihat satu per satu; yang saya tinjau visual: landing, papan pesanan, konfirmasi harga, toko publik, kas, beranda pembeli, 404 (360px), papan pesanan dan admin (1365px).

## 2. Hasil otomatis (semua 265 pengukuran)

| Pemeriksaan | Hasil |
|---|---|
| Overflow horizontal | **0** pelanggaran di semua viewport |
| Target sentuh < 48 px | **0** (selain tautan inline) |
| axe wcag2a/2aa/21/22aa @360 | **0** pelanggaran di 53 layar |
| Console | hanya: SW diblokir Playwright (diharapkan), 404 toko tidak ada, 401 `/me` tanpa sesi |
| Jaringan gagal | 404 katalog slug tak dikenal, 401 `/me`, 404 kode ambil salah (disengaja), `ERR_ABORTED` saat navigasi cepat |

Keterbatasan: axe tidak menilai kontras pada state sementara (hover, fokus, toast); target sentuh diukur dari kotak elemen, bukan area klik efektif.

## 3. Perbandingan dengan mockup

Mockup (`claude.ai/artifact/A9yUiQYumQDiMNMZZxuxGL`) **dapat diakses** (kanvas Design, 26 artboard dalam 5 halaman: landing, pembeli 6, pedagang 13, admin 5, koordinator 1). Salinan lokal disimpan di scratchpad; tidak ada perubahan pada artifact.

| Area mockup | Kondisi aktual |
|---|---|
| Landing (1440 px) | Ada, tapi tata letak satu kolom ala HP di semua lebar (lihat UX-01) |
| Pembeli: toko, keranjang, status | Ada dan berfungsi |
| Pembeli: beranda, bon, akun | Halaman kosong ("sedang disiapkan") |
| Pedagang: pesanan, konfirmasi, harga, kas | Ada dan berfungsi |
| Pedagang: kasir, bon, laporan, karyawan, langganan | Tidak ada / placeholder |
| Pedagang: daftar, onboarding, lainnya, pengaturan | Ada (daftar, mulai, lainnya; pengaturan toko lewat T14) |
| Admin: verifikasi | Ada, tetapi bukan tata letak sidebar+tabel mockup |
| Admin: dashboard, toko & pasar, paket & tagihan, audit log, template WA | Tidak ada |
| Koordinator | Placeholder |

## 4. Temuan

### UX-01 · P1 · Layar lebar hanya kolom sempit di tengah
- **Layar:** semua rute pedagang/admin/pembeli pada 768, 1024, 1365 (mis. `pedagang-papan-pesanan-1365-before.png`, `admin-antrean-1365-before.png`).
- **Bukti:** isi dibatasi ±416 px dan diletakkan di tengah; sisa layar kosong. Admin tidak memakai sidebar, tabel, atau kartu ringkasan seperti mockup (1280 px).
- **Dampak:** admin/koordinator bekerja di laptop; verifikasi dan audit log akan sulit dipakai. Pedagang di tablet/kasir tidak memakai ruang layar.
- **Saran:** tata letak responsif per peran (sidebar + tabel untuk admin/koordinator, dua kolom untuk papan pesanan di ≥ 1024). **Ketergantungan:** UIR-01. **Selesai bila:** layar admin ≥ 1024 sesuai mockup, tanpa overflow, axe bersih.

### UX-02 · P1 · Halaman placeholder di navigasi
- **File:** `app/(pembeli)/{beranda,pesanan,bon,akun}/page.tsx`, `pedagang/kasir/page.tsx`, `koordinator/page.tsx`. Screenshot: `pembeli-beranda-360-before.png`.
- **Bukti:** judul + "Halaman ini sedang disiapkan." dan bottom nav tetap tampil.
- **Dampak:** pembeli yang masuk melihat 4 tab kosong; kesan produk belum jadi.
- **Saran:** sembunyikan tab yang belum ada, atau satu layar "Segera hadir" dengan jalan keluar (mis. "Lihat pesanan lewat link WhatsApp"). **Selesai bila:** tidak ada tab menuju halaman kosong tanpa penjelasan.

### UX-03 · P0 (untuk uji coba dengan pedagang nyata) · Klaim fitur yang belum ada
- **File:** `apps/web/src/content/plans.tsx` (kartu Harga di landing dan bantuan).
- **Bukti:** paket Pedagang menyebut "QRIS tercatat otomatis", "Laporan untung rugi", "Bon pelanggan dan pengingat", "Multi-satuan, harga grosir, kulakan, stok opname"; Juragan menyebut "Ekspor laporan ke Excel", "Lebih dari satu lapak". Tidak ada label "segera" atau "akan datang" pada butir fitur (satu-satunya kata "segera" di konten adalah "segera hubungi kami" di `terms.tsx`). QRIS, laporan, bon, kulakan, opname, ekspor belum ada di kode.
- **Dampak:** pedagang mendaftar karena fitur yang belum ada; risiko kepercayaan dan klaim menyesatkan. Handoff §6 sudah mengangkat pertanyaannya, belum diputuskan.
- **Saran:** tandai "Segera" per butir, atau hapus sampai tersedia. **Selesai bila:** setiap butir di kartu harga punya status benar.

### UX-04 · P1 · Tata letak desktop landing
- Landing 1440 px di mockup berbeda dengan implementasi (kolom HP). Lihat `landing-1365-before.png`. Digabung dengan UX-01 di UIR-02.

### UX-05 · P2 · State offline belum terbukti
- **Bukti:** `serviceWorkers: 'block'` di konfigurasi Playwright, jadi halaman `/offline` dan `public/sw.js` tidak bisa diuji; saat offline dan reload, browser menampilkan halaman dino bawaan (`pedagang-offline-reload-360-before.png`).
- **Saran:** uji SW di perangkat/Chrome nyata; tes e2e khusus SW. **Selesai bila:** reload offline menampilkan `/offline` buatan aplikasi dan banner koneksi jelas.

### UX-06 · P2 · Noise console untuk URL tak dikenal / tanpa sesi
- `/halaman-tidak-ada` diperlakukan sebagai slug toko → dua request API 404 + error console sebelum "Toko tidak ditemukan"; `/pedagang/pesanan` tanpa sesi memicu 401 `/me` di console. Fungsional benar; bersihkan agar console kosong untuk memudahkan QA.

### UX-07 · P2 · Hierarki dan kepadatan (penilaian visual)
- Papan pesanan dan konfirmasi harga: hierarki baik (total besar, aksi utama terakota, status berlabel). Kas: uang masuk/keluar jelas.
- Header pedagang: nama toko membungkus ("Lapak Uji / Sri") di 360px dan bersaing dengan tombol "Kode ambil".
- Admin: dua baris tombol filter 2×2 memakan layar kecil; belum ada pencarian/tabel.
- Landing: panjang 4.547 px di 360px, formulir pendaftaran paling bawah; tombol "Daftar Gratis" di atas. Belum ada gambar produk/tangkapan layar atau bukti sosial. Ini penilaian, bukan pelanggaran aturan.

### UX-08 · P2 · Loading/empty/error state belum teraudit menyeluruh
- Hanya state yang muncul di alur uji yang terlihat. Skeleton, error 5xx, dan retry per layar belum dipicu. Rekomendasi: tambahkan skenario API-tiruan (e2e `mock-api.ts` sudah ada) di UIR-06.

### UX-09 · P2 · Token warna
- Tidak ada hex di komponen (grep bersih di luar `globals.css`). Mockup memakai `#6B5843` untuk teks sekunder, token proyek `#5A4632`; putuskan satu.

## 5. Urutan saran perbaikan (masuk ke WORK-BREAKDOWN)

1. UX-03 (label klaim) → 2. UX-02 (placeholder) → 3. UX-01/UX-04 (layar lebar admin dulu) → 4. UX-05, UX-08 → 5. UX-06, UX-07, UX-09.
