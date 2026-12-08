# PRODUCT OWNER DECISION — BAKULANKU
## Pasca Audit Baseline 8 Desember 2026

Audit baseline, UI/UX, security, Android feasibility, dan work breakdown telah saya periksa.

Keputusan berikut menjadi dasar perencanaan tahap selanjutnya.

### A. Android

Setujui opsi C: PWA untuk pilot.

Keputusan:
1. Pertahankan Next.js 16 App Router.
2. Pertahankan backend Fastify dan PostgreSQL.
3. Pertahankan autentikasi cookie yang sekarang untuk PWA.
4. Jangan memaksakan Next.js static export.
5. Jangan membangun aplikasi React/Vite/Capacitor terpisah sekarang.
6. TWA/Bubblewrap hanya dievaluasi jika Play Store diperlukan.
7. React Native atau Capacitor native dapat dipertimbangkan pada fase berikutnya.

Penting:
- PWA pilot bersifat online-first.
- Jangan mengklaim transaksi offline sudah tersedia.
- Pengurangan stok, kas, dan perubahan pesanan tidak boleh dilakukan melalui antrean offline yang belum memiliki mekanisme sinkronisasi dan idempotensi teruji.
- W-19 dinaikkan menjadi P1 untuk device testing PWA.

### B. Prioritas pekerjaan

Tetapkan:

P0:
- W-01: Koreksi klaim landing page.
- W-02: Deployment dan pemeriksaan server staging.
- W-03: Pentest independen sebelum pilot.

P1:
- W-04: Perbaikan deterministik pnpm check.
- W-05: Penanganan halaman placeholder.
- W-06: Responsive layout dan redesign Admin.
- W-07: Pengembangan halaman Admin lanjutan.
- W-10: Dokumentasi dan sinkronisasi Git.
- W-11a: Pengujian offline fallback dan koneksi PWA di perangkat nyata.
- W-16: Verifikasi CI GitHub dan Semgrep.
- W-17: Kebijakan session dan idle timeout.
- W-19: PWA Android device testing.

P2 atau ditunda:
- W-11b: Transaksi offline dan antrean sinkronisasi.
- W-12: Pengujian tambahan loading/error state.
- W-13: Penyempurnaan visual minor.
- W-14: Stabilitas timeout tes CLI.
- W-15: Pembersihan branch dan worktree setelah persetujuan.
- W-18: Tinjauan rate limit lanjutan.

W-08 QRIS dan W-09 Koordinator tidak menjadi prioritas implementasi saat ini.

Jangan menghapus kedua pekerjaan dari roadmap. Tetap pertahankan dependensi serta persyaratan keamanannya.

### C. Landing page dan paket harga

Fitur yang belum tersedia tidak boleh dipresentasikan sebagai fitur aktif.

Koreksi paket dan konten landing:
- QRIS.
- Laporan laba rugi.
- Bon pelanggan.
- Kulakan/HPP.
- Stok opname.
- Ekspor Excel.
- Multi-lapak.

Tempatkan dalam bagian "Dalam Pengembangan" apabila tetap perlu diperlihatkan.

Tidak boleh membuat klaim tanggal rilis tanpa persetujuan.

### D. Placeholder

Sembunyikan menu yang belum berfungsi dari navigasi utama.

Pastikan deep link yang telah berfungsi tidak rusak.

Urutan Admin:
1. Verifikasi pendaftaran.
2. Pengelolaan toko dan pengguna.
3. Audit log.
4. Dashboard.
5. Pengaturan paket dan tagihan.

Koordinator pasar ditunda.

### E. Design system dan frontend

Gunakan:
- Warna bumi BakulanKu.
- Teks sekunder #5A4632.
- Konsistensi typography, spacing, radius, shadow, dan komponen.
- Responsive mobile/tablet/desktop.
- Sidebar Admin dan tabel pada desktop.
- Maksimalkan ruang layar lebar.
- Pertahankan aksesibilitas dan target sentuh minimum.

Mockup Claude Artifact tetap menjadi referensi visual utama.

Jangan mengganti design system tanpa dokumentasi dan persetujuan.

### F. Session

Gunakan kebijakan awal:
- Admin: idle 15 menit, maksimum 8 jam.
- Pemilik: idle 30 menit, maksimum 7 hari.
- Karyawan/kasir: idle 15 menit, maksimum 12 jam.
- Pembeli: maksimum 30 hari pada perangkat tepercaya.

Sediakan rotasi dan pencabutan refresh token ketika mekanisme token native nantinya dibangun.

Aksi sensitif memerlukan autentikasi ulang.

Perubahan kode session/auth harus dipisahkan dalam PR tersendiri dan memerlukan review keamanan.

### G. Security dan deployment

T29 tidak boleh dinyatakan selesai hanya berdasarkan keberadaan file deploy.

T30 tetap menjadi persyaratan sebelum pilot pedagang nyata.

Syarat:
1. Server staging benar-benar terpasang.
2. deploy/check.sh lulus.
3. restore-test.sh berhasil dan terdokumentasi.
4. CI dan Semgrep telah diverifikasi.
5. Pentest independen dilakukan.
6. Temuan kritis dan tinggi diselesaikan.
7. Persetujuan Product Owner sebelum pilot.

### H. Git dan dokumentasi

Jangan menghapus branch atau worktree secara otomatis.

Inventarisasi:
- feature/t27-e2e-pembeli
- feature/ui-styling-polish
- review/cabang-antigravity
- Seluruh 25 worktree lama.

Dokumentasikan perubahan yang belum di-commit.

Dokumentasi baru masuk melalui PR kecil dan terpisah. Jangan commit file .env, ZIP backup, atau artefak yang tidak diperlukan.

### I. Pembagian AI agent

Claude Code:
- Orchestrator.
- Backend engineer.
- Integrator.
- Reviewer frontend.

Antigravity:
- Frontend engineer.
- Browser QA.
- Visual auditor.
- Reviewer backend.

Security auditor:
- Read-only pada audit awal.
- Menyusun temuan dan rekomendasi.
- Tidak melakukan perubahan auth, database, atau konfigurasi keamanan tanpa persetujuan.

Semua pekerjaan paralel wajib menggunakan branch/worktree berbeda.

OpenAPI menjadi kontrak integrasi.

### J. Tugas sekarang

Jangan melakukan implementasi source code dulu.

Perbarui:
1. docs/plan.md
2. docs/handoff.md
3. docs/WORK-BREAKDOWN.md
4. docs/AI-TEAM-OPERATING-MODEL.md
5. docs/ANDROID-DELIVERY-STRATEGY.md
6. CLAUDE.md
7. AGENTS.md

Tambahkan dependensi, acceptance criteria, pembagian agent, dan daftar PR.

Lakukan pemeriksaan konflik antar-task agar dua agent tidak mengubah file yang sama.

Jangan mengubah status tugas lama tanpa bukti.

Jangan commit, merge, menghapus branch, atau menghapus worktree.

Setelah semua dokumen diperbarui, tunjukkan ringkasan perubahan dan rencana final kepada Product Owner.

BERHENTI dan tunggu persetujuan implementasi.