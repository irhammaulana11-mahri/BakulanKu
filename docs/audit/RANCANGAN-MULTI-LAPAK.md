# Rancangan skema: lebih dari satu lapak (fitur 6)

Disusun 10 Des 2026. **Menunggu persetujuan PO sebelum migrasi ditulis** (aturan: perubahan skema DB dan kode yang menyentuh paket/langganan).
Keputusan produk yang sudah disetujui PO (10 Des 2026): paket dipegang per pemilik (satu langganan Juragan mencakup sampai 3 lapak, belum ada harga per lapak), karyawan hanya di satu lapak, laporan per lapak dulu (tampilan gabungan menyusul).

## Yang sudah ada

- Semua data bisnis sudah per `toko_id` dengan RLS (produk, pesanan, kas, stok, kulakan, bon, karyawan). **Satu lapak = satu `toko`.** Jadi lapak kedua dan ketiga cukup berupa `toko` lain; tidak ada tabel bisnis yang perlu diubah.
- `anggota_toko` sudah banyak-ke-banyak (satu pengguna bisa jadi anggota beberapa toko) dan `/me` sudah mengembalikan semua toko. Layar pedagang memakai toko pertama (`pickMerchantStore`).
- Paket ada di `langganan` (satu baris per toko), dibaca di `guard.ts` (`loadStoreAccess`), `/me`, layar admin, dan tagihan. `canUse('multi_stall', …)` sudah ada (Juragan).
- Rekening bank, sesi WA toko, jam buka, pasar, dan tautan publik (`slug`) sudah per toko.

## Usulan: lapak tambahan menunjuk ke lapak utama

Tidak ada pemindahan langganan ke tabel akun baru (itu mengubah tagihan, admin, dan guard sekaligus). Cukup satu kolom penunjuk:

| Perubahan | Rincian |
|---|---|
| `toko.induk_id` (uuid, boleh kosong) | Kosong = lapak utama (semua toko yang ada sekarang). Terisi = lapak tambahan milik lapak utama itu. FK ke `toko(id)`, `CHECK (induk_id <> id)`. |
| Trigger `toko_induk_sah` | Induk harus lapak utama (induknya sendiri kosong, jadi hanya satu tingkat), lapak utama tidak boleh dijadikan anak bila sudah punya anak, dan induk tidak bisa diganti sesudah dibuat. Maksimal **2 lapak tambahan** per lapak utama (jadi 3 lapak). Diuji dengan pembuatan serentak (kunci pada baris induk). |
| Fungsi `paket_toko(toko_id)` | `SECURITY DEFINER`, hanya mengembalikan paket, akhir uji coba, dan akhir periode dari baris `langganan` milik `coalesce(induk_id, id)`. Dipakai `guard.ts` dan `/me` supaya karyawan lapak tambahan (yang tidak punya keanggotaan di lapak utama dan karena itu tidak boleh membaca `langganan`-nya lewat RLS) tetap mendapat paket yang benar. Tidak membuka baris `langganan` itu sendiri. |
| Indeks unik parsial `anggota_karyawan_satu` | `anggota_toko(user_id) WHERE peran = 'karyawan'`: satu akun karyawan hanya di satu lapak. Migrasi gagal dengan jelas bila data lama melanggar (belum ada data pilot). |
| `langganan` lapak tambahan | Tidak dibuat/diabaikan. Tagihan, perpanjangan, dan layar langganan hanya di lapak utama; di lapak tambahan API menjawab `langganan_di_lapak_utama`. |

Tidak berubah: RLS tabel bisnis (pemilik punya keanggotaan `pemilik` di tiap lapaknya, jadi kebijakan yang ada sudah cukup), hak `bakulanku_app`, tabel append-only, `RESERVED_SLUGS` (tidak ada path tingkat atas baru).

## Aturan

- **Membuat lapak tambahan**: hanya pemilik lapak utama, paket Juragan yang aktif (`canUse('multi_stall')`), belum 3 lapak. Satu transaksi: baris `toko` (`induk_id`), keanggotaan `pemilik` untuk pembuatnya, `audit_log`. Aksi sensitif (kunci izin baru `lapak.kelola`, hanya pemilik, wajib autentikasi ulang, penolakan juga dicatat).
- Lapak tambahan mulai kosong (produk, kategori, stok sendiri). Salin katalog dari lapak lain adalah pekerjaan terpisah, bukan bagian ini.
- Pemilik yang sama memegang semua lapak; tiap lapak punya karyawan sendiri. Karyawan tidak bisa pindah lapak (hapus lalu undang lagi).
- Laporan, kas, stok, bon: tetap per lapak (tidak ada perubahan). Layar pedagang mendapat pemilih lapak (pilihan diingat di perangkat; hanya kemudahan, bukan hak akses).
- Turun paket / langganan habis: lapak utama kembali ke aturan paketnya. **Lapak tambahan menjadi "tidur"**: tidak menerima pesanan online baru dan tidak bisa dicatat baru, tetapi semua data tetap bisa dilihat dan diekspor; langsung hidup lagi bila Juragan aktif kembali. Tidak ada yang dihapus. (Keputusan 3 di bawah.)
- Admin: daftar toko menampilkan lapak tambahan di bawah lapak utamanya; paket yang tampil adalah milik lapak utama. Ubah paket hanya di lapak utama.
- Batas paket di `packages/shared`: `limitsFor(plan).stalls` (1, 1, 3); satu-satunya sumber untuk API dan UI.

## Urutan kerja setelah persetujuan

1. Migrasi + skema Drizzle + tes basis data (trigger, batas 3 lapak, serentak, fungsi paket, indeks karyawan). 2. Kontrak OpenAPI (buat/daftar lapak, `/me` membawa `parentStoreId` dan `stallLimit`). 3. API + tes (guard memakai `paket_toko`, pembuatan lapak, status tidur, admin). 4. Web: pemilih lapak, layar Tambah lapak, pesan lapak tidur. 5. Cabut "Lebih dari satu lapak" dari Dalam Pengembangan bila selesai dan direview.

## Keputusan yang saya butuhkan dari PO

1. **Pendekatan penunjuk `induk_id`** (rekomendasi) atau tabel akun pemilik baru (lebih bersih tapi menyentuh tagihan, admin, dan guard sekaligus; kira-kira dua kali lipat pekerjaan dan risikonya).
2. **Batas 3 lapak per langganan Juragan** (1 utama + 2 tambahan). Setuju?
3. **Lapak tambahan saat paket turun**: "tidur" (hanya lihat dan ekspor, rekomendasi) atau tetap jalan sampai akhir periode lalu tidur.
4. **Karyawan hanya di satu lapak** lewat indeks basis data (rekomendasi), bukan hanya aturan API.
5. Pembuatan lapak baru termasuk aksi sensitif (butuh autentikasi ulang dan dicatat di audit): setuju?
