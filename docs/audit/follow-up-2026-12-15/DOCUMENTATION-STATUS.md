# Documentation Status

## Aktif / sumber kebenaran

- `CLAUDE.md` dan `AGENTS.md` — aturan project; harus identik.
- `docs/BakulanKu-Rencana-Project.md` — PRD aktif.
- `docs/PRODUCT OWNER DECISION — BAKULANKU.md` — keputusan PO.
- `docs/handoff.md` dan `docs/plan.md` — status kerja bersama, tetapi bukan bukti implementasi.
- `docs/openapi.json`, `docs/api.md`, `docs/erd.md` — kontrak/schema dokumenter yang harus cocok dengan source/migrasi.
- `docs/ANDROID-DELIVERY-STRATEGY.md` dan `docs/ANDROID-APK-PLAN.md` — keputusan PWA/TWA yang berlaku.

## Historis / baseline

`docs/audit/BASELINE.md`, `SECURITY-BASELINE.md`, `UI-UX-BASELINE.md`, `ANDROID-FEASIBILITY.md`, `SESSION-POLICY.md`, `RATE-LIMIT-REVIEW.md`, `GIT-INVENTORY.md`, dan laporan PWA adalah bukti historis. `docs/audit.zip` tersedia sebagai untracked archive dan tidak menjadi bagian commit yang diaudit.

## Perlu pembaruan atau rekonsiliasi

- `docs/handoff.md` masih memuat snapshot dan status pekerjaan lintas branch; local `main` tertinggal 8 commit dari `origin/main`. ORCH/PO perlu menetapkan commit acuan sebelum status “selesai” dipakai.
- `docs/audit/staging/CHECKLIST.md` belum memiliki hasil aktual staging; jangan menyebut deploy selesai hanya karena `deploy/` ada.
- Laporan audit internal `AUDIT-ULANG-2026-12-15.md` dan `AUDIT-ULANG-BACKEND.md` ada di histori setelah HEAD, bukan di tree yang diaudit; dipakai hanya sebagai histori pembanding.

## Konflik/keputusan yang perlu PO

1. Provider peta dan disclosure privasi (MAP-01).
2. Kapan staging/restore/pentest dinyatakan lengkap (SEC-01).
3. Perlakuan `webhook_event` sebelum webhook pembayaran benar-benar masuk scope (DB-01).
4. Pembersihan branch/worktree dan artefak arsip untracked (BL-05/SEC-08).

