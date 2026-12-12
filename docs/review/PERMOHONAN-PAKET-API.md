# Review: permohonan paket dengan bukti bayar (PR 1, skema dan API)

Reviewer: Antigravity (read-only, 12 Des 2026). Hasil awal: **perlu perbaikan**. Setelah perbaikan: gerbang lokal hijau.

| # | Tingkat | Temuan | Status |
|---|---|---|---|
| 1 | Sedang | `refuse` saat permohonan sudah diselesaikan pihak lain menjawab 404 dan audit salah | Diperbaiki: dibaca ulang, 409, audit dengan toko dan status terbaru |
| 2 | Sedang | `approve` bersamaan tidak mencatat audit penolakan | Diperbaiki |
| 3 | Sedang | Dua ajuan sekaligus menghasilkan 500 | Diperbaiki: `permohonan_terbuka` dipetakan ke 409 |
| 4 | Rendah | Policy `ubah_pemilik` dan constraint `permohonan_diperiksa` kurang ketat | Diperbaiki di migrasi 0032 (belum dijalankan di mana pun) |
| 5 | Rendah | Celah tes (konkurensi, lapak tambahan, WebP, header) | Ditambah 5 tes |

Catatan: Antigravity tidak dapat menjalankan tes (PostgreSQL/Redis tidak aktif di lingkungannya); semua tes dijalankan oleh implementer dan lulus.
