# Checklist deploy migrasi 0069, 0070, 0071, 0072

Disusun dari `main`; 0072 ditambahkan pada perbaikan DA-BE-002. Dasar awal: commit `7efd280`, `deploy/update.sh`, dan isi keempat berkas migrasi. Deploy dan penerapan migrasi di server **menunggu persetujuan PO**. Dokumen ini hanya daftar langkah, bukan bukti bahwa sesuatu sudah dijalankan.

## Yang dikerjakan keempat migrasi

| Migrasi | Isi | Risiko |
|---|---|---|
| `0069_hapus_koordinator_pasar` | Hapus kolom `pasar.koordinator_user_id`. Migrasi berhenti sendiri bila kolom itu masih terisi. | **Tidak bisa dibatalkan** selain lewat pemulihan cadangan. |
| `0070_sesi_perangkat` | Tambah `sesi.perangkat_hash`, `perangkat_label`, `dicabut_alasan`, 3 constraint, 1 indeks, dan `GRANT UPDATE (dicabut_alasan)`. | Rendah. Hanya menambah. |
| `0071_umkm_laundry` | Tambah nilai enum `jasa_laundry`, `produk.estimasi_jam`, `pesanan.jumlah_potong`, 3 constraint, dan 2 `GRANT UPDATE` kolom ke `bakulanku_app`. | Rendah. Hanya menambah. |
| `0072_waktu_ambil_otomatis` | Tambah `pesanan.waktu_ambil_otomatis boolean NOT NULL DEFAULT false`, 1 constraint (otomatis hanya bila `waktu_ambil` terisi), dan `GRANT UPDATE` kolomnya. Pesanan yang sudah ada dianggap diminta pembeli, jadi tidak ada waktu lama yang berubah. | Rendah. Hanya menambah. |

## A. Sebelum deploy

- [ ] Persetujuan PO untuk deploy dan untuk keempat migrasi.
- [ ] Pilih jam sepi. Layanan lama tetap jalan saat migrasi, dan peralihan ke rilis baru hanya beberapa detik.
- [ ] `/etc/bakulanku/app.env`: `WA_WAZAP_TOKEN` dan `WA_WAZAP_SESSION_ID` terisi (`update.sh` berhenti bila kosong).
- [ ] `ORDER_SECRET` terisi di `app.env`. Kode memakainya sebagai kunci hash perangkat (`deviceSecret: config.ORDER_SECRET`), dan di production API menolak jalan bila kuncinya tidak ada. Tidak ada variabel baru yang perlu ditambah.
- [ ] `NEXT_PUBLIC_MAPTILER_KEY` terisi. Nilainya dibakukan saat build; bila kosong, peta menampilkan "peta tidak tersedia".
- [ ] Ruang disk bebas cukup untuk satu rilis baru dan satu cadangan `sebelum_migrasi` (`check.sh` memperingatkan di 90%).
- [ ] Catat commit yang sedang berjalan: `git -C /var/www/bakulanku/src rev-parse --short HEAD`.
- [ ] Bila `deploy/restore-test.sh` belum pernah berhasil, jalankan dulu. Cadangan yang belum pernah dipulihkan belum bisa dipercaya.

## B. Pra-pemeriksaan data (hanya baca)

- [ ] `SELECT count(*) FROM pasar WHERE koordinator_user_id IS NOT NULL;` harus **0**. Bila tidak 0, **berhenti** dan lapor PO. Migrasi 0069 sendiri juga gagal dengan pesan yang sama.
- [ ] Catat jumlah baris `pasar`, `sesi`, `produk`, dan `pesanan` untuk dibandingkan sesudahnya.

## C. Eksekusi

```bash
sudo git -C /var/www/bakulanku/src pull --ff-only
sudo /var/www/bakulanku/src/deploy/update.sh
```

Urutan di dalam `update.sh`: build rilis baru di samping rilis lama, cadangan `sebelum_migrasi`, migrasi, ganti rilis, restart `api`, `web`, dan `worker`, `check.sh`, lalu rapikan cadangan lama. Bila build atau migrasi gagal, rilis lama tetap berjalan.

