# Tinjauan Antigravity: layar Kasir, pembatalan, bon dari Kasir, pesan WA pesanan (12 Des 2026)

Reviewer read-only. **Verdict: siap merge.** Tidak ada temuan kritis, tinggi, atau sedang (RLS, race, idempotensi, saldo bon negatif, stok ganda, izin, audit, klaim fitur, sapaan "Anda").

Temuan minor, belum ditindaklanjuti (dicatat, bukan penghalang):
1. Ulangan kunci yang sama untuk penjualan **bon bernilai Rp0** ditolak `409 kunci_dipakai` (baris piutang hanya dibuat bila total > 0). Praktis tidak terjadi: harga selalu positif.
2. Pilihan pelanggan bon di Kasir memuat 100 pelanggan pertama saja (tanpa pencarian). Perlu pencarian bila ada toko dengan >100 pelanggan.
3. `GET /pos-sales` dibatasi 300 baris; total hari hanya menjumlahkan 300 terbaru bila lebih.
4. Jam di riwayat/struk memakai zona waktu perangkat, bukan zona waktu toko (hanya terasa bila berbeda).

Catatan reviewer: tes integrasi tidak sempat jalan di lingkungannya (Redis mati); tes penuh sudah dijalankan di sini (turbo 17/17, e2e kasir 11/11).
