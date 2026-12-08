# BakulanKu — Pusat Kendali AI Agent

> Dokumen pintu masuk bagi Claude Code, Antigravity, auditor, QA, dan product owner. Baca dokumen ini sebelum mengambil tugas.

**Snapshot dokumen yang ditinjau:** 8 Desember 2026  
**Produk:** BakulanKu  
**Target kanal:** Web dan Android, dengan satu backend/API dan satu sumber data.

## 1. Mulai dari sini

Urutan baca wajib untuk semua agent:

1. `CLAUDE.md` atau `AGENTS.md` — aturan teknis dan batas keamanan yang tidak boleh dilanggar.
2. `docs/README-AGENT.md` — peta dokumen, aturan sumber kebenaran, dan status arsip.
3. `docs/BakulanKu-Rencana-Project.md` — PRD utama (fitur, alur bisnis, pengguna, paket, dan keputusan produk yang telah dibahas).
4. `docs/AI-TEAM-OPERATING-MODEL.md` — pembagian agent dan tata cara kerja paralel.
5. `docs/ANDROID-DELIVERY-STRATEGY.md` — keputusan kanal Android dan pekerjaan validasi teknis yang harus dilakukan.
6. `docs/UI-UX-REMEDIATION-PLAN.md` — prosedur audit dan peningkatan kualitas tampilan.
7. `docs/erd.md`, `docs/api.md`, dan `docs/openapi.json` — struktur data dan kontrak API.
8. `docs/cr-01-dampak.md` — perubahan dukungan produk kelontong/toserba.
9. `docs/plan.md` dan `docs/handoff.md` — daftar tugas dan status kerja bersama.
10. `docs/review/*.md` — riwayat implementasi dan review; dokumen ini adalah bukti historis, bukan pengganti pemeriksaan kode terbaru.

## 2. Sumber kebenaran dan aturan konflik

| Topik | Sumber kebenaran |
|---|---|
| Tujuan, fitur, alur bisnis | `docs/BakulanKu-Rencana-Project.md` dan keputusan perubahan yang disetujui product owner |
| Aturan keamanan dan coding | `CLAUDE.md` / `AGENTS.md` |
| Database | Migrasi aktif di repo + `docs/erd.md` |
| API | Schema/route backend dan `docs/openapi.json`; `docs/api.md` adalah dokumentasi pembaca |
| Perubahan barang kelontong | `docs/cr-01-dampak.md` dan tugas C01–C25 di `docs/plan.md` |
| Status pengerjaan | Git branch/commit terkini, lalu `docs/handoff.md` yang wajib diperbarui |
| Tampilan yang disepakati | Mockup Claude Artifact + keputusan visual yang disimpan di `docs/UI-UX-REMEDIATION-PLAN.md` |

Jika dua dokumen bertentangan, jangan memilih sendiri lalu langsung coding. Catat konflik dalam laporan audit, tunjukkan dampaknya, dan minta keputusan product owner. Keputusan product owner terbaru mengalahkan asumsi lama. Aturan keamanan tidak boleh dilemahkan hanya untuk mempermudah implementasi.

## 3. Status awal yang dapat dibuktikan dari arsip

Arsip yang ditinjau berisi dokumen proyek dan catatan review, antara lain PRD v0.3, ERD, API/OpenAPI, CR-01, plan, handoff, CLAUDE.md, dan catatan review sampai T29.

**Arsip ZIP ini tidak menyertakan source code aplikasi, `package.json`, folder `apps/`, folder `packages/`, atau `AGENTS.md`.** Karena itu, status branch, kondisi source code, kualitas tampilan aktual, dan hasil build terbaru belum dapat diverifikasi dari ZIP ini. Agent wajib memeriksa repo kerja yang sebenarnya sebelum mengubah kode.

Hal-hal yang secara eksplisit masih perlu diverifikasi/ditindaklanjuti berdasarkan catatan yang ada:

- T30 (pentest manusia independen) masih berstatus belum dikerjakan pada `docs/handoff.md`.
- Skrip deploy T29 sudah disiapkan dan di-merge menurut handoff, tetapi pemasangan dan verifikasi pada server nyata belum dilakukan.
- CI GitHub belum pernah dibuktikan berjalan pada snapshot review OWASP; periksa status CI aktual sebelum menyatakan pipeline sehat.
- T11 (kebijakan privasi, syarat layanan, bantuan) masih memerlukan persetujuan product owner/tinjauan yang sesuai.
- CR-01 mencatat celah policy database terkait item pesanan publik tanpa `produk_id`; periksa apakah celah ini sudah ditutup pada migrasi dan kode terbaru.
- Mockup Claude Artifact tercantum di PRD, tetapi tidak dapat diakses melalui pemeriksaan tautan dari sesi ini. Agent yang login ke akun pemilik harus mencoba membukanya. Bila gagal, minta export gambar/PDF atau screenshot dari product owner.

## 4. Prompt awal yang benar untuk repo berjalan

Gunakan `docs/AGENT-PROMPTS.md`, bagian **Prompt 0 — Audit Baseline (read-only)**, sebagai pesan pertama orchestrator. Jangan kirim ulang `docs/BakulanKu-Prompt-Awal-Agent.md` ke repo yang sudah berjalan; file tersebut merupakan prompt bootstrap historis untuk membuat repo dari nol.

## 5. Prinsip kerja

- Audit dahulu, implementasi kemudian.
- Web dan Android adalah dua kanal produk; keduanya memakai backend/API dan aturan domain yang sama.
- Backend dan frontend boleh berjalan paralel hanya setelah ruang lingkup, kontrak API, dan file yang boleh disentuh jelas.
- Satu tugas = satu branch = satu worktree = satu implementer.
- Reviewer bukan implementer tugas tersebut dan bekerja read-only sampai temuan disetujui untuk diperbaiki.
- Tidak ada agent yang menggabungkan branch, mengubah auth/pembayaran/schema sensitif, mengakses secret produksi, atau deploy tanpa persetujuan product owner.
- Setiap hasil harus menyertakan bukti: diff, perintah tes, hasil tes, screenshot untuk UI, dan daftar risiko yang masih terbuka.

## 6. Output yang diharapkan dari tahap pertama

Setelah Prompt 0 selesai, repo harus memiliki laporan read-only berikut (agent boleh menyesuaikan nama jika sudah ada):

- `docs/audit/BASELINE.md` — struktur repo, branch/status Git, fitur yang benar-benar ada, dan gap antara dokumen vs kode.
- `docs/audit/UI-UX-BASELINE.md` — screenshot dan daftar masalah visual per layar/per viewport.
- `docs/audit/SECURITY-BASELINE.md` — status kontrol keamanan, bukti tes, celah, dan prioritas.
- `docs/audit/ANDROID-FEASIBILITY.md` — hasil inspeksi Next.js/Capacitor dan rekomendasi teknis berbasis bukti.
- `docs/audit/WORK-BREAKDOWN.md` — pembagian task paralel, dependensi, pemilik, dan kriteria selesai.

Tahap audit tidak boleh mengubah source code. Hasilnya diserahkan ke product owner untuk disetujui sebelum implementasi dimulai.
