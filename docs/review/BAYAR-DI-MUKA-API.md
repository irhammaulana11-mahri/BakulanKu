# Review Antigravity — bayar di muka dengan bukti (API)

Verdict awal: **perlu perbaikan**. Semua temuan sudah diperbaiki di branch `feature/order-payment-proof`.

| # | Temuan | Perbaikan |
|---|---|---|
| 1 (sedang) | Membatalkan pesanan yang sudah dibayar di muka tidak membalik buku kas | Pembatalan oleh pemilik menulis entri pembalik `kas` (`koreksi`, keluar) dalam transaksi yang sama, tercatat di audit; selain pemilik ditolak. Tes: `order-payments.test.ts` |
| 2 (sedang) | Unggah bukti berlomba dengan "Pembayaran masuk": 500 atau bukti yatim | Kunci advisory per pesanan dipakai unggah dan keputusan; pelanggaran RLS 42501 dipetakan ke 409 `tidak_menunggu_bayar`. Tes balapan ditambahkan |
| 3 (rendah) | Batas 10 berkas rentan unggahan paralel | Selesai oleh kunci yang sama (#2) |

Aspek lain (RLS, idempotensi accept, validasi berkas dan header, kebocoran data, aturan CLAUDE.md) dinyatakan sudah memenuhi.

## Review kedua (Antigravity, setelah perbaikan; layar dan klaim ikut ditinjau)

Verdict: perlu perbaikan. Perbaikan dari review pertama terverifikasi (kas pembalik, kunci advisory, 42501 jadi 409, tidak ada kas ganda).

| # | Temuan | Status |
|---|---|---|
| 1 | Keranjang masih menulis "Bayar saat ambil" walau bayar di muka dipilih; pesan sukses salah | Diperbaiki (`cart-sheet.tsx`) |
| 2 | Pesanan `menunggu_bayar` yang tak pernah dibayar menahan stok tanpa batas | Diperbaiki di PR keamanan pesanan: kedaluwarsa 24 jam oleh worker (migrasi 0034) |
| 3 | Batal pesanan terbayar bentrok bila kas sudah dikoreksi manual (500) | Diperbaiki + tes |
| 4 | Instruksi selalu menyebut QRIS dan rekening walau toko hanya punya salah satu | Diperbaiki (`prepay-panel.tsx`) |
| 5 | Bantuan dan syarat masih bilang Kasir belum ada; privasi belum menyebut bukti bayar | Diperbaiki |
