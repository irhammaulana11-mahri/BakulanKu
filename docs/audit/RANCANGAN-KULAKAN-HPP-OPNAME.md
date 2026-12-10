# Rancangan skema: kulakan, HPP, stok opname (fitur 4)

Disusun 10 Des 2026. **Menunggu persetujuan PO sebelum migrasi ditulis** (aturan: perubahan skema DB).
Ini dasar laporan untung rugi yang jujur (fitur 2b) dan peringatan stok menipis.

## Yang sudah ada (tidak diubah)

- `produk_stok(stok, nilai_stok)`: saldo dalam satuan dasar dan nilai modalnya, digerakkan trigger dari `stok_mutasi`.
- `stok_mutasi` (append-only): `jumlah` dan `nilai` bertanda; `jenis` masuk / keluar / rusak / penyesuaian; kolom `opname_id` **sudah ada tapi belum menunjuk tabel apa pun**.
- **HPP rata-rata tertimbang sudah terjadi di basis data**: nilai keluar = jumlah × (nilai_stok ÷ stok) saat penjualan, disimpan di `item_pesanan_modal.hpp` (aturan 13). Yang kurang: cara memasukkan stok **dengan harga beli**.
- `POST /stock-adjustments`: barang masuk, rusak, hitung ulang **satu produk** (diaudit). Barang masuk di sini belum membawa harga beli, jadi nilai stok masuk dari jalur ini tidak mencerminkan modal.
- Pengeluaran kategori `kulakan` dan buku kas: sekarang dicatat terpisah dari stok, dengan tangan.

## Yang diusulkan (4 tabel, semua `toko_id` + RLS + FK gabungan `(id, toko_id)` + tes isolasi)

| Tabel | Isi | Catatan |
|---|---|---|
| `pemasok` | nama, no WA (opsional), catatan, aktif | Boleh dikosongkan di kulakan (beli di pasar tanpa nama). Nomor HP pemasok = data pribadi: tidak masuk log, tidak dikirim ke pihak ketiga. |
| `kulakan` | pemasok (opsional), tanggal, total, cara bayar, `pengeluaran_id`, dicatat_oleh, `idempotency_key`, dibatalkan_pada/oleh | Satu dokumen belanja. Total = jumlah baris, dihitung server. |
| `item_kulakan` | `kulakan_id`, produk, jumlah (satuan dasar), `harga_beli_total` (BIGINT rupiah), satuan yang dipakai saat input | Disimpan bersama `mutasi_id` ke `stok_mutasi`. Harga beli per satuan dasar dihitung dari total, bukan diketik, supaya tidak ada pecahan rupiah. |
| `stok_opname` | tanggal, status (berjalan / selesai), dicatat_oleh, catatan; baris hitung per produk (`jumlah_tercatat`, `jumlah_hitung`, selisih) | Menjadi tujuan `stok_mutasi.opname_id`. Selesai = semua selisih dicatat sebagai mutasi `penyesuaian` dalam **satu transaksi**. |

Satu transaksi basis data per kulakan (aturan 12): baris `kulakan` + `item_kulakan` + `stok_mutasi` masuk (dengan nilai = harga beli) + `pengeluaran` kategori `kulakan` + baris kas keluar. Pembatalan kulakan = mutasi pembalik + pengeluaran dibatalkan lewat jalur yang ada (koreksi kas tetap transaksi pembalik, hanya pemilik, diaudit).

## Rumus HPP (permintaan persetujuan)

Rata-rata tertimbang **bergerak** (moving average), sudah dipakai trigger stok: setelah barang masuk,
`hpp_per_satuan_dasar = nilai_stok ÷ stok`. Penjualan memakai nilai itu saat transaksi dan menyimpannya di `item_pesanan_modal`.
Pembulatan: nilai keluar dibulatkan ke rupiah terdekat per baris; selisih pembulatan tetap di `nilai_stok` (tidak hilang).
Stok nol atau negatif: HPP barang itu `NULL` ("belum diketahui"), **tidak dikarang**; laporan untung rugi menandai barisnya, tidak menebak.

## Izin dan paket

- Fitur `purchasing` (Pedagang ke atas), `stock_opname` (Pedagang ke atas), `low_stock_alert` sudah ada di `canUse`; Pemula tetap hanya catatan stok dasar.
- Izin baru: `kulakan.catat` (pemilik; karyawan bila diberi, ikut daftar izin yang bisa diberikan atau tidak: **keputusan PO**). Stok opname memakai `stok.opname` yang sudah ada (sensitif, pemilik, kode WA segar, diaudit).
- Pembatalan kulakan: pemilik saja, diaudit (aturan 4).

## Dampak ke yang lain

- Laporan untung rugi (2b): penjualan − HPP dari `item_pesanan_modal` − pengeluaran selain kulakan. Kulakan **bukan** pengeluaran laporan untung rugi (itu pembelian persediaan; masuk lewat HPP saat terjual), tapi tetap uang keluar di laporan kas. Perlu kalimat jelas di layar supaya pedagang tidak bingung.
- Ekspor Excel (3): tambah lembar untung rugi setelah 2b.
- Peringatan stok menipis: `produk_stok.stok_minimum` sudah ada; tinggal ringkasan di beranda dan pesan WA ke pemilik (antrean worker yang ada).
- Hapus "Kulakan dan harga pokok (HPP)" dan "Stok opname" dari Dalam Pengembangan hanya setelah API, UI, tes, dan review selesai.

## Yang perlu diputuskan PO

1. Setuju empat tabel di atas dan satu migrasi (nomor 0017)?
2. Rumus: rata-rata bergerak seperti sekarang; barang tanpa stok = HPP "belum diketahui". Setuju?
3. Apakah karyawan boleh mencatat kulakan (izin `kulakan.catat` ikut daftar yang bisa diberikan)? Usulan: ya, boleh diberikan, tidak termasuk membatalkan.
4. Kulakan boleh tanpa pemasok dan tanpa nomor HP pemasok? Usulan: ya.
5. Apakah barang masuk lewat `POST /stock-adjustments` (tanpa harga) tetap ada? Usulan: tetap, nilainya diisi harga rata-rata saat ini supaya HPP tidak bergeser, dan diberi tanda "tanpa harga beli".

## Urutan kerja setelah disetujui

1. Migrasi 0017 + tes isolasi (RLS) dan tes trigger.
2. Kontrak OpenAPI (pemasok, kulakan, opname).
3. API kulakan + pembatalan, API opname, tes aturan bisnis.
4. Layar web (Kulakan, Opname, stok menipis).
5. Laporan untung rugi (2b), lembar Excel, keluar dari Dalam Pengembangan.
