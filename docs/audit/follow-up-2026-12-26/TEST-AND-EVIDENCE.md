# Test and Evidence

## Identitas

- Repository: `/media/data/PROJECT/BakulanKu`
- Branch: `feat/umkm-laundry`
- HEAD: `4894af3cde5910fe75aaac50684bfa45b5600178`
- Node: `v22.22.3`; pnpm package manager: `12.28.0`
- Working tree sebelum laporan: bersih; port 4000 tersedia saat pemeriksaan awal.

## Perintah

| Status | Perintah | Hasil |
|---|---|---|
| PASS | `cmp CLAUDE.md AGENTS.md` | Instruksi sinkron. |
| PASS | `git diff --check` | Tidak ada whitespace error pada source saat pemeriksaan. |
| PARTIAL / BLOCKED | `pnpm check` | `check:agents`, lint, typecheck, dan build berjalan; build web berhasil. Agregat gagal pada `@bakulanku/wa#test`: 5 suite gagal/timeout karena listener localhost ditolak sandbox (`listen EPERM`), plus 1 assertion yang dipengaruhi kegagalan jaringan lokal dan 6 unhandled errors. Ini bukan verdict kegagalan produksi yang terisolasi. |
| NOT RUN | `scripts/check-local.sh --record` | Tidak dijalankan penuh karena audit tidak mengubah working tree untuk menyesuaikan prasyarat dan gerbang membutuhkan e2e/server. |
| NOT RUN | migrasi, seed, restore, backup, staging, pentest, browser visual | Dilarang atau memerlukan environment/PO/server/perangkat. |

## Bukti statis fitur delta

- Journal migrasi berakhir di `0070_umkm_laundry` dan source laundry memakai constraint 1–720 jam serta 1–9999 potong.
- Tes integrasi `apps/api/test/laundry.test.ts` mencakup pembuatan produk, katalog publik, POS, open bill awal, konfirmasi pesanan, dan pickup manual. Tes tersebut tidak mencakup penambahan item bill setelah pembuatan atau substitusi yang mengubah durasi, celah yang dilaporkan DA-BE-002.
- `apps/api/src/routes/best-sellers.ts` memiliki jalur error tidak terjangkau yang dilaporkan DA-BE-001.
- Build route web menghasilkan halaman laundry-adjacent `pedagang/kas/shift`, `pedagang/kas/terlaris`, transfer stok, pekerja, dan absensi.

## Batasan

Sandbox tidak mengizinkan test membuka listener localhost, sehingga hasil suite penuh tidak representatif. Tidak ada akses ke secret/server produksi, dan tidak ada database, migrasi, konfigurasi, dependency, Git history, branch, worktree, atau dokumen lama yang diubah.
