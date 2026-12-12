# Review Antigravity — bayar di muka dengan bukti (API)

Verdict awal: **perlu perbaikan**. Semua temuan sudah diperbaiki di branch `feature/order-payment-proof`.

| # | Temuan | Perbaikan |
|---|---|---|
| 1 (sedang) | Membatalkan pesanan yang sudah dibayar di muka tidak membalik buku kas | Pembatalan oleh pemilik menulis entri pembalik `kas` (`koreksi`, keluar) dalam transaksi yang sama, tercatat di audit; selain pemilik ditolak. Tes: `order-payments.test.ts` |
| 2 (sedang) | Unggah bukti berlomba dengan "Pembayaran masuk": 500 atau bukti yatim | Kunci advisory per pesanan dipakai unggah dan keputusan; pelanggaran RLS 42501 dipetakan ke 409 `tidak_menunggu_bayar`. Tes balapan ditambahkan |
| 3 (rendah) | Batas 10 berkas rentan unggahan paralel | Selesai oleh kunci yang sama (#2) |

Aspek lain (RLS, idempotensi accept, validasi berkas dan header, kebocoran data, aturan CLAUDE.md) dinyatakan sudah memenuhi.
