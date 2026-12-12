# Rencana: pesanan fiktif, pesanan tambahan, dan cari pesanan

Permintaan PO (12 Des 2026): jaga toko dari pesanan fiktif; pembeli yang lupa nomor pesanan dan ingin menambah barang. PO menyetujui rencana dan pelaksanaannya; **migrasi di database dev, push, dan merge tetap menunggu permintaan PO**.

## Tahap

| PR | Isi | Skema | Catatan |
|---|---|---|---|
| 1 `feature/order-safety` | Konfirmasi nomor pembeli, kedaluwarsa otomatis, batas pesanan terbuka, blokir nomor, tanda "tidak diambil" | 0034 | Menutup temuan review: pesanan `menunggu_bayar` menahan stok tanpa batas |
| 2 `feature/order-add-on` | Pesanan tambahan terhubung ke pesanan awal | 0035 | Tiap pesanan tambahan punya kode ambil sendiri |
| 3 `feature/order-find` | "Cari pesanan saya" lewat kode ke WhatsApp | tanpa skema | Menyentuh OTP/login: **PR tersendiri + review keamanan** (aturan 17) |

## PR 1: aturan

- **Nomor dikonfirmasi** (`pesanan.nomor_dikonfirmasi_pada`). Terisi otomatis saat pesan dibuat bila nomor itu terpercaya: pernah menyelesaikan pesanan di toko yang sama, atau pembeli masuk dengan akun bernomor sama. Selain itu kosong: pembeli menekan "Ya, ini pesanan saya" di link WhatsApp. Selama kosong: pesanan tidak diterima otomatis, pedagang tidak bisa menerima atau mengonfirmasi harga (409 `nomor_belum_dikonfirmasi`), hanya bisa membatalkan. Pesanan lama dianggap sudah dikonfirmasi.
- **Kedaluwarsa otomatis** (worker, tiap 10 menit, fungsi database): pesanan `baru` yang nomornya belum dikonfirmasi lewat 60 menit, dan pesanan `menunggu_bayar` tanpa pembayaran dan tanpa bukti yang menunggu dicek lewat 24 jam, dibatalkan oleh `sistem`, pembeli dikabari WhatsApp.
- **Batas**: paling banyak 3 pesanan terbuka per nomor per toko (429 `terlalu_banyak_terbuka`).
- **Blokir nomor** per toko (izin `toko.pengaturan`, diaudit). Nomor diblokir ditolak dengan kalimat netral (403 `nomor_diblokir`).
- **Tidak diambil**: pedagang membatalkan pesanan dengan tanda "tidak diambil". Nomor dengan 2 pesanan tidak diambil dalam 90 hari di toko itu wajib bayar di muka (409 `wajib_bayar_di_muka`), bila toko bisa menerimanya.
- Riwayat per toko saja, tidak dibagi antar toko (UU PDP).

## PR 2: aturan

- `pesanan.induk_pesanan_id`. Pembeli yang memegang link pesanan awal menambah barang selama pesanan awal belum `siap_diambil`; tambahan menjadi pesanan baru (nomor dan toko sama, sudah dikonfirmasi bila induknya sudah). Maksimal 3 tambahan per pesanan; tambahan tidak dihitung dalam batas pesanan terbuka. Pedagang dan pembeli melihat tautan antar pesanan.

## PR 3: aturan

- Pembeli memasukkan nomor WhatsApp, menerima kode, lalu melihat pesanan yang masih berjalan dengan link masing-masing. Batas percobaan dan pesan yang sama untuk nomor tak dikenal.
