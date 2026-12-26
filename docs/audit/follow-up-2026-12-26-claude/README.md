# Audit lanjutan delta (bandingan), 26 Desember 2026

Audit independen kedua terhadap panduan `docs/BakulanKu-Prompt-Audit-Lanjutan-Delta-v2.md`, dibuat untuk dibandingkan dengan `docs/audit/follow-up-2026-12-26/` (Antigravity). Dikerjakan satu agent, read-only: tidak ada source, skema, konfigurasi, branch, atau dokumen lama yang diubah.

## Identitas

- Repository: `/media/data/PROJECT/BakulanKu`, branch `main`, HEAD `80ff96a` (sama dengan `origin/main`).
- Working tree: bersih kecuali folder laporan Antigravity yang belum di-commit. `CLAUDE.md` dan `AGENTS.md` identik.
- Branch dan worktree: hanya `main`, tidak ada worktree lain.
- **Laporan Antigravity memeriksa commit lain**: `4894af3` pada cabang `feat/umkm-laundry` lama (7 commit di depan dan 37 di belakang `main`). Cabang itu sudah dihapus. Semua perbedaan di bawah ini dimulai dari sini.

## Ruang lingkup dan batasnya

Pemeriksaan **terarah**, bukan menyeluruh: migrasi 0062 sampai 0071, rute fitur delta (laundry, barang terlaris, shift kasir, transfer stok, pekerja dan gaji, resep, sesi perangkat), sisa kode koordinator, klaim fitur di UI, tes isolasi, dan konsistensi dokumen.

Tidak dilakukan: browser visual, uji perangkat Android, pentest, staging, restore, dan menjalankan ulang gerbang lokal. Untuk gerbang saya memakai catatan yang sudah ada (`docs/audit/ci/local-runs/a7d642973e67.md`, 4 dari 4 lulus pada `a7d6429`; `main` hanya menambah dokumen sesudahnya). Karena itu "tidak ada temuan baru" untuk database, frontend, dan keamanan berarti tidak ditemukan pada pemeriksaan terarah ini, bukan dinyatakan bersih.

## Hasil

| ID | Prioritas | Area | Ringkasan |
|---|---|---|---|
| DA-BE-001 | P2 | Backend | Laporan barang terlaris semua lapak: error non-`Refused` membuat request **menggantung**, bukan 5xx. |
| DA-BE-002 | P2 | Backend | Estimasi selesai laundry (`pickupAt`) basi setelah isi bill atau substitusi berubah, dan jangkarnya waktu pesanan dibuat, bukan konfirmasi. |
| DA-DOC-001 | P3 | Docs | `docs/handoff.md:1118` masih menyebut `0070_umkm_laundry.sql`; `docs/plan.md` tidak punya entri laundry. |

**Status sesudah audit (26 Des 2026):** DA-BE-001 diperbaiki di `369847c` dan DA-BE-002 di `0f5a823` (migrasi 0072, belum dijalankan di server); keduanya lulus gerbang lokal 4 dari 4. DA-DOC-001 belum dikerjakan.

Dua temuan pertama sama dengan Antigravity. Prioritas dan rincian efeknya berbeda, lihat [COMPARISON.md](./COMPARISON.md). Rincian bukti dan kriteria penerimaan ada di [FINDINGS.md](./FINDINGS.md). Perintah dan bukti ada di [TEST-AND-EVIDENCE.md](./TEST-AND-EVIDENCE.md).

Audit ini tidak menyatakan sistem aman, siap produksi, atau siap pilot. Staging, restore pada commit ini, pentest independen, uji Android murah, dan persetujuan PO tetap harus dibuktikan terpisah.
