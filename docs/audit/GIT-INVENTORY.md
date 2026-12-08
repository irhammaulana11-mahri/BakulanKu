# Inventaris Git (read-only) — 8 Desember 2026

Sesuai keputusan PO butir H: **tidak ada branch atau worktree yang dihapus.** Dibuat dari `git worktree list`, `git status`, `git cherry main`. Basis: `main` = `286bf46`.

## Perubahan belum di-commit di folder utama (milik PO, tidak disentuh)

Ubah: `AGENTS.md`, `CLAUDE.md`, `docs/BakulanKu-Prompt-Awal-Agent.md`, `docs/BakulanKu-Rencana-Project.md`, `docs/handoff.md`, `docs/plan.md`.
Baru: `docs/AGENT-PROMPTS.md`, `docs/AI-TEAM-OPERATING-MODEL.md`, `docs/ANDROID-DELIVERY-STRATEGY.md`, `docs/README-AGENT.md`, `docs/UI-UX-REMEDIATION-PLAN.md`, `docs/PRODUCT OWNER DECISION — BAKULANKU.md`, `docs/audit/`, `BakulanKu-Prompt-0-Audit-Baseline.md`.
Jangan di-commit: `BakulanKu.zip`. `apps/web/AGENTS.md` (tidak terlacak, dibuat alat; `next.config.ts` sudah `agentRules: false`) — putuskan: abaikan atau hapus manual oleh PO.

## Cabang dengan pekerjaan yang belum ada di `main`

| Cabang | Worktree | Commit di depan `main` | Isi | Status |
|---|---|---|---|---|
| `feature/t27-e2e-pembeli` | `../BakulanKu-agy-t27` | 4 (unik 4) | `e2e/alur-pembeli.spec.ts` (+425 baris), `docs/review/T27-pembeli.md`, catatan handoff | tes e2e pembeli; belum ditinjau di sesi ini |
| `feature/ui-styling-polish` | `../BakulanKu-agy-ui` | 2 (unik 2) | `app/page.tsx`, `bottom-nav*.tsx`, `ui/card.tsx`, `buyer/*`, `order-board.tsx` (+118/−55) | tumpang tindih dengan W-01/W-05/W-06; tinjau di UIR-01 |
| `review/cabang-antigravity` | `.claude/worktrees/review-cabang` | 8 (unik 6) | gabungan dua cabang di atas + commit "tmp ui", "tmp t27" | cabang review sementara |

## Cabang setara `main` (tidak ada commit unik)

`feature/t10-t08-web` (1 commit di depan tetapi isi sudah ada di `main`), dan semua cabang di bawah ini berada di `main` atau sama dengannya: `t05-notifikasi`, `t06-ui-dasar`, `t07-pendaftaran`, `t11-halaman-info`, `t13-web-produk`, `t14-pengaturan-toko`, `t16-c17-web-pembeli`, `t19-c17-status-pesanan`, `t21-c18-papan-pesanan`, `t23-kode-ambil`, `t24-pengeluaran`, `t26-web-kas`, `t27-e2e`, `t28-csp`, `t28-pengerasan`, `t28-totp`, `t29-deploy`, `t31-pengaturan-platform`, `fix/t28-temuan-owasp`, serta worktree `t25` (detached di `main`).

## Worktree (25 entri termasuk folder utama = 24 worktree tambahan)

Semua bersih (`git status` kosong) kecuali folder utama. Daftar:

| Lokasi | Cabang |
|---|---|
| `BakulanKu-agy-t16` | feature/t16-c17-web-pembeli |
| `BakulanKu-agy-t19` | feature/t19-c17-status-pesanan |
| `BakulanKu-agy-t26` | feature/t26-web-kas |
| `BakulanKu-agy-t27` | feature/t27-e2e-pembeli ★ |
| `BakulanKu-agy-t28` | feature/t28-csp |
| `BakulanKu-agy-ui` | feature/ui-styling-polish ★ |
| `.claude/worktrees/agent-a0a7c891734afda13` | feature/t07-pendaftaran |
| `.claude/worktrees/agent-a0bbb54b06eee2c80` | feature/t13-web-produk |
| `.claude/worktrees/agent-a0fc39f3391e04f23` | feature/t10-t08-web |
| `.claude/worktrees/agent-a1e5a9fe7d27619cf` | feature/t24-pengeluaran |
| `.claude/worktrees/agent-a43c877b497152e43` | feature/t06-ui-dasar |
| `.claude/worktrees/agent-a59262f62277c04e3` | feature/t05-notifikasi |
| `.claude/worktrees/agent-ae1e544443beacb9b` | feature/t11-halaman-info |
| `.claude/worktrees/review-cabang` | review/cabang-antigravity ★ |
| `.claude/worktrees/t14`, `t21`, `t23`, `t27`, `t28`, `t28-temuan`, `t28-totp`, `t29`, `t31` | feature/t14…, t21…, t23…, feature/t27-e2e, t28-pengerasan, fix/t28-temuan-owasp, t28-totp, t29-deploy, t31… |
| `.claude/worktrees/t25` | (detached) |

★ = memegang pekerjaan yang belum ada di `main`. Jangan dihapus sebelum PO memutuskan.

## Remote

4 cabang dependabot belum ter-merge (checkout 7.0.1, setup-node 7.1.0, upload-artifact 7.0.2, pnpm/action-setup 6.1.1). Keputusan melalui W-16.

## Keputusan yang diperlukan dari PO (W-15, ditunda)

1. Nasib tiga cabang ★ (merge lewat PR sendiri, arsip, atau buang).
2. Setelah itu, apakah worktree cabang yang sudah setara `main` boleh dibersihkan (tidak dilakukan otomatis).
