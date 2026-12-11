# Lembar uji HP Android nyata (A-20, A-21, A-22)

Diisi saat uji. Tanggal: ____  Penguji: ____  Cabang/commit: `git rev-parse --short HEAD` = ____

## 0. Data HP (isi dulu)

| Isian | Nilai |
|---|---|
| Merek dan tipe | |
| Versi Android | |
| RAM total (`adb shell grep MemTotal /proc/meminfo`) | |
| Versi Chrome | |
| Mode hemat daya/data aktif? | |

Bila `adb devices` menulis **unauthorized**: nyalakan Opsi pengembang → Debugging USB,
lalu ketuk "Izinkan" pada dialog di layar HP. Cek ulang dengan `adb devices` (harus tertulis `device`).

## 1. Persiapan di laptop

```bash
scripts/dev-postgres.sh start && redis-server --daemonize yes   # port dibaca dari .env
pnpm db:migrate && pnpm db:seed
pnpm build
(cd apps/api && node --env-file=../../.env dist/server.js &)      # api :4000
(cd apps/worker && node --env-file=../../.env dist/main.js &)     # worker (OTP ke .outbox/wa.log)
(pnpm --filter @bakulanku/web start &)                            # web :3000
adb reverse tcp:3000 tcp:3000     # HP membuka http://localhost:3000 (dianggap aman, jadi PWA bisa dipasang)
```

**Jangan** memakai `pnpm --filter @bakulanku/api start` atau `@bakulanku/worker start`: skrip itu tidak membaca `.env`, jadi
API dan worker langsung mati dengan galat konfigurasi (`TOTP_ENCRYPTION_KEY` dan lainnya "undefined"). Jalankan dengan
`node --env-file=../../.env` dari folder `apps/api` dan `apps/worker`, dan berkasnya `dist/server.js` dan `dist/main.js`.
Redis harus sudah hidup (`redis-cli ping` → `PONG`). Periksa: `ss -ltn | grep -E ':3000|:4000'` harus menunjukkan keduanya.

Web meneruskan API dari sisi server, jadi hanya port 3000 yang perlu diteruskan. OTP login tidak dikirim lewat WhatsApp
saat pengembangan: lihat kodenya di `.outbox/wa.log` (`tail -f .outbox/wa.log`).
Akun contoh: pemilik `080000000002` (toko `sayur-bu-siti`).

Data uji A-22 (satu toko, ganti paketnya; ulangi per paket, lalu muat ulang halaman):

```bash
# pemula: tanpa masa uji coba
psql "$DATABASE_MIGRATION_URL" -c "update langganan set paket='pemula', uji_coba_sampai=null, periode_berakhir=null"
# pedagang / juragan
psql "$DATABASE_MIGRATION_URL" -c "update langganan set paket='pedagang', uji_coba_sampai=null"
psql "$DATABASE_MIGRATION_URL" -c "update langganan set paket='juragan', uji_coba_sampai=null"
```

Kosongkan hasil lalu isi: **Lulus / Gagal / Tidak diuji**, dan nama berkas bukti (tangkapan layar di folder ini).

## 2. A-20 Instal, cold start, RAM, jaringan lemah

| No | Langkah | Yang diharapkan | Hasil | Catatan/bukti |
|---|---|---|---|---|
| 2.1 | Buka `http://localhost:3000` di Chrome | Landing tampil tanpa gulir samping | | |
| 2.2 | Menu Chrome → Instal aplikasi | Dialog rapi: nama BakulanKu, ikon, tangkapan layar | | |
| 2.3 | Pasang, lihat ikon di layar utama | Ikon terpotong rapi (maskable), tanpa tepi putih | | |
| 2.4 | Buka dari ikon | Layar penuh, tanpa bilah alamat | | |
| 2.5 | Tekan lama ikon | Pintasan Pesanan, Kasir, Kas muncul (1.5 yang sebelumnya belum teruji) | | |
| 2.6 | Cold start: matikan aplikasi dari daftar terbaru, lalu `adb shell am start -W -n com.android.chrome/com.google.android.apps.chrome.Main -d http://localhost:3000` (atau ketuk ikon) | Catat `TotalTime`: ___ ms. Anggaran: terasa < 3 detik | | |
| 2.7 | RAM saat dipakai: `adb shell dumpsys meminfo com.android.chrome \| grep -E "TOTAL PSS\|TOTAL:"` setelah membuka 3 halaman | Catat PSS: ___ MB. Tanpa aplikasi mati sendiri | | |
| 2.8 | Jaringan lemah: di `chrome://inspect` (dari laptop) pilih HP lalu DevTools → Network → Slow 4G / Fast 3G; muat landing dan masuk | Halaman tetap terbaca, ada keadaan memuat, tombol tidak ganda terkirim | | |
| 2.9 | Masuk sebagai pemilik (OTP dari `.outbox/wa.log`) | Berhasil; sesi bertahan setelah aplikasi ditutup dan dibuka | | |
| 2.10 | Alur pembeli di 360px: buka `/sayur-bu-siti`, tambah barang, pesan | Selesai; tombol ≥ 48px; keyboard tidak menutup tombol kirim | | |
| 2.11 | Papan pesanan pedagang: ubah status satu pesanan | Berhasil; tombol mudah ditekan satu jari | | |
| 2.12 | Tombol Kembali Android dan tarik-untuk-muat-ulang | Kembali ke layar sebelumnya, bukan keluar; tarik tidak merusak formulir | | |

