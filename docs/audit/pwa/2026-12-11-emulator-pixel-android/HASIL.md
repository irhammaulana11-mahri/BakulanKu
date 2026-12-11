# Uji PWA di emulator Android (11 Des 2026)

Penguji: agen (BK-ORCH), pada permintaan PO. **Ini bukan uji HP nyata**: dasar Fase 2 (A-20 sampai A-22) tetap menunggu perangkat fisik, terutama untuk angka kinerja HP murah.

## Lingkungan

| Isi | Nilai |
|---|---|
| Perangkat | AVD `Medium_Phone` (Android API 37 (image `android-37.0`), Google APIs + Play Store, x86_64, RAM 2 GB, 1080x2400) |
| Peramban | Chrome bawaan image |
| Alamat | `http://localhost:3000` lewat `adb reverse tcp:3000` dan `tcp:4000` (alamat `localhost` dianggap aman oleh Chrome, jadi PWA bisa dipasang tanpa HTTPS) |
| Build | produksi (`next build` lalu `next start`), commit `821f394` pada `main` |
| API | dev lokal `:4000`, basis data dev |

## Hasil per butir daftar cek (`../CHECKLIST-PERANGKAT.md`)

| # | Butir | Hasil | Bukti |
|---|---|---|---|
| 1.1 | Chrome menawarkan pemasangan | **Lulus** (muncul lewat menu "Add to Home screen", dialog pasang lengkap) | `2-dialog-pasang.png` |
| 1.2 | Ikon muncul di layar utama, nama "BakulanKu" | **Lulus** | `3-ikon-maskable.png` |
| 1.3 | Ikon utuh di bentuk bulat | **Lulus**: logo utuh, tanpa sudut kosong | `3-ikon-maskable.png` |
| 1.4 | Dialog pasang menampilkan tangkapan layar dan teks Indonesia | **Lulus**: nama, deskripsi, dan tangkapan layar HP dari manifest | `2-dialog-pasang.png` |
| 1.5 | Tekan lama ikon: Pesanan, Kasir, Kas | **Belum teruji** (lihat catatan 1) | |
| 1.6 | Dibuka dari ikon: layar penuh, bilah status terakota | **Lulus**: tanpa bilah alamat, bilah status terakota | `4-layar-penuh.png` |
| 3.1 | Tanpa sinyal: halaman "Tidak ada sinyal" tertata | **Lulus**: server dimatikan, aplikasi dibuka lagi dari ikon, halaman cadangan tampil dengan gaya | `5-tanpa-sinyal.png` |
| 3.3 | Sinyal kembali: aplikasi normal tanpa keluar-masuk | **Belum teruji** (emulator mati, lihat catatan 2) | |
| 2.x | Kinerja HP murah | **Tidak berlaku di emulator** | |
| 4.x, 5.x | Alur per paket, sesi | **Belum diuji** | |

## Catatan

1. **Shortcut (1.5).** Dari `localhost`, Chrome membuat pintasan biasa (lencana Chrome di ikon), bukan WebAPK. Shortcut manifest hanya muncul pada WebAPK atau pada APK TWA. Butir ini baru bisa diuji dengan staging HTTPS atau APK TWA (Fase 3).
2. **Emulator mati sendiri** setelah uji offline: memori swap mesin penuh (4061 dari 4095 MB). Pemulihan (3.3) belum dicoba ulang. Server web sempat dinyalakan lagi dan menjawab 200.
3. **Dialog "Translate page?"** pada tangkapan layar berasal dari Chrome emulator yang berbahasa Inggris, bukan dari aplikasi.
4. Layar masuk dan alur per paket perlu basis data berisi akun uji dan OTP. Itu bagian Fase 2 di HP nyata atau staging.

## Uji ulang (11 Des 2026, sesudah emulator dinyalakan kembali)

Lingkungan sama (AVD `Medium_Phone`, RAM 2 GB), build produksi `main` di `2d5eab2`, `adb reverse` port 3000 dan 4000. Kali ini swap mesin kosong dan emulator tidak mati.

| # | Butir | Hasil | Bukti |
|---|---|---|---|
| 1.1, 1.4 | Dialog pasang | **Lulus**: menu menawarkan "Install" lengkap dengan nama, deskripsi, tangkapan layar | `6-ulang-dialog-install.png` |
| 3.1 | Tanpa sinyal | **Lulus**: server web dimatikan, muat ulang menampilkan "Tidak ada sinyal" dengan gaya utuh | `7-ulang-tanpa-sinyal.png` |
| 3.3 | Sinyal kembali | **Lulus**: server dinyalakan lagi, muat ulang langsung memuat `/masuk` normal | `8-ulang-pulih.png` |
| 1.5 | Shortcut | **Masih belum teruji**: "Install" tetap menghasilkan pintasan Chrome, tanpa paket WebAPK (tidak ada paket `webapk` di `pm list packages`) | |

Catatan: 3.1 dan 3.3 diuji di tab Chrome, bukan di jendela PWA mandiri (butuh WebAPK). A-20 (kinerja HP murah) dan A-22 (alur per paket) tetap menunggu HP nyata atau staging.
