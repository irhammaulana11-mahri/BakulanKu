# Tes dan bukti

Direktori kerja `/media/data/PROJECT/BakulanKu`, commit `80ff96a`, 26 Desember 2026.

## Perintah yang dijalankan (semua hanya baca)

| Status | Perintah | Hasil |
|---|---|---|
| PASS | `cmp CLAUDE.md AGENTS.md` | Identik. |
| PASS | `git status`, `git log`, `git worktree list`, `git branch`, `git rev-parse origin/main HEAD` | Hanya `main`, HEAD sama dengan `origin/main`, tanpa worktree lain. |
| PASS | Baca `packages/db/migrations/0062` sampai `0071` dan `meta/_journal.json` | Journal berurutan idx 62 sampai 71; tabel baru memakai RLS aktif, policy, trigger append-only, dan grant kolom. |
| PASS | `grep` tes di `apps/api/test` | Ada tes untuk barang terlaris, shift, transfer stok, gaji, resep, sesi, perangkat, dan laundry. |
| PASS | `git grep koordinator` di kode non-SQL | Hanya `RESERVED_SLUGS` dan satu e2e yang memastikan halamannya tidak ada. |
| PASS | `git grep` klaim "offline" di `apps/web/src` | Tidak ada klaim transaksi offline. |
| PASS | `git grep` log yang memuat phone, otp, atau token di `apps/api/src` dan `apps/worker/src` | Tidak ada. |

## Gerbang lokal (tidak dijalankan ulang)

Dipakai catatan yang sudah ada: `docs/audit/ci/local-runs/a7d642973e67.md`, commit `a7d6429`: `pnpm-check`, `pnpm-audit`, `e2e-360px`, dan `e2e-penuh` semuanya lulus. `main` (`80ff96a`) hanya menambah berkas dokumentasi di atasnya. Catatan itu bukan hasil audit ini.

## Tidak dijalankan

| Status | Yang | Alasan |
|---|---|---|
| NOT RUN | Tes merah untuk DA-BE-001 dan DA-BE-002 | Audit ini read-only; tes ditulis saat perbaikan. Efek menggantung DA-BE-001 adalah hasil membaca kode dan perilaku Fastify. |
| NOT RUN | `scripts/check-local.sh` ulang, browser visual, screenshot | Tidak perlu untuk temuan di atas dan di luar batas read-only. |
| NOT RUN | Migrasi, seed, restore, backup, staging, pentest, uji Android | Dilarang oleh panduan, atau butuh server, perangkat, atau PO. |
| NOT RUN | Tinjauan menyeluruh fungsi SQL transfer stok, perhitungan gaji, dan handler resep | Hanya struktur, RLS, grant, dan izin rute yang dicek; isi logika tidak ditelusuri baris demi baris. |

## Batas

Pemeriksaan terarah, bukan menyeluruh. Tidak ada akses ke secret atau server produksi. Tidak ada source, skema, konfigurasi, dependency, branch, atau dokumen lama yang diubah; satu-satunya perubahan adalah folder laporan ini.