Catatan:

- Drizzle menjalankan semua migrasi tertunda dalam satu transaksi, dan 0071 memakai `ALTER TYPE ... ADD VALUE`. Itu aman karena 0071 tidak memakai nilai `jasa_laundry` di dalam migrasi yang sama, dan sudah berjalan benar di database lokal dan e2e penuh. Tetap pantau outputnya di server.
- Antara migrasi 0069 dan restart, rilis lama masih jalan padahal kolom `koordinator_user_id` sudah hilang. Query yang menyentuh tabel `pasar` bisa gagal beberapa detik. Dampaknya kecil karena kolom itu tidak pernah diisi, tetapi lakukan di jam sepi.

## D. Verifikasi sesudah deploy

- [ ] Output `update.sh` berakhir dengan `Rilis <hash> berjalan.`, hash `7efd280` atau lebih baru.
- [ ] `systemctl is-active bakulanku-api bakulanku-web bakulanku-worker` memberi `active` untuk ketiganya.
- [ ] `curl -fsS http://127.0.0.1:<API_PORT>/health/ready` berhasil.
- [ ] `SELECT count(*) FROM drizzle.__drizzle_migrations;` bertambah 4.
- [ ] Skema: `pasar.koordinator_user_id` tidak ada. `sesi.perangkat_hash`, `produk.estimasi_jam`, dan `pesanan.jumlah_potong` ada. Nilai enum `jasa_laundry` ada. `pesanan.waktu_ambil_otomatis` ada dan semua baris lama bernilai `false`.
- [ ] Jumlah baris sama dengan catatan di bagian B.
- [ ] `journalctl -u 'bakulanku-*' -n 50` tidak memuat error baru.
- [ ] Uji manual dengan akun pemilik:
  - Masuk dari perangkat yang sama berhasil.
  - Menu Profil menampilkan daftar perangkat.
  - Buat produk laundry dengan durasi, lalu penjualan Kasir dengan jumlah potong.
  - Cetak label keranjang dari pesanan itu.
  - Tambah layanan 72 jam ke bill terbuka berisi layanan 6 jam: estimasi selesai ikut berubah menjadi 72 jam.
- [ ] Uji WhatsApp: masuk dari perangkat baru memunculkan pemberitahuan ke pemilik. Belum pernah diuji dengan gateway asli; pakai nomor pilot.
- [ ] Uji sesi satu perangkat di tablet kasir (uji pilot).
- [ ] Sesi yang sudah ada tidak punya `perangkat_hash`. Itu normal dan terisi saat login berikutnya. Login pertama pemilik sesudah deploy tidak memicu pemberitahuan perangkat baru, karena pemberitahuan hanya muncul bila sebelumnya sudah ada sesi dengan hash perangkat.

## E. Bila ada masalah

- **Build atau migrasi gagal:** tidak ada yang berubah. Baca pesan error; jangan jalankan ulang berkali-kali.
- **Layanan tidak sehat sesudah ganti rilis:** tiga rilis terakhir disimpan, tetapi pemulihan skema tetap lewat cadangan karena 0069 menghapus kolom.
- **Pemulihan:** `sudo /var/www/bakulanku/src/deploy/restore.sh NAMA.dump` (cadangan `sebelum_migrasi` terbaru). Skrip meminta ketikan `pulihkan`, menghentikan API dan worker, menimpa database, dan mencadangkan kondisi sekarang lebih dulu. Data yang masuk sesudah cadangan hilang, jadi ini langkah terakhir dan keputusan PO.
- Kembali ke kode lama saja (tanpa pemulihan) **tidak aman**: kode lama tidak mengenal kolom yang sudah dihapus 0069, dan nilai enum yang ditambah 0071 tidak bisa dicabut.

## F. Setelah selesai

- [ ] Perbarui `docs/handoff.md` dan `docs/plan.md`: migrasi 0069 sampai 0072 sudah dijalankan di server, lengkap dengan tanggal dan hash rilis.
