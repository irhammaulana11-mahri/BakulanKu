# Hasil gerbang lokal

- Commit: `abeba56a4afae5075660c0a6ff29c195cc4a3256`
- Cabang: `integrasi/18des`
- Waktu: 2026-12-17T22:26:51Z
- Node: v22.22.3, pnpm: 12.28.0
- Mode: penuh

| Langkah | Hasil |
|---|---|
| pnpm-check | lulus |
| pnpm-audit | lulus |
| e2e-360px | lulus |
| e2e-penuh | lulus |


Catatan: dijalankan dengan kunci peta uji (`NEXT_PUBLIC_MAPTILER_KEY=kunci-uji-lokal`) dan PostgreSQL lokal dinyalakan dengan `max_locks_per_transaction=256` (tidak ada berkas yang diubah). Dua putaran sebelumnya pada commit ini gagal di `pnpm-check` karena galat 53200 (kehabisan slot kunci, batas bawaan 64); e2e lulus pada ketiganya.
