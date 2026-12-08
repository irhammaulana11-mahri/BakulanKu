# Audit baseline — repo, Git, fitur, dan selisih dokumen vs kode

Tanggal audit: 8 Desember 2026 · Pelaksana: BK-ORCH (Claude Code), read-only · Commit yang diaudit: `286bf46` (`main`)

Aturan laporan ini: hanya fakta yang saya jalankan atau baca sendiri. Yang tidak diperiksa ditulis sebagai "tidak diperiksa".

## 1. Status Git

| Hal | Fakta |
|---|---|
| Direktori / branch | `/media/data/PROJECT/BakulanKu`, `main` |
| `main` vs `origin/main` | sama (`286bf46`), tidak ada commit lokal yang belum di-push |
| Merge terakhir | `Merge T29: deploy files for a shared server without Docker` |
| Perubahan belum di-commit (milik product owner, tidak disentuh) | `M AGENTS.md CLAUDE.md docs/BakulanKu-Prompt-Awal-Agent.md docs/BakulanKu-Rencana-Project.md docs/handoff.md docs/plan.md` |
| File tidak terlacak | `BakulanKu.zip`, `apps/web/AGENTS.md`, `BakulanKu-Prompt-0-Audit-Baseline.md`; sebagian `docs/*.md` baru (README-AGENT, AI-TEAM-OPERATING-MODEL, dst.) juga belum ada di riwayat |
| `CLAUDE.md` = `AGENTS.md` | sama (`cmp` lulus di `pnpm check`) |
| Cabang lokal belum ter-merge | `feature/t27-e2e-pembeli` (4 commit), `feature/ui-styling-polish` (2), `review/cabang-antigravity` (6 dari 8); `feature/t10-t08-web` sudah setara dengan `main` |
| Cabang remote belum ter-merge | 4 PR dependabot (checkout, setup-node, upload-artifact, pnpm/action-setup) |
| Worktree | 25 entri termasuk folder utama (6 `BakulanKu-agy-*`, 18 di `.claude/worktrees/`), kebanyakan dari cabang yang sudah di-merge |

## 2. Inventaris

- **Paket:** `apps/api` (Fastify, 32 file sumber, 21 file tes), `apps/web` (Next.js 16, 204 file terlacak, 23 file tes unit, 21 spec e2e, 1 spec e2e-full), `apps/worker` (4 tes), `packages/db` (10 migrasi `0000`–`0009`, 11 tes), `packages/shared` (11 tes), `packages/wa`, `packages/payments`, `deploy/` (skrip server tanpa Docker), CI `.github/workflows/ci.yml` (job Semgrep + check + e2e + e2e-full).
- **Route web (33; 31 dinamis `ƒ`, hanya `/icon.svg` dan `/manifest.webmanifest` statis):** `/`, `/daftar`, `/masuk`, `/bantuan`, `/kebijakan-privasi`, `/syarat-layanan`, `/offline`, `/contoh-ui`, `/[slugToko]`, `/beranda`, `/pesanan`, `/pesanan/[orderId]`, `/bon`, `/akun`, `/pedagang`, `/pedagang/{pesanan,pesanan/[orderId],pesanan/ambil,produk,produk/baru,produk/harga,produk/[productId],produk/[productId]/ubah,kas,kasir,lainnya,mulai}`, `/admin`, `/admin/pengaturan`, `/koordinator`.
- **Route API:** auth/OTP, pendaftaran, admin (antrean, setujui/tolak, TOTP, pengaturan platform), toko publik + katalog, pesanan pembeli, papan/konfirmasi/ubah status pesanan pedagang, jawaban pengganti, kode ambil (`pickups`), stok, produk/kategori, pengeluaran, buku kas, pengaturan toko.

## 3. Bukti verifikasi (dijalankan hari ini)

| Perintah | Hasil |
|---|---|
| `pnpm check:agents`, `pnpm lint` | lulus |
| Tes unit per paket: shared 379, db 219, web 213, worker 14, wa 20, payments 9 | semua lulus |
| `pnpm --filter @bakulanku/api test` (dijalankan sendiri) | 417 lulus, 21 file |
| `pnpm --filter @bakulanku/web build` dan `typecheck` (dijalankan satu-satu) | lulus |
| `pnpm --filter @bakulanku/web test:e2e` (API tiruan, 360px, axe, target sentuh) | 130 lulus |
| `pnpm --filter @bakulanku/web test:e2e:full` (API, DB, worker asli) | 6 lulus |
| `pnpm audit --prod --audit-level high` | tidak ada kerentanan diketahui |
| **`pnpm check` utuh (paralel via Turbo)** | **GAGAL** — lihat BL-01 dan BL-02 |

Lingkungan: PostgreSQL 16 lokal (`scripts/dev-postgres.sh`, port 5434 sesuai `.env`) dan Redis lokal. Docker tidak ada. Database uji dibuat/dibuang oleh suite; database dev tidak disentuh.

## 4. Temuan

