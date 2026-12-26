# Database Findings

Tidak ada temuan delta database baru yang cukup kuat untuk dinaikkan terpisah dari temuan lama pada migrasi 0062–0070.

Pemeriksaan statis menemukan migrasi 0067 (shift kasir), 0068 (transfer stok), 0069 (penghapusan koordinator), dan 0070 (laundry) tercantum berurutan pada journal. Migrasi 0070 menambahkan enum `jasa_laundry`, `produk.estimasi_jam`, `pesanan.jumlah_potong`, constraint rentang, serta grant kolom yang relevan. Fitur transfer memakai FK gabungan produk+toko dan fungsi `SECURITY DEFINER` dengan `search_path` eksplisit.

Temuan lama DB-01 (`webhook_event` tanpa hardening aktif), DB-02 (RLS belum `FORCE`), dan DB-03 (inventaris indeks FK) tetap berstatus pada [PREVIOUS-FINDINGS-REGISTER.md](./PREVIOUS-FINDINGS-REGISTER.md). Tidak ada migrasi atau database yang dijalankan selama audit ini.

Catatan lintas lapisan: DA-BE-002 adalah masalah konsistensi data turunan `pickupAt` pada API, bukan bukti constraint database yang hilang.
