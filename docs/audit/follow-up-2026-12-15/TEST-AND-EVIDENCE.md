# Test and Evidence

## Identitas

- Direktori: `/media/data/PROJECT/BakulanKu`
- Commit: `f4ced913a11db22e646de605c0aa720c7d4ad747`
- Branch: `main`
- Tanggal: 15 Desember 2026, Asia/Jakarta
- Node `v22.22.3`, pnpm `10.34.9`
- `node_modules`, `.env`, TEST_DATABASE_URL, dan TEST_REDIS_URL tersedia; port 4000 bebas.

## Perintah dan hasil

| Status | Perintah | Hasil/evidence |
|---|---|---|
| PASS | `git branch --show-current; git rev-parse HEAD; git status --short; git log -5 --oneline; git worktree list` | Identitas dicatat di README; tracked tree bersih, dua untracked artefact; `origin/main` 8 commit lebih maju |
| PASS | `cmp CLAUDE.md AGENTS.md` | File instruksi identik |
| PASS | `pnpm lint` (sebagai bagian `pnpm check`) | ESLint selesai tanpa error yang dilaporkan |
| FAIL/BLOCKED | `pnpm check` | Turbo berhenti pada `@bakulanku/wa#test`; 5 suite gagal, 1 assertion gagal, 64 lulus, 50 skipped, 6 unhandled errors. Error utama `listen EPERM` pada listener localhost di sandbox dan `Cannot read properties of null (setServername)` pada guarded fetch. Tidak cukup untuk menyimpulkan bug runtime production. |
| NOT RUN | `scripts/check-local.sh` | Script akan menolak untracked files (`docs/audit.zip` dan prompt), dan audit dilarang mengubah/memindahkan artefak tersebut |
| NOT RUN | `pnpm audit --prod --audit-level high` | Tidak dijalankan untuk menghindari pemeriksaan jaringan yang tidak diperlukan dalam audit read-only ini |
| NOT RUN | e2e browser/full, screenshot baru | Tidak ada server/browser run; bukti PWA historis direferensikan, bukan diulang |
| NOT RUN | migrasi, seed, restore, backup request, staging, pentest | Dilarang oleh prompt audit atau memerlukan PO/server |

## Static evidence

- Migrasi aktual berakhir di `0047_cadangan_database.sql`; journal juga berakhir pada tag `0047_cadangan_database`.
- Source inventory mencakup API route baru untuk profil, pendaftaran/foto, peta/pencarian, admin login, backup, harga paket, stok/kulakan/bon, dan WhatsApp per lapak.
- `git diff HEAD..origin/main` digunakan hanya untuk membuktikan remote lebih maju dan bahwa beberapa perbaikan (mis. tile map) belum ada pada HEAD; tidak ada checkout/merge/fetch.
- Tidak ada database, file backup produksi, server, secret, akun, OTP, WhatsApp, pembayaran, branch, worktree, atau dokumen lama yang diubah.

## Keterbatasan

Sandbox melarang test membuka listener localhost sehingga hasil suite tidak representatif untuk gate penuh. Tidak ada staging result aktual, restore evidence, pentest independen, perangkat 2–3 GB nyata, atau verifikasi provider pihak ketiga. Laporan ini tidak menyatakan sistem aman, siap produksi, atau siap pilot.