### BL-01 · P1 · `pnpm check` tidak deterministik
- **Lokasi:** `turbo.json` (tugas `typecheck` dan `build` web berjalan bersamaan), `apps/web` skrip `typecheck` = `next typegen && tsc --noEmit`.
- **Bukti:** run utuh gagal: `@bakulanku/web:typecheck: .next/types/validator.ts(5,56): error TS2307: Cannot find module './routes.js'`. Build web dan typecheck web, dijalankan terpisah dan berurutan, **lulus**.
- **Dampak:** `pnpm check` adalah gerbang Definition of Done; kegagalan acak melemahkan kepercayaan atau mendorong agen melewatinya. Belum terbukti apakah CI GitHub terkena hal yang sama.
- **Saran:** buat `typecheck` web bergantung pada `build` di `turbo.json`, atau pakai `distDir` terpisah untuk typecheck.
- **Ketergantungan:** menyentuh konfigurasi (butuh persetujuan). **Selesai bila:** 3 kali `pnpm check` berturut-turut lulus di mesin bersih.

### BL-02 · P2 · tes CLI admin kena timeout saat beban paralel
- **Lokasi:** `apps/api/test/admin-cli.test.ts` ("runs from the command line, shows the key once and never the number").
- **Bukti:** timeout 20 s di run `pnpm check` paralel; dijalankan sendiri lulus dalam 9,5 s (12 tes); suite api utuh sendirian 417 lulus.
- **Dampak:** kegagalan palsu di mesin lambat/CI. **Saran:** naikkan timeout tes itu atau pisahkan spawn proses. **Selesai bila:** stabil 5 run paralel.

### BL-03 · P1 · Banyak fitur PRD/mockup belum ada, dan sebagian terhubung di navigasi
- **Bukti:** `Placeholder` ("Halaman ini sedang disiapkan.") dipakai di `app/(pedagang)/pedagang/kasir/page.tsx`, `app/(koordinator)/koordinator/page.tsx`, `app/(pembeli)/{beranda,pesanan,bon,akun}/page.tsx`. Tidak ada route API maupun layar untuk: karyawan & izin, langganan/tagihan, laporan untung rugi, bon pelanggan, QRIS/pembayaran online, template WA admin, dashboard/toko/tagihan/audit admin, dashboard koordinator, kulakan/pemasok/stok opname.
- **Dampak:** mockup memuat 26 layar; yang benar-benar berfungsi hanya alur fase 1. Menu bawah pedagang menampilkan "Kasir" yang kosong; menu bawah pembeli membuka 4 halaman kosong.
- **Saran:** sembunyikan atau tandai "Segera" (keputusan produk), bukan placeholder polos.
- **Selesai bila:** tidak ada tautan navigasi menuju halaman placeholder tanpa label.

### BL-04 · P1 · Dokumen tertinggal dari Git
- `docs/handoff.md` §6: "`main` belum di-push" — sudah sama dengan `origin/main`. §3 T01 menyebut hal yang sama.
- Handoff tidak mencatat 3 cabang yang belum ter-merge (bagian 1) maupun 25 worktree.
- Dokumen panduan baru (`docs/README-AGENT.md` dst.) masih belum di-commit, jadi tidak ada di riwayat Git.
- **Saran:** perbarui handoff (bagian akhir laporan ini sudah menambah fakta terverifikasi), commit dokumen baru lewat PR.

### BL-05 · P2 · Cabang dan worktree menumpuk
- `feature/t27-e2e-pembeli`, `feature/ui-styling-polish`, `review/cabang-antigravity`: belum diperiksa isinya satu per satu; tidak dihapus. **Saran:** product owner memutuskan merge/arsip; hapus worktree lama hanya atas perintah.

### BL-06 · P2 · CI GitHub tidak dapat diverifikasi dari sini
- `gh` tidak terpasang dan tidak ada akses jaringan ke status CI. Semgrep tidak dijalankan lokal. Status hijau/merah CI **tidak diketahui**; jangan menyebut pipeline sehat.

### BL-07 · P2 · Konflik antar-dokumen
- `CLAUDE.md` (versi baru) menyebut target Web + Android dengan spike `AND-00`; `docs/plan.md` dan PRD §13 menaruh Android di fase 3. Perlu keputusan (lihat keputusan PO).
- Teks sekunder mockup memakai `#6B5843`, token proyek `#5A4632`. Perlu dipastikan token mana yang final.

### BL-08 · P2 · Lingkungan dev
- `.env` memakai port 5434, `CLAUDE.md` menyebut 5433/5432. Tidak berdampak fungsi, tapi membingungkan agen baru.

## 5. Klaim "selesai" vs bukti

| Klaim handoff | Bukti kode/tes |
|---|---|
| T02–T10, T12–T28, T31, C01–C18 selesai | Kode, tes, dan route yang sesuai ada; 417 tes api, 219 tes db, 130 e2e, 6 e2e-full lulus |
| T11 (privasi/syarat/bantuan) | Halaman ada; teks draf, perlu persetujuan |
| T29 deploy | Berkas `deploy/` ada; **pemasangan di server tidak diverifikasi** |
| T30 pentest | belum dikerjakan |
| CR-01 celah item pesanan tanpa `produk_id` | **Sudah ditutup**: `0005_tembakau.sql` mengganti policy `buat_pembeli` dengan syarat `produk_id` terlihat |
