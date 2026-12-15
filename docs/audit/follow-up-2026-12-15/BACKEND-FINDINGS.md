# Backend Findings

Tidak ada temuan `DA-BE-*` baru. Temuan backend historis berikut masih relevan pada commit yang diaudit.

## BE-04 — Ukuran request produksi lebih kecil dari kontrak upload

- Status: STILL_OPEN; severity P1; relasi audit internal 15 Desember.
- Bukti: `deploy/nginx/bakulanku.conf:7` menetapkan `client_max_body_size 1m`. Handler foto pendaftaran di `apps/api/src/routes/registration.ts:117–121` menerima `PROOF_MAX_BYTES` 5 MB; kontrak juga menyebut maksimal 5 MB. Bukti ini berarti request upload yang melewati nginx dapat ditolak 413 sebelum Fastify.
- Rekomendasi: PO approval untuk perubahan deploy; atur limit khusus route upload sekitar 8 MB dengan tetap mempertahankan limit kecil untuk route lain, lalu uji melalui nginx dengan payload batas atas.

## BE-01/BE-02/BE-03 — Guard, audit penolakan, dan WAZAP

Temuan ini tidak diduplikasi. `blocked-numbers.ts:17–47` memakai `toko.pengaturan`, sementara `SENSITIVE_PERMISSIONS` di `packages/shared/src/permissions.ts:26–38` tidak memuatnya; akibatnya aksi tidak memicu re-auth. Handler juga melempar penolakan bisnis sebelum audit untuk kasus duplikat/tidak ditemukan. Selain itu `apps/worker/src/platform-sender.ts:95–96` membangun WAZAP tanpa `fetch: guarded`, sementara provider lain pada baris 89–93 menggunakannya. Ikuti rincian dan acceptance criteria di [SECURITY-FINDINGS.md](./SECURITY-FINDINGS.md).

## Integrasi yang diperiksa

Route contract, guard, handler, query DB, worker, dan package WA ditelusuri bersama; tidak ada klaim bahwa keberadaan test saja membuktikan alur production. QRIS otomatis/webhook tetap di luar scope produk saat ini.