## 3. A-21 `/offline` dan pemulihan koneksi

| No | Langkah | Yang diharapkan | Hasil | Catatan/bukti |
|---|---|---|---|---|
| 3.1 | Buka aplikasi, lalu mode pesawat, muat ulang | Halaman `/offline` tampil, bahasa Indonesia sehari-hari | | |
| 3.2 | Baca teksnya | **Tidak** ada klaim transaksi/pesanan bisa dibuat offline (aturan 16) | | |
| 3.3 | Dalam keadaan offline, coba simpan pesanan atau ubah status | Ditolak dengan pesan jelas, tidak ada antrean diam-diam | | |
| 3.4 | Matikan mode pesawat | Aplikasi pulih sendiri atau lewat satu ketukan, tanpa pesan lama menempel | | |
| 3.5 | Sinyal putus-nyambung di tengah pesanan (mode pesawat 3 detik) | Tidak ada pesanan ganda; data tidak hilang | | |
| 3.6 | Banner koneksi | Muncul saat putus, hilang saat pulih | | |

## 4. A-22 Tiga sudut paket (menu dan batas sesuai `canUse()`)

Sumber kebenaran: `packages/shared/src/plans.ts`. Isi Ya/Tidak yang **terlihat** di HP; kolom API cukup bila
sengaja dicoba (rujuk `docs/api.md`): UI hanya menyembunyikan, API yang menegakkan.

| Fitur / batas | Pemula | Pedagang | Juragan | Terlihat di HP: P / Pd / J | API menolak bila tak boleh |
|---|---|---|---|---|---|
| Pesanan online, konfirmasi harga, kas, bayar saat ambil, Kasir | Ya | Ya | Ya | | |
| Katalog induk dan stok dasar | Ya | Ya | Ya | | |
| QRIS milik pedagang | Tidak | Ya | Ya | | |
| Bon pelanggan | Tidak | Ya | Ya | | |
| Laporan untung rugi | Tidak | Ya | Ya | | |
| Multi-satuan, harga grosir, kulakan/HPP, peringatan stok, stok opname | Tidak | Ya | Ya | | |
| Karyawan | 0 | 1 | 5 | | |
| Ekspor Excel | Tidak | Tidak | Ya | | |
| Lapak | 1 | 1 | 3 | | |
| Dukungan prioritas | Tidak | Tidak | Ya | | |
| Pesanan online per bulan | 100 | tanpa batas | tanpa batas | | |
| Produk aktif | 100 | tanpa batas | tanpa batas | | |

Pemeriksaan tambahan:

| No | Langkah | Yang diharapkan | Hasil |
|---|---|---|---|
| 4.1 | Fitur yang tidak ada di paket: lihat tampilannya | Disembunyikan atau tertutup dengan petunjuk naik paket; bukan error mentah | |
| 4.2 | Pemula: tambah produk ke-101 (atau cek pesan batasnya) | Ditolak dengan pesan jelas; produk lama tetap | |
| 4.3 | Turun paket dari Juragan ke Pemula | Data tetap ada, hanya tidak bisa menambah; tidak ada yang terhapus | |
| 4.4 | Rokok/produk tembakau | Tidak tampil di katalog publik dan pesanan online (aturan 15) | |
| 4.5 | "Dalam Pengembangan" | Hanya fitur yang memang belum jadi, tanpa tanggal rilis (aturan 16) | |
| 4.6 | Koordinator pasar | Tidak melihat data keuangan toko (aturan 3) | |

## 5. Ringkasan

| Bagian | Lulus | Gagal | Tidak diuji |
|---|---|---|---|
| A-20 | | | |
| A-21 | | | |
| A-22 | | | |

Temuan (satu baris tiap temuan, dengan nomor langkah dan tingkat: kritis/tinggi/sedang/rendah):

1.

Kesimpulan: ____ . Setelah A-20 sampai A-22 hijau, A-36 (uji APK di beberapa HP) boleh dimulai.

## 6. Bersih-bersih

```bash
adb reverse --remove-all
kill <PID web> <PID api>      # ambil dari: ss -ltnp | grep -E ':3000|:4000'
redis-cli shutdown nosave; scripts/dev-postgres.sh stop
```
