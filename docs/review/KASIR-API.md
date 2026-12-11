# Review API Kasir (12 Des 2026)

Reviewer: Antigravity (`agy`, read-only), `feature/pos-sales`. Putusan: siap merge, tanpa temuan wajib.

| Saran | Tindakan |
|---|---|
| Kirim ulang dengan kunci sama tetapi cara bayar lain dibalas 200 | Dibandingkan juga; sekarang 409 `kunci_dipakai`. Tes ditambah. |
| Jumlah x isi satuan terlalu besar jadi 500 | Jadi 400 `jumlah_terlalu_besar`. |
| Harga grosir lama masih dipakai bila paket turun | Tidak diubah: sama dengan pesanan online. Dicatat untuk keputusan PO. |
| Tautan WA di detail pesanan web jadi `wa.me/` untuk penjualan kasir (`buyerPhone` = '-') | Untuk PR 2 (layar): sembunyikan tautan bila `source === 'kasir'`. |

Catatan reviewer: tes tidak dijalankan di sesinya (PostgreSQL lokal mati); tes dijalankan di sini: lulus.
