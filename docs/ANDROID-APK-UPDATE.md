# Prosedur pembaruan APK BakulanKu (A-37)

Berlaku untuk APK TWA di `tools/twa/` (paket `dev.zuhd.bakulanku`). Rencana induk: `docs/ANDROID-APK-PLAN.md`.

## Prinsip

APK hanya membuka PWA di `https://bakulanku.bolinggo.org`. Isi aplikasi dimuat langsung dari web, jadi **hampir semua
perubahan tidak butuh APK baru**: deploy web saja, pengguna langsung melihatnya.

## Kapan APK baru tidak perlu

- Perubahan halaman, teks, alur, fitur, atau perbaikan bug di web.
- Perubahan API atau database.
- Perubahan ikon atau warna yang dibaca dari `manifest.webmanifest` (Chrome memperbarui sendiri, tetapi ikon di
  layar utama HP bisa tertunda).

## Kapan APK baru perlu

- Nama tampil, ikon peluncur, warna tema atau splash di `twa-manifest.json` berubah.
- Pintasan (shortcuts) berubah.
- Versi minimum Android (`minSdkVersion`) atau versi Bubblewrap/browser helper perlu dinaikkan.
- Domain berubah. **Tidak boleh** setelah rilis: domain tertanam di paket dan `assetlinks.json`.

## Langkah membuat APK baru

1. Buat branch `chore/twa-<alasan>`. Ubah `tools/twa/twa-manifest.json`.
2. Naikkan `appVersion` (bilangan bulat dalam tanda kutip, harus lebih besar dari rilis sebelumnya) dan `appVersionName`.
3. Siapkan keystore **yang sama** (disimpan PO di luar repo). Kunci berbeda berarti Android menolak pembaruan:
   pengguna harus mencopot dan memasang ulang, dan datanya di perangkat hilang.
4. Bangun di `tools/twa` sesuai `tools/twa/README.md`. Kata sandi keystore diketik di terminal, tidak masuk berkas,
   log, atau tiket.
5. Periksa sidik jari: `keytool -list -v -keystore <path> -alias bakulanku | grep "SHA256:"` harus sama dengan yang
   ada di `/.well-known/assetlinks.json`. Bila beda, `assetlinks.json` tidak ikut berubah dan layar akan memunculkan
   bilah alamat.
6. Unggah APK ke lokasi unduhan (A-34), lalu perbarui nomor versi dan sidik jari SHA-256 di halaman `/aplikasi`.
7. Uji di satu HP nyata: pasang di atas versi lama (bukan hapus dulu), buka, pastikan layar penuh tanpa bilah
   alamat dan sesi login tetap sesuai kebijakan (aturan 17).
8. Catat di `docs/handoff.md`: versi, tanggal, alasan, dan hasil uji.

## Yang tidak boleh

- Memasukkan keystore, kata sandi, atau APK besar ke git.
- Mengganti ID paket (itu aplikasi lain).
- Mengklaim pembaruan otomatis dari toko aplikasi: APK diunduh dari web, jadi pengguna memasang versi baru sendiri.
  Halaman `/aplikasi` harus menyebut versi terbaru supaya pengguna bisa membandingkan.
- Mengklaim transaksi offline (aturan 16).

## Yang masih menunggu

Domain (A-30), keystore (A-33), `assetlinks.json` (A-31), hosting APK (A-34), uji HP nyata (A-36).
