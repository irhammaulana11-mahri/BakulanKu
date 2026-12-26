# Documentation Status

## Konflik atau keterlambatan

1. `docs/handoff.md:1060-1061` menyatakan rencana sesi-per-perangkat belum mengubah kode dan migrasi 0070 masih menunggu persetujuan. Pernyataan itu konsisten dengan source checkout ini: `packages/db/src/schema.ts` masih hanya memuat sesi kebijakan lama, tidak ada kolom perangkat, dan journal berakhir pada `0070_umkm_laundry`. Jadi fitur sesi-per-perangkat tidak boleh dianggap selesai dari histori commit di branch lain.
2. `docs/handoff.md:1064-1068` menyatakan fitur laundry, migrasi 0070, OpenAPI, dan tes integrasi selesai. Source dan journal mendukung klaim skema/API tersebut, tetapi full `pnpm check` pada lingkungan audit ini gagal karena pembatasan sandbox pada listener localhost; klaim “semua gerbang lulus” tidak dapat diperluas dari bukti itu.
3. Dokumen desain laundry menyebut `pickupAt` dihitung saat pembuatan atau konfirmasi bila belum diisi eksplisit. Kode tidak menyimpan penanda manual vs otomatis, sehingga implementasi saat ini tidak dapat menerapkan aturan tersebut secara konsisten setelah substitusi/item bill berubah. Ini menjadi DA-BE-002.

## Status produk dan gerbang

- Halaman koordinator sudah tidak muncul pada route build, sementara `koordinator` tetap perlu dicadangkan sesuai instruksi aktif.
- Klaim transaksi offline tidak boleh ditambahkan; route `/offline` bukan bukti transaksi offline.
- W-02 memiliki hasil staging historis 15 Desember, tetapi itu bukan bukti deployment untuk HEAD `4894af3`. W-03/pentest independen tetap belum terbukti.
