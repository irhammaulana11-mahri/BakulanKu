# Handoff: kerja bersama Claude Code dan Antigravity

Dua agen mengerjakan repo ini: **Claude Code** (`claude`) dan **Antigravity** (`agy`). Product owner yang membagi tugas dan memutuskan merge. File ini adalah papan status bersama.

**Sebelum mulai bekerja, setiap agen wajib membaca:** `AGENTS.md`/`CLAUDE.md` (aturan tetap), file ini, lalu baris tugasnya di `docs/plan.md`.

## 1. Aturan kerja bersama

1. **Satu tugas = satu branch = satu agen.** Nama branch: `feature/<id>-<ringkas>`, misalnya `feature/t16-c17-web-pembeli`. Jangan mengubah branch milik agen lain; tulis catatan review saja (lihat bagian 4).
2. **Folder kerja terpisah.** Claude memakai worktree di `.claude/worktrees/`. Antigravity memakai worktree di luar repo:
   ```bash
   git worktree add ../BakulanKu-agy-<id> -b feature/<id>-<ringkas> main
   ```
   Jangan mengerjakan dua tugas sekaligus di folder utama (`/media/data/PROJECT/BakulanKu`).
3. **Klaim tugas** dengan mengubah kolom "Status" di tabel bagian 3 menjadi `dikerjakan (<agen>)` lewat commit kecil `docs(handoff): ...` di branch tugas itu.
4. **File bersama** (komponen UI dasar `apps/web/src/components/ui`, klien API web `apps/web/src/lib/api`, `packages/shared`, `docs/openapi.json`, `RESERVED_SLUGS`): ubah sesedikit mungkin, dalam commit terpisah, dan catat di bagian 5 supaya agen lain tahu.
5. **🔒 tetap butuh persetujuan product owner** sebelum dikerjakan/di-merge: skema DB, auth, pembayaran/kas, deploy. Agen tidak push ke GitHub kecuali diminta.
6. **Commit tanpa atribusi AI** (tidak ada `Co-Authored-By`, tidak ada "Generated with ...").
7. Sebelum minta review: `pnpm check` harus lulus. Tulis hasilnya (lulus/gagal dan bagian mana) di ringkasan.

## 2. Siklus satu tugas

```
klaim → rencana singkat → tes dulu → implementasi → pnpm check
  → ringkasan di docs/review/<ID>.md → review agen lain → perbaikan → product owner merge
```

## 3. Status tugas (snapshot dokumen per 8 Desember 2026)

### Sudah selesai dan di-merge ke `main`

T01 (CI ada, `main` lokal belum di-push), T02, T03, T04, T05, T06, T07, T08, T09, T10, T11 (teks masih draf, perlu persetujuan), T12/T13 (lewat C09, C16), T14, T15 + C11, T16 + C17, T17, T18 + C12, T19 + C17, T20 + C13, T21 + C18, T22 + C15, T23, T24, T25, T26, T27, T28, T31, C01–C10, C14, C16, C17, C18.

### Menunggu review

| ID | Branch | Pembuat | Reviewer | Status |
|---|---|---|---|---|
| T27 (pembeli) | `feature/t27-e2e-pembeli` | Antigravity | Claude | menunggu review |

### Rekap task fase 1 dan status berdasarkan catatan handoff

| ID | Tugas | Butuh (sudah?) | Usulan pengerja | Status |
|---|---|---|---|---|
| T16 + C17 | Web `/[slugToko]`: katalog, keranjang, checkout, satuan, izin ganti | T15 ✓, C12 ✓, C14 ✓ | **Antigravity** | selesai, di-merge |
| T19 + C17 | Web: kirim pesanan, halaman status dari link rahasia, jawab pengganti | T16 ✓, T18 ✓ | **Antigravity** | selesai, di-merge |
| T21 + C18 | Web pedagang: papan pesanan, Terima, konfirmasi harga + pengganti | T20 ✓, C13 ✓ | **Claude** | selesai, di-merge |
| T23 | Web: input kode ambil di lapak | T21, T22 ✓ | **Claude** | selesai, di-merge |
| T14 | Kontrak + API + web: pengaturan toko, terima otomatis, onboarding | T13 ✓ | **Claude** | selesai, di-merge |
| T25 🔒 | API buku kas, ringkasan harian, koreksi | T22 ✓, T24 ✓ | Claude | selesai, di-merge |
| T26 | Web pedagang: layar Kas dan catat pengeluaran | T25 ✓ | **Antigravity** | selesai, di-merge |
| T27 | Tes end-to-end Playwright (termasuk alur kemasan & pengganti) | T10 ✓, T19 ✓, T23 ✓, T26 ✓ | dibagi dua | selesai, di-merge |
| T28 🔒 | Pengerasan: CSP (Antigravity), Semgrep + tinjauan OWASP (Claude), TOTP admin (Claude) | T27 ✓ | dibagi dua | selesai, di-merge |
| T29 🔒 | Deploy (skrip dan panduan; dijalankan product owner) | T28 | claude | berkas deploy di-merge; pemasangan di server oleh product owner |
| T30 | Pentest | T29 | product owner | belum |

Pembagian di atas menjaga kedua agen di folder berbeda: Antigravity di sisi pembeli (`apps/web/src/app/[slugToko]`, `(pembeli)`), Claude di sisi pedagang (`(pedagang)/pedagang`) dan API.

## 4. Saling review

- Pembuat menulis ringkasan di `docs/review/<ID>.md` di branch-nya: apa yang berubah, cara mengetes, hasil `pnpm check`, hal yang ingin dicek reviewer.
- Reviewer membaca `git diff main...<branch>`, lalu **menambahkan** bagian `## Review oleh <agen>` di file yang sama (commit `review(<ID>): ...`). Reviewer tidak mengubah kode.
- Setiap temuan diberi tingkat: **wajib** (bug, aturan CLAUDE.md dilanggar, keamanan), **saran**, **kecil**.
- Yang dicek reviewer, minimal: aturan data & keamanan di `CLAUDE.md` (izin, RLS/`withContext`, uang BIGINT, tembakau, data pribadi di log), tes untuk aturan bisnis dan batas izin, teks Bahasa Indonesia, tombol ≥ 48px, tampilan 360px, tidak ada hex di komponen.
- Pembuat menanggapi tiap temuan wajib (diperbaiki / alasan tidak) di bawahnya.

Perintah review (sudah diuji 2026-12-07):

```bash
# Claude meminta Antigravity mereview. Jalankan di worktree branch yang direview.
# Mode headless tidak bisa bertanya izin, jadi hanya alat baca yang diizinkan (format wajib `nama(*)`);
# selain itu otomatis ditolak. Jangan pakai --mode plan (agy malah membuat rencana) dan jangan
# pakai --dangerously-skip-permissions.
git diff main...HEAD > /tmp/review.diff
agy -p "Ini tugas review, bukan implementasi: jangan buat rencana, jangan minta konfirmasi, jangan ubah file. Baca AGENTS.md dan docs/handoff.md bagian 4. Diff ada di /tmp/review.diff. Tulis temuan wajib/saran/kecil dengan file:baris, akhiri dengan siap merge atau belum." \
  --settings '{"permissions":{"allow":["read_file(*)","list_dir(*)","grep_search(*)","find_by_name(*)","view_file(*)","codebase_search(*)"]}}' \
  --print-timeout 20m

# Antigravity meminta Claude mereview:
claude -p "Baca docs/handoff.md bagian 4, lalu review branch <branch> terhadap main sesuai CLAUDE.md. Tulis temuan saja." --permission-mode plan
```

## 5. Catatan perubahan file bersama dan keputusan

| Tanggal | Agen | Catatan |
|---|---|---|
| 2026-12-07 | Claude | File ini dibuat. |
| 2026-12-07 | Claude | T21: `components/ui/form-controls.tsx` (`AmountField`) mendapat `step`; `merchant-store.tsx` mendapat tombol Masuk. |
| 2026-12-07 | Product owner | Pembagian tugas di bagian 3 disetujui. |
| 2026-12-07 | Product owner | T08 + T10 disetujui dan di-merge tanpa menunggu review Antigravity. |
| 2026-12-07 | Claude | Komponen bersama `SelectField` dan `TextAreaField` (dari T08/T10): `className` kini ke pembungkus, seperti `TextField`. Petunjuk `TextField` memakai `break-words`. Ada di `fix/t08-t10-review-antigravity`. |
| 2026-12-07 | Product owner | T16 + C17 disetujui dan di-merge ke `main`. |
| 2026-12-07 | Product owner | T31 disetujui: "Daftar lewat WhatsApp", nomornya diisi di menu Pengaturan admin; termasuk tabel `pengaturan_platform`. |
| 2026-12-08 | Product owner | T31 disetujui dan di-merge ke `main`, termasuk migrasi `0007`. |
| 2026-12-08 | Claude | T31 menyentuh file bersama: `packages/shared/src/api.ts`, `lib/api/endpoints.ts`, `docs/openapi.json`; komponen baru `components/support/support-contact.tsx`; `whatsAppUrl` menerima pesan awal. Migrasi `0007`. |
| 2026-12-08 | Product owner | T19 + C17 direview Claude Code, temuan wajib/saran diperbaiki, lalu di-merge ke `main`. |
| 2026-12-08 | Claude | T14 menyentuh file bersama: bagian pengaturan toko di `packages/shared/src/api.ts` dan `docs/openapi.json`; `order-board.tsx` mendapat banner panduan (juga disentuh T23). |
| 2026-12-08 | Product owner | T23 dan T14 disetujui dan di-merge ke `main`. |
| 2026-12-08 | Product owner | T25 🔒 disetujui untuk dikerjakan. |
| 2026-12-08 | Claude | T25: `routes/expenses.ts` kini mengekspor `offsetFrom` dan `withinRange`; `docs/api.md` diperbarui. Tanpa migrasi dan tanpa perubahan `packages/shared`. |
| 2026-12-08 | Product owner | T25 disetujui dan di-merge ke `main`. T26 siap dikerjakan. |
| 2026-12-08 | Product owner | T26 direview Claude Code, seluruh temuan wajib dan saran diperbaiki, lalu di-merge ke `main`. T27 siap dikerjakan. |
| 2026-12-08 | Product owner | T27 di-merge. T28 disetujui: CSP, Semgrep, tinjauan OWASP; TOTP admin menunggu persetujuan rancangan. |
| 2026-12-08 | Product owner | T28 CSP, Semgrep, dan tinjauan OWASP disetujui dan di-merge. Rancangan TOTP admin disetujui, termasuk migrasi `0008`. |
| 2026-12-08 | Product owner | TOTP admin disetujui dan di-merge ke `main` (migrasi `0008`, env `TOTP_ENCRYPTION_KEY`). T28 selesai. |
| 2026-12-08 | Product owner | Perbaikan temuan OWASP disetujui dan di-merge (migrasi `0009`, cookie `__Host-`, worker butuh `DATABASE_URL`). Deploy tanpa Docker di server sendiri, `bakulanku.bolinggo.org`, backup dan foto di `/srv/data`. |
| 2026-12-08 | Product owner | Berkas deploy T29 (`deploy/`) disetujui dan di-merge. Pemasangan dan pemeriksaan di server belum dilakukan. |

## 6. Pertanyaan terbuka untuk product owner

- T11: teks kebijakan privasi/syarat masih draf, perlu disetujui.
- ~~`main` belum di-push.~~ Terverifikasi 8 Des 2026: `main` = `origin/main` (`286bf46`).
- Landing menyebut QRIS, bon, dan laporan laba rugi yang belum ada di fase 1: ditandai "segera"?
- Web memakai "Anda", pesan WhatsApp memakai "kamu": diseragamkan ke yang mana?

## 7. Fokus lanjutan setelah snapshot 8 Desember 2026

Baca `docs/README-AGENT.md`, `docs/AI-TEAM-OPERATING-MODEL.md`, `docs/UI-UX-REMEDIATION-PLAN.md`, `docs/ANDROID-DELIVERY-STRATEGY.md`, dan `docs/AGENT-PROMPTS.md` sebelum membuat task lanjutan.

| ID baru | Fokus | Pemilik awal | Status |
|---|---|---|---|
| UIR-00 | Audit baseline UI/UX seluruh halaman yang benar-benar ada di repo | BK-ORCH + Antigravity | Laporan selesai 8 Des 2026 (`docs/audit/UI-UX-BASELINE.md`) |
| AND-00 | Technical spike Web/Next.js + Capacitor / opsi mobile terpisah | BK-ORCH + Antigravity | Inventaris selesai; PO memilih opsi C (PWA online-first); POC tidak dibuat |
| SEC-00 | Rekonsiliasi temuan security lama, celah CR-01, konfigurasi server dan kebutuhan T30 | BK-SEC + product owner | Laporan selesai (tahap baca kode); celah CR-01 sudah ditutup; server dan T30 belum |

**Peringatan status:** tabel tugas di atas merupakan catatan saat ZIP dibuat, bukan status Git langsung. Sebelum melanjutkan, periksa `git status`, branch, commit `main`, PR, CI, dan migrasi terkini. T30 masih tercatat belum dikerjakan; T29 menyatakan instalasi nyata di server belum diverifikasi. Jangan menyebut aplikasi siap produksi hanya karena `pnpm check` lokal pernah lulus.

## 8. Hasil audit baseline (8 Desember 2026, read-only, tanpa commit)

Laporan: `docs/audit/{BASELINE,UI-UX-BASELINE,SECURITY-BASELINE,ANDROID-FEASIBILITY,WORK-BREAKDOWN}.md`; metrik: `docs/audit/ui/UIR-00/metrics.json`; screenshot diarsipkan di luar Git (lokasi + SHA-256 di `docs/audit/UI-UX-BASELINE.md`). Status UIR-00, AND-00 (tahap inventaris), SEC-00 (tahap baca kode): **laporan selesai, menunggu persetujuan product owner**. Tidak ada task implementasi dimulai.

Fakta terverifikasi pada `286bf46`:
- `main` = `origin/main`. Catatan "`main` belum di-push" di §3 dan §6 sudah usang.
- Lulus: lint, build web, typecheck web (dijalankan terpisah), tes api 417, db 219, shared 379, web 213, worker 14, wa 20, payments 9, e2e 130, e2e-full 6, `pnpm audit --prod`.
- **`pnpm check` utuh gagal** pada run paralel (typecheck web berbalapan dengan build; satu tes CLI admin timeout). Lihat BL-01, BL-02.
- Placeholder "sedang disiapkan": pembeli (beranda, pesanan, bon, akun), kasir. (Koordinator dihapus 25 Des 2026.)
- Kartu harga menyebut QRIS, laporan untung rugi, bon, kulakan, opname, ekspor Excel yang belum ada, tanpa label "segera".
- Celah CR-01 (baris pesanan tanpa `produk_id`) sudah ditutup di migrasi `0005`.
- 53 layar × 5 viewport: 0 overflow, 0 target < 48 px, 0 pelanggaran axe @360.
- Tidak terverifikasi: status CI GitHub, Semgrep, pemasangan di server (T29), pentest (T30), perangkat Android, service worker offline.
- Mockup Artifact dapat dibuka (26 artboard).

## 9. Keputusan Product Owner pasca-audit (8 Desember 2026)

Sumber: `docs/PRODUCT OWNER DECISION — BAKULANKU.md`. Rencana: `docs/plan.md` bagian H dan `docs/audit/WORK-BREAKDOWN.md`. **Status: dokumen diperbarui; implementasi belum dimulai, menunggu persetujuan implementasi PO.** Tidak ada commit, merge, atau penghapusan branch/worktree dilakukan.

| Tanggal | Keputusan |
|---|---|
| 2026-12-08 | Android: opsi C, PWA online-first untuk pilot; tanpa static export, tanpa `apps/mobile`; TWA hanya bila Play Store diperlukan; native fase berikutnya. Transaksi offline tidak boleh diklaim. |
| 2026-12-08 | Prioritas: P0 W-01/W-02/W-03; P1 W-04, W-05, W-06, W-07, W-10, W-11a, W-16, W-17, W-19; P2/ditunda W-11b, W-12, W-13, W-14, W-15, W-18. W-08 (QRIS) dan W-09 (Koordinator) tidak diprioritaskan tetapi tetap di roadmap dengan syarat keamanannya. |
| 2026-12-08 | Landing: fitur belum ada masuk "Dalam Pengembangan", tanpa tanggal rilis tanpa persetujuan PO. Placeholder disembunyikan dari navigasi; deep link yang berfungsi tidak rusak. Urutan admin: verifikasi, toko & pengguna, audit log, dashboard, paket & tagihan. Koordinator ditunda. |
| 2026-12-08 | Desain: teks sekunder `#5A4632`; sidebar + tabel admin desktop; mockup tetap referensi; design system tidak diganti tanpa dokumen + persetujuan. |
| 2026-12-08 | Session: admin 15 mnt/8 jam; pemilik 30 mnt/7 hari; karyawan/kasir 15 mnt/12 jam; pembeli maks 30 hari; aksi sensitif autentikasi ulang; PR session/auth tersendiri + review keamanan. |
| 2026-12-08 | Keamanan/deploy: T29 tidak selesai hanya karena berkas ada; T30 wajib sebelum pilot; syarat 1–7 pada keputusan G. |
| 2026-12-08 | Git: tidak ada penghapusan otomatis; inventaris dibuat di `docs/audit/GIT-INVENTORY.md`; dokumentasi baru lewat PR kecil terpisah; tanpa `.env`/ZIP. |

Peringatan pembagian kerja: `feature/ui-styling-polish` menyentuh `app/page.tsx`, `bottom-nav*.tsx`, `ui/card.tsx` (berpotongan dengan W-01, W-05, W-06). Jangan dijadikan dasar task; W-01 dan W-05 mulai dari `main`. Detail di WORK-BREAKDOWN §4 dan §6.

### Pertanyaan terbuka untuk PO (dari perencanaan ini)
1. Screenshot audit (265 PNG, ±21 MB) masuk Git atau diarsip di luar repo?
2. Nasib `feature/ui-styling-polish`, `feature/t27-e2e-pembeli`, `review/cabang-antigravity` (W-15).
3. `apps/web/AGENTS.md` (tidak terlacak) dan `BakulanKu.zip`: dibiarkan di luar Git (disarankan) atau dihapus manual oleh PO.
4. Konfirmasi pembuatan `docs/WORK-BREAKDOWN.md`: dokumen tunggal tetap `docs/audit/WORK-BREAKDOWN.md` (tidak diduplikasi).
5. Web memakai "Anda", pesan WA memakai "kamu": diseragamkan ke yang mana? (belum diputuskan)
6. T11: teks kebijakan privasi/syarat masih draf; teks QRIS di bantuan/syarat perlu disetujui bersamaan dengan W-01.


## 10. Status Gelombang 0 dan 1 (8 Desember 2026)

Persetujuan PO: hanya Gelombang 0, Gelombang 1, dan audit/integrasi tiga cabang lama. Gelombang 2 menunggu review PO.

| Task | Branch | Status | Bukti |
|---|---|---|---|
| Gelombang 0 (tiga PR dokumen) | – | Sudah di `main` lewat commit `f3aabd8`; tiga PR terpisah tidak diperlukan lagi | `git ls-tree main docs/audit`; CLAUDE.md/AGENTS.md sama dengan `docs/ops-rules` |
| W-01 klaim fitur dan QRIS | `feature/w01-landing-claims` (2f0e643) | Siap review | unit web 218, e2e landing+info 30, lint, typecheck, build lulus; review baca-saja Antigravity: 2 temuan wajib + 3 saran diperbaiki |
| W-04 Turbo deterministik | `chore/w04-turbo-deterministic` (5976f1f) | Siap review | `build` bergantung pada `typecheck`; `pnpm check` lulus 3 kali berturut-turut (17/17 task) |
| W-17a rancangan session | `docs/w17a-session-policy` (86b3b3a) | Siap review PO | `docs/audit/SESSION-POLICY.md`, tanpa kode; 4 pertanyaan untuk PO |
| W-21 t27-e2e-pembeli | `integ/t27-e2e-pembeli` | Siap PR | satu konflik `docs/handoff.md` diselesaikan manual; e2e `alur-pembeli` 3/3 lulus (headed), lint, typecheck lulus |
| W-21 review/cabang-antigravity | – | Tidak perlu di-merge | selisih non-dokumen terhadap `main` identik dengan t27 + ui-styling-polish; dua commit "tmp" tanpa isi unik |
| W-21 ui-styling-polish | – | Menunggu W-01, W-05, UIR-01 | tumpang tindih `page.tsx` dengan W-01 |
| W-20 sapaan "Anda" | `chore/w20-anda-wording` (PR #11) | Siap review | pesan WA dan error izin tidak lagi memakai "kamu"; tes pesan 13 lulus, lint lulus |
| W-05 menu belum berfungsi | `feature/w05-hide-unfinished-nav` (PR #15) | Siap review | unit web 213, e2e web 140 (headed), lint/typecheck/build lulus |
| UIR-01 design system | `docs/uir01-design-review` (PR #16) | Siap review PO | rekomendasi integrasi `ui-styling-polish` bertahap, bukan merge utuh |
| W-07a kontrak admin toko/pengguna | `feature/w07a-admin-stores-contract` (PR #17) | Siap review | 4 endpoint baca-saja; tes API 430 lulus; handler dan web menunggu kontrak beku |
| Abaikan `apps/web/AGENTS.md` | `chore/ignore-next-agents-md` (PR #14) | Siap review | berkas dibuat ulang oleh `next build` |
| W-02 staging | – | PO; daftar periksa di `docs/audit/staging/CHECKLIST.md` | – |
| W-16 CI/Semgrep | – | PO; lembar hasil di `docs/audit/ci/CI-VERIFICATION.md` | – |

Penyimpangan: delegasi W-01 ke `agy` gagal dua kali (izin perintah ditolak otomatis), jadi W-01 dikerjakan Claude Code dan Antigravity hanya mereview. Pengujian web berikutnya memakai browser terlihat (`--headed`) atas permintaan PO. Screenshot sebelum/sesudah W-01 ada di `~/BakulanKu-archive/pr-assets/W-01/` (di luar Git).

**Temuan CI (8 Desember 2026):** keenam PR (#8 sampai #13) gagal di job `check` dan `semgrep` dalam 2 sampai 3 detik dengan pesan *"The job was not started because your account is locked due to a billing issue."* Job tidak pernah berjalan, jadi W-16 belum lulus dan PR belum punya bukti CI. Perlu tindakan PO di pengaturan penagihan GitHub, lalu jalankan ulang job.

Catatan teknis: dari mesin ini koneksi IPv6 ke GitHub sering direset; `git push --ipv4` dan `curl -4` bekerja. Gelombang 2 dimulai atas persetujuan PO setelah laporan Gelombang 0/1 ("kerjakan semua kecuali CI GitHub").

**Keputusan PO 8 Desember 2026 (sesudah laporan Gelombang 0/1):** (1) `ui-styling-polish` diintegrasikan bertahap sesuai UIR-01 §4, perubahan Card sebagai PR desain tersendiri, dimulai setelah W-01 dan W-05 di-merge; (2) W-07a: nomor HP tetap disamarkan di halaman detail, pembukaan detail toko/pengguna dicatat di `audit_log` tanpa data pribadi; (3) sapaan "Anda" di semua kanal (W-20).

**Pembaruan akhir (8 Desember 2026):** PR #8, #9, #10, #11, #12, #14, #15, #16, #17, #18, #19, dan #20 sudah di-merge. CI GitHub dihapus atas keputusan PO (PR #19): gerbang lokal `scripts/check-local.sh` menggantikannya, dan Semgrep dilepas dari gerbang pilot. #17 meninggalkan satu tes web merah di `main` sampai #20 (entri endpoint web) masuk. Tabel di atas menyebut status per task saat dibuat; status terkini ada di GitHub.

## 11. Status Gelombang 2 dan sesudahnya (9 Desember 2026)

Semua PR di bawah sudah di-merge ke `main`, masing-masing setelah review baca-saja Antigravity dan perbaikan temuannya. Lihat [plan.md](plan.md) bagian H untuk status per task.

| PR | Isi | Bukti |
|---|---|---|
| #21 | W-07a handler: `GET /v1/admin/stores`, `/v1/admin/stores/:targetStoreId`, `/v1/admin/users`, `/v1/admin/users/:userId` (baca-saja; nomor HP disamarkan; pembukaan detail dicatat di `audit_log` tanpa data pribadi) | tes API 458 lulus; `productCount` hanya produk yang tampil di katalog publik (RLS `produk` tidak memberi admin akses lain); kode 404 toko `toko_tidak_terdaftar` |
| #22 | W-06: sidebar dan tabel antrean admin dari 1024px | e2e `admin-layar` 15 tes (360/390/768/1024/1365), axe 0, target 48px |
| #23 | W-07a UI: `/admin/toko`, `/admin/pengguna` beserta detail | e2e admin 37 lulus; tinjauan ulang Antigravity: aman |
| #24 | tes LCP landing memakai browser headless sendiri (jendela tertutup dilaporkan `NaN`) | LCP 1,5 detik pada 3G cepat |
| #25 | catatan gerbang lokal untuk `268bc38` | satu berkas docs |
| #26, #27 | integrasi `ui-styling-polish` tahap 1 (toko pembeli, kartu produk, status pesanan, papan pesanan) dan tahap 2 (tab aktif menu bawah) | e2e web 169 dan 170 lulus (headed) |
| #28 | tahap 3: desain ulang halaman awal dari commit lokal PO `0e05b41`, blok "Dalam Pengembangan" dikembalikan | e2e web 173 lulus, LCP 1,9 detik di bawah beban penuh; review: satu temuan wajib (target 48px header) diperbaiki |

| #29, #30 | dokumen plan dan handoff; catatan gerbang lokal untuk `b2f00b2` (gerbang lulus penuh pada `main` saat itu) | dua PR docs |
| #31 | UIR-01 tahap 4: Card dengan bayangan dan sudut lebih besar, token `surface` dan `shadow-card` | tes kontras dan `cn`; tangkapan layar sebelum dan sesudah |
| #32–#34 | W-07b: kontrak, handler (`GET /v1/admin/audit`, saring kategori, hasil, toko, tanggal WIB; tanpa `detail`, alasan entri keuangan tidak ditampilkan), dan UI `/admin/audit` | tes API 19 baru; e2e admin lulus |
| #35–#37 | W-07c: kontrak, handler (`GET /v1/admin/summary`, hanya hitungan; hari menurut WIB), dan UI `/admin/ringkasan` | tes API 19 baru, e2e 6 baru |
| #38–#40 | W-07e: akses bantuan ke satu toko (tiket, alasan, 1 sampai 8 jam, kode authenticator segar) dan jumlah pesanan hari ini per status; audit untuk pembukaan, pembacaan, dan penolakan | tes API 22 baru (juga diuji dengan merusak handler), e2e 11 baru; e2e web 199 lulus |

**Catatan penomoran:** pekerjaan akses bantuan sempat berlabel W-18 pada commit dan isi PR #38 sampai #40; W-18 di rencana adalah "tinjau rate limit rute publik". Nomor yang benar adalah **W-07e**. Judul PR sudah dikoreksi, commit lama tidak diubah.

**Keputusan PO 9 Des 2026 (W-07c/e):** "pesanan hari ini" seluruh platform tidak ditampilkan karena RLS tidak mengizinkan admin membaca pesanan tanpa `akses_support` dan fungsi agregat butuh perubahan skema; sebagai gantinya jumlah per status satu toko lewat akses bantuan. Fungsi agregat platform-wide ditunda sampai ada pedagang nyata.

**W-17b sampai e (9 Des 2026, disetujui PO "bisa dikerjakan semua"):** #43 migrasi session, #44 idle/maks per peran, #45 teks privasi per peran (tes web sempat merah di `main` akibat #44, ditemukan dan diperbaiki sendiri), #46 kontrak, #47 handler dan guard, #48 dialog web untuk autentikasi ulang aksi sensitif (kode WhatsApp ke nomor sendiri, jendela 5 menit per sesi, hanya pemilik), #49 pesan dan sheet saat sesi berakhir. Semua lewat review Antigravity ("siap merge", tanpa temuan wajib).
- Sesi lama admin/pemilik/karyawan tidak berlaku lagi sejak #44 (harus masuk ulang); disebut di PR #44.
- **Syarat untuk rute yang belum ada:** saat rute ganti rekening dan ganti nomor HP dibuat, rute itu harus (a) memakai izin sensitif agar kena `reauth_required`, dan (b) mencabut sesi lain (rekening: semua kecuali yang aktif; nomor HP: semua). Rute itu belum ada di kontrak, jadi belum ada yang dicabut.
  - **Catatan 15 Des 2026:** `PUT .../bank-account` sudah dibuat (izin `rekening.ubah`, autentikasi ulang, mencabut semua sesi lain, diaudit) — syarat (a) dan (b) di atas sudah terpenuhi untuk rekening. Ganti nomor HP login masih belum ada fiturnya sama sekali (tidak ada di PRD, tidak diminta); syaratnya tetap berlaku bila kelak dibuat, tapi ini bukan pekerjaan W-17 yang tertunda.
- **Keputusan PO 9 Des 2026:** semua `stock-adjustments` memang meminta kode (izin `stok.opname`, tetap seperti sekarang); `koordinator_pasar` tidak diberi kebijakan sesi tersendiri (peran itu belum dipakai; bila kelak ada, diperlakukan seperti pembeli sampai PO memutuskan lain); migrasi `sesi.kebijakan` NOT NULL disetujui dan dikerjakan sebagai migrasi 0013 (sesi tanpa kebijakan diakhiri, penggunanya masuk lagi).
- **Gerbang lokal pada `8057cae` (9 Des 2026): semua langkah lulus** (`docs/audit/ci/local-runs/8057cae3b91c.md`). Dua percobaan sebelumnya gagal dan diperbaiki: tes CLI admin melewati 20 detik saat paket diuji paralel (#51), dan e2e penuh membatalkan pengeluaran tanpa konfirmasi, regresi nyata dari #47 yang tidak tertangkap karena e2e penuh tidak saya jalankan di #47/#48 (#52, kini memakai kode WhatsApp asli lewat worker).
- Tindak lanjut tes: e2e untuk dialog konfirmasi pada kasus serentak, 429, dan galat jaringan.

**W-07d tahap 1 (9 Des 2026, rancangan dan migrasi tahap 1 disetujui PO; `docs/audit/W-07D-DESIGN.md`):** #55 kontrak, #56 handler dan migrasi 0011 (grant UPDATE empat kolom `langganan` dan policy khusus admin), #57 UI. Admin melihat paket, paket yang berlaku, dan 24 tagihan terbaru di detail toko, dan mengubah paket manual dengan tiket dan alasan (diaudit dalam satu transaksi, penolakan juga dicatat). Tagihan tetap hanya baca. Temuan review yang dipakai: tanggal uji coba/masa berlaku dari jenis paket lain dibersihkan otomatis saat ganti paket (uji coba lama bisa hidup lagi setelah penurunan). Baris audit memuat `toko_id`, jadi pemilik toko ikut melihat alasan dan tiket (UI sudah memperingatkan admin).
- Gerbang lokal penuh lulus di commit 2c9f83f (sesudah W-07d tahap 2): `docs/audit/ci/local-runs/2c9f83fb8b69.md`.
- **W-07d tahap 2 selesai (9 Des 2026, migrasi 0012 disetujui PO):** paket berbayar yang `periode_berakhir`-nya lewat 10 hari dihitung Pemula (uji coba yang berjalan tetap mengangkat ke Pedagang). #59 shared (`effectivePlan`, `PLAN_GRACE_DAYS`, `graceEndsAt`) dan `/me.periodEndsAt`; #60 migrasi 0012 (mengganti `toko_bisa_terima_pesanan`, masa tenggang ditulis `240 hours` agar tidak mengikuti zona waktu sesi) dengan tes silang TS/SQL 76 kasus; #61 guard, `/me`, tampilan admin, `requireFeature` dan batas produk memakai jam layanan; #62 web (`merchantAccess`, label panel admin "masa berlaku habis"). Baris "Paket" di ringkasan detail toko sudah memakai paket yang berlaku (#65 kontrak `adminStore.effectivePlan` dan `periodEndsAt`, #66 web). Tindak lanjut kecil: daftar toko dan ringkasan admin masih memakai paket tersimpan (filter paket mengikuti paket tersimpan; mengubahnya perlu keputusan arti filter); tidak ada pekerjaan terjadwal yang menurunkan paket (aturan dihitung saat dipakai).
- Tahap 3: rancangan di `docs/audit/W-07D-STAGE3-DESIGN.md`; keputusan PO 9 Des 2026 sudah masuk (role worker disetujui, fallback ke sesi platform, WA per lapak di semua paket, pengingat hanya tautan, harga diatur admin termasuk gratis). Urutan: 3a (rekening lapak) dan 3x-0 (role worker) dulu, lalu 3b, 3c; migrasi A, B, C butuh persetujuan PO satu per satu.
- Tahap 3 progres: 3a selesai (kontrak #73, handler #75, web #76: rekening lapak tersamar, ketik ulang untuk ubah, kode WhatsApp, sesi lain keluar). 3x-0 selesai (#77: login `bakulanku_worker` + grup `bakulanku_worker_fn`, user OS terpisah; server lama jalankan `deploy/add-worker-role.sh` sekali sebelum migrasi worker; belum dideploy). Berikutnya 3b-1 (kontrak rekening platform, harga paket, tagihan), lalu 3b-2 dengan migrasi A yang menunggu persetujuan PO.
- Tahap 3b-1 (kontrak #78) dan 3b-2 (handler + migrasi A `0014`, #79) selesai dan digabung: harga paket, rekening platform, tagihan manual, halaman tagihan pemilik (`langganan.kelola`). Migrasi belum dijalankan di server mana pun. Berikutnya 3b-3 (web admin dan pedagang, rapikan klaim "gratis 2 bulan"), lalu 3b-4 (pengingat WA, migrasi B menunggu persetujuan PO). Catatan terbuka untuk PO: ubah rekening platform belum minta kode TOTP baru.
- Tahap 3b-3 selesai (admin #80: terbit, tandai lunas, batal, harga, rekening platform; pedagang #81: bagian Langganan di Lainnya; klaim "gratis 2 bulan" dihapus). Berikutnya 3b-4 (pengingat WA h1 dan h5, migrasi B menunggu persetujuan PO, butuh 3x-0 yang sudah ada), lalu 3c (WA per lapak, migrasi C).

**Yang belum:**
- W-09 (ditahan), W-08 (ditahan).
- Indeks opsional (migrasi, butuh persetujuan PO): `audit_log (hasil, waktu)` untuk ringkasan dan penyaringan audit, dan `pesanan (toko_id, dibuat_pada, status)` untuk hitungan pesanan hari ini.
- Pilot nyata: staging (W-02) dan `restore-test`, hasil `scripts/check-local.sh` pada `main` terbaru, pentest independen (W-03/T30), persetujuan PO.
- Kelas `bg-surface` sudah dipetakan lewat token (#31).
- UI admin diuji dengan API tiruan; belum ada e2e penuh (API, database, worker asli) untuk halaman admin.

**Git lokal PO:** commit lokal `0e05b41 "landing page"` disimpan di branch `backup/landing-page-0e05b41`, dan `main` lokal disamakan dengan `origin/main` atas persetujuan PO. Tidak ada branch atau worktree yang dihapus; pembersihan menunggu persetujuan PO (W-15).

Catatan kerja: e2e web dijalankan dengan browser terlihat (`--headed`) kecuali tes LCP; PR dibuat lewat `curl -4` karena `gh pr create` gagal lewat IPv6.
- Tahap 3b-4 selesai (#82, migrasi B `0015` disetujui PO): tabel `pengingat_tagihan` tanpa grant, fungsi `tagihan_perlu_diingatkan` dan `tandai_pengingat` hanya untuk `bakulanku_worker_fn`, tugas worker `ingatkan_tagihan` 09.00 WIB (h1 hari 1-4, h5 hari 5-9 sesudah jatuh tempo, zona waktu toko, kunci idempotensi `tagihan-{id}-{jenis}`, pesan hanya tautan Langganan). Worker butuh `PUBLIC_WEB_URL` (sudah ada di app.env). Migrasi 0014 dan 0015 belum dijalankan di server mana pun; di server lama jalankan `deploy/add-worker-role.sh` dulu. Berikutnya 3c (WA per lapak, migrasi C butuh persetujuan PO). Gerbang lokal `check-local.sh --record` perlu diulang.
- Tahap 3c-1 selesai (#83, kontrak): `GET/PUT/DELETE /wa-settings` dan `POST /wa-settings/test` (202), izin baru `wa.ubah` (pemilik saja, sensitif, audit kategori `pengaturan`, disetujui PO). Migrasi C disetujui PO (9-10 Des 2026), ditulis di 3c-2. Catatan untuk handler: batasi laju uji kirim per toko, bukan hanya per IP. Berikutnya 3c-2 (handler, migrasi C `0016`, penyegelan hibrida).
- Tahap 3c-2 selesai (#84, migrasi C `0016` disetujui PO): tabel `pengaturan_wa_toko` (grant per kolom, trigger status), fungsi worker `wa_toko_untuk_kirim` dan `wa_toko_tandai(toko, status, diubah_pada)`, penyegelan hibrida di `packages/db/src/sealed-key.ts`, handler `GET/PUT/DELETE /wa-settings`. API butuh `WA_SEAL_PUBLIC_KEY` dan `WA_SEAL_KEY_VERSION` (kosong = 503); pasangan kunci dibuat dengan `node scripts/wa-seal-keygen.mjs`, kunci privat (`WA_SEAL_PRIVATE_KEYS`) hanya di `worker.env`. Berikutnya 3c-3 (worker: pengirim per lapak, job uji, `https` wajib, deploy `setup.sh` untuk kunci), lalu 3c-4 (rute test dan web), 3c-5 (privasi). Migrasi 0014-0016 belum dijalankan di server mana pun.
- Tahap 3c-3 selesai (#85): worker memakai sesi WhatsApp lapak (`store-sender.ts`) untuk pesan ber-`storeId` bila status `terhubung`; selain itu sesi platform. Hanya 401 dan 403 dari WAZAP menandai `gagal`, dan pesan tidak dialihkan ke platform. Job uji `wa-uji` (`jobs/wa-test.ts`) menunggu rute `POST /wa-settings/test` (3c-4). `WA_WAZAP_URL` wajib https di production. Kunci penyegel: `setup.sh` membuatnya untuk server baru, `deploy/add-wa-seal-keys.sh` untuk server lama (urutan di server lama: add-worker-role.sh, add-wa-seal-keys.sh, update.sh). Format `WA_SEAL_PUBLIC_KEY` dan `WA_SEAL_PRIVATE_KEYS` = base64 dari PEM. Berikutnya 3c-4 (rute test + antrean + web pengaturan WA lapak, tes BullMQ untuk antrean uji, batas laju per toko), lalu 3c-5 (privasi dan `facts.ts`).
- Tahap 3c-4 selesai (#86): `POST /wa-settings/test` (202, antrean `wa-uji`, nomor tujuan dari pemilik, satu uji per menit per toko lewat Redis, 409 bila sesi belum dipasang) dan bagian "WhatsApp lapak" di Lainnya (pasang, ganti, uji, lepas; status jujur; kunci tidak pernah tampil). Berikutnya 3c-5 (kebijakan privasi dan `facts.ts`: akun WAZAP milik lapak, pengendali dan pemroses, lokasi server WAZAP masih belum dikonfirmasi) dan gerbang lokal `check-local.sh --record`. Menunggu PO: jawaban TOTP untuk ubah rekening platform; 3d rekening ke pembeli (ditunda).
- Gerbang lokal `check-local.sh --record` lulus penuh di a0aaa14 (pnpm-check, audit, e2e 360px, e2e penuh; laporan `docs/audit/ci/local-runs/a0aaa1429c1c.md`). Catatan: e2e penuh sempat gagal sejak 3c-3 karena worker di stack e2e memakai login API; diperbaiki di #87. Pemasangan server kosong: `deploy/bootstrap.sh` (#88), belum dijalankan di server mana pun. Lokasi server WAZAP `wazap.bolinggo.org` diketahui, negara dan pengelolanya belum dikonfirmasi PO (menahan 3c-5).
- Tahap 3c-5 selesai: kebijakan privasi memuat lokasi server WAZAP (dikonfirmasi PO 10 Des 2026: satu komputer server dengan BakulanKu, di Indonesia) dan sesi WhatsApp milik lapak (kunci terenkripsi, dibuka hanya saat mengirim). `controllerRole` dan `crossBorderTransfer` tetap menunggu penasihat hukum. Seluruh tahap 3c selesai.
- W-14 selesai: tes CLI admin yang memulai satu proses tsx diberi batas waktu 90 detik (sebelumnya gagal acak saat gerbang lokal berjalan paralel). W-18 selesai sebagai tinjauan baca-saja: `docs/audit/RATE-LIMIT-REVIEW.md` (batas rute publik cukup; satu saran batas pesanan per toko menunggu keputusan PO).
- Login admin tersendiri (usul PO 10 Des 2026, domain sama, tautan beda): `/admin/masuk`, hanya web, tanpa perubahan API/sesi; `/admin` yang belum masuk diarahkan ke sana, `next` hanya boleh di bawah `/admin`, tidak ditautkan dari situs publik, noindex. Subdomain admin terpisah (cookie dan Cloudflare Access) tetap pilihan lanjutan setelah staging.
- Keputusan PO 10 Des 2026: mengubah rekening platform wajib kode authenticator (TOTP) yang baru, selain sesi admin. `PUT /v1/admin/platform/bank-account` kini menerima `totpCode`; kode dicek terhadap kunci admin itu, hanya berlaku sekali (langkah terakhir hanya maju), dibatasi seperti login (5 salah lalu kunci 15 menit), penolakan tercatat di `audit_log` tanpa kode dan tanpa nomor rekening. Form admin menambah kolom kode dan mengosongkannya setelah tiap percobaan. Kontrak berubah (`docs/openapi.json`).
- Fitur karyawan, tahap 2 (API): `GET/POST/PATCH/DELETE /v1/merchant/stores/:storeId/staff` (`routes/staff.ts`), tanpa perubahan skema. Hanya pemilik; tambah/ubah/cabut butuh kode WhatsApp segar dan diaudit (`karyawan.ditambah`, `karyawan.izin_diubah`, `karyawan.dicabut`, tanpa nomor); daftar hanya baca (`toko.pengaturan`). Batas jumlah dari paket (`limitsFor`), dijaga dengan kunci baris toko; admin platform, pemilik, dan karyawan yang sudah ada ditolak dengan pesan yang sama. Cabut menghapus keanggotaan toko itu saja. Tahap 3 (web, layar di Lainnya) berikutnya; "Akun karyawan" baru keluar dari daftar Dalam Pengembangan setelah web selesai.
- Karyawan API digabung (PR #98), setelah review: batas 10 penambahan/jam/toko, jawaban POST memakai nama yang diketik pemilik. Sisa: daftar menampilkan nama akun lama setelah ditambahkan; perlu nama tampilan per toko (skema, menunggu PO). Data contoh dev (`pnpm db:seed`) digabung terpisah. Berikutnya: tahap 3 karyawan (layar web).
- Fitur karyawan, tahap 3 (web): bagian "Karyawan" di Lainnya (`settings/staff.tsx`, `lib/store/staff.ts`): daftar, tambah (nama, nomor, tiga izin), atur izin, cabut dengan konfirmasi; paket Pemula melihat ajakan naik paket. "Akun karyawan" keluar dari Dalam Pengembangan; bantuan, syarat, privasi, dan daftar paket (1 / hingga 5 karyawan) diperbarui. Tes: unit 7, e2e 4. Fitur 1 selesai bila PR ini digabung; sisa: nama tampilan per toko (skema, menunggu PO).
- Fitur 1 (karyawan) selesai dan digabung: kontrak #97, API #98, web (layar Lainnya, teks bantuan/syarat/privasi/paket). Sisa kecil: nama tampilan per toko (skema, menunggu PO). Berikutnya fitur 2: laporan uang masuk dan keluar (tanpa skema).
- Fitur 2a: laporan uang masuk dan keluar per periode (`GET .../cash/report`, layar `/pedagang/kas/laporan`, tautan "Laporan bulanan" di Kas). Paket Pedagang ke atas (`profit_report`), izin `kas.lihat_laporan` (pemilik). Maks 366 hari, koreksi mengurangi sisi yang dikoreksi. "Laporan untung rugi" tetap di Dalam Pengembangan sampai HPP (fitur 4). Catatan untuk PO: fitur `profit_report` dipakai untuk laporan kas ini; bila laporan kas harus ada di Pemula, ganti ke `cashbook`.
- Fitur 3 (ekspor Excel): `GET .../cash/export` (Juragan, `excel_export`, `kas.lihat_laporan`, 10 per 10 menit per IP), berkas .xlsx dibuat tanpa dependensi baru (`apps/api/src/xlsx.ts`, diuji dibuka di LibreOffice), lima lembar: ringkasan, per hari, cara bayar, jenis pengeluaran, buku kas. Tanpa nama, nomor HP, nomor pesanan, atau catatan bebas. Maks 20.000 catatan. Tombol "Unduh Excel" di layar Laporan kas. Kontrak mendukung jawaban berkas (`success.file`). "Ekspor laporan ke Excel" keluar dari Dalam Pengembangan (hanya laporan kas; untung rugi menunggu fitur 4).
- Fitur 4, langkah 1 (skema, disetujui PO 10 Des 2026): migrasi `0017_kulakan_hpp_opname.sql`: tabel `pemasok`, `kulakan`, `item_kulakan`, `stok_opname`, `baris_opname`, kolom `anggota_toko.nama_tampilan` (nama karyawan yang diketik pemilik; menutup sisa kebocoran nama akun), unik `(id, toko_id)` dan FK opname pada `stok_mutasi`. RLS di semua tabel baru, tanpa DELETE, kulakan harus cocok jumlahnya saat commit (trigger tertunda), opname selesai tidak bisa diubah. **Belum dijalankan di server** (bersama 0014 sampai 0016). Keputusan PO: kulakan boleh tanpa pemasok; karyawan boleh mencatat kulakan; barang masuk tanpa harga tidak dipertahankan di UI (masuk lewat kulakan, jumlah dan harga dihitung otomatis); laporan kas harus ada juga di Pemula (belum diubah).

## Fitur 4 langkah 2: API kulakan (PR #105, 10 Des 2026)
- Kontrak dan API: pemasok (daftar, tambah, ubah/nonaktifkan; nomor HP disamarkan), kulakan (catat dengan Idempotency-Key, daftar, rincian, batalkan). Izin baru `kulakan.catat` (bisa diberikan ke karyawan) dan `kulakan.batalkan` (pemilik saja, sensitif, teraudit termasuk penolakan). Fitur paket `purchasing` (Pedagang ke atas).
- Kulakan: stok masuk dengan nilainya (HPP rata-rata), pengeluaran "kulakan", dan kas keluar dalam satu transaksi. Pembatalan membalik ketiganya; ditolak bila stok sudah terpakai atau kas sudah dikoreksi. Pengeluaran kulakan tidak bisa dibatalkan lewat endpoint pengeluaran.
- Keputusan PO 10 Des: laporan kas ada di semua paket (fitur `cashbook`); "barang masuk" tanpa harga akan dicabut saat layar kulakan siap.
- Berikutnya: layar web Kulakan, stok opname (API + layar), peringatan stok menipis, laporan untung rugi, cabut "masuk" dari penyesuaian stok.
- Belum dijalankan di server: migrasi 0014 sampai 0017.

## Fitur 4 langkah 3: layar web Kulakan (10 Des 2026)
- `/pedagang/kulakan`: daftar, catat (banyak barang, satuan jual, total harga per barang, pemasok opsional atau baru), rincian, batal oleh pemilik dengan alasan. Tautan di Lainnya hanya untuk yang punya `kulakan.catat`; Pemula melihat ajakan naik paket.
- Berikutnya: stok opname (API + layar), peringatan stok menipis, laporan untung rugi, cabut "masuk" tanpa harga dari penyesuaian stok. "Kulakan dan harga pokok" baru dicabut dari Dalam Pengembangan setelah semuanya selesai.

## Fitur 4 langkah 4: API stok opname (10 Des 2026)
- `GET/POST /stock-takes`, `GET /stock-takes/:id`, `PATCH .../counts`, `POST .../finish`. Hanya pemilik (`stok.opname`, sensitif, kode WA segar), paket Pedagang ke atas (`stock_opname`). Satu opname berjalan per toko. Selesai = selisih terhadap saldo saat itu dicatat sebagai mutasi `penyesuaian` ber-`opname_id` dalam satu transaksi; sesudahnya final. Penolakan tercatat di audit.
- Berikutnya: layar web opname, peringatan stok menipis, laporan untung rugi, cabut "masuk" tanpa harga.

## Fitur 4 langkah 5: layar web stok opname (10 Des 2026)
- `/pedagang/opname` (tautan di Lainnya untuk pemilik): mulai, isi hitungan (disimpan per 100 barang, sebagian berhasil tetap tampil tersimpan), konfirmasi, hasil. Layar Kulakan dan opname kini memuat semua barang (bukan hanya 100 pertama).
- Berikutnya: peringatan stok menipis, laporan untung rugi, cabut "masuk" tanpa harga; baru setelah itu cabut "Kulakan dan harga pokok", "Stok opname", "Laporan untung rugi" dari Dalam Pengembangan.

## Fitur 4 langkah 6: laporan untung rugi (10 Des 2026)
- `GET /profit/report` (izin `kas.lihat_laporan`, paket Pedagang ke atas): penjualan pesanan selesai di periode (hari menurut zona waktu toko) dikurangi modal saat diserahkan (`item_pesanan_modal`) dikurangi biaya selain kulakan (yang dibatalkan tidak dihitung). Baris tanpa modal dipisah, tidak ditebak; `complete=false` memunculkan peringatan. Layar `/pedagang/kas/untung-rugi`, lembar "Untung rugi" di Excel Juragan.
- Peringatan stok menipis sudah ada sejak sebelumnya (stok minimum + label "Stok menipis" di daftar barang, paket Pedagang ke atas); tidak perlu pekerjaan baru.
- Catatan: kasir belum punya API, jadi penjualan kasir belum masuk laporan; saat kasir dibangun harus mencatat modal juga.
- Berikutnya: cabut "barang masuk" tanpa harga dari penyesuaian stok, lalu perbarui daftar paket dan "Dalam Pengembangan".

## Fitur 4 langkah 7: barang masuk lewat Kulakan, daftar paket (10 Des 2026)
- Keputusan PO: barang masuk tidak berdiri sendiri. Di paket yang punya kulakan (Pedagang ke atas) API menolak `masuk` di `/stock-adjustments` dengan `pakai_kulakan` dan layar mengarahkan ke Kulakan. **Pemula tetap memakai "Barang masuk" tanpa harga**, karena kulakan baru mulai di Pedagang; kalau PO ingin kulakan juga di Pemula, itu perubahan paket (`purchasing` di `plans.ts`) yang perlu persetujuan.
- Stok awal saat membuat barang (`initialStock`) tetap tanpa harga, jadi modalnya belum diketahui sampai ada kulakan; laporan untung rugi menandainya.
- "Kulakan dan harga pokok", "Stok opname", "Laporan untung rugi" dipindah dari Dalam Pengembangan ke daftar paket Pedagang. Yang masih Dalam Pengembangan: QRIS di muka, bon pelanggan, lebih dari satu lapak.
- Fitur 4 selesai di kode. Belum dijalankan di server: migrasi 0014 sampai 0017.

## Fitur 5 langkah 1: skema bon pelanggan (migrasi 0018, 10 Des 2026)
- PO menyetujui rancangan (`docs/audit/RANCANGAN-BON-PELANGGAN.md`). Migrasi 0018: tabel `pelanggan` (nama unik per toko, nomor boleh kosong, batas bon opsional, saklar pengingat), `piutang` kini menunjuk `pelanggan_id` (kolom nama dan nomor di baris dibuang; tabel kosong), `pengingat_bon` (append-only, maks 3 per siklus, tanpa grant) dan dua fungsi khusus pekerja `bon_perlu_diingatkan` / `tandai_pengingat_bon`. Jeda 3 hari dan berhenti saat lunas ada di fungsi; batas 3 dan tidak ganda dijaga constraint.
- Belum dijalankan di server (bersama 0014 sampai 0017).
- Berikutnya: kontrak OpenAPI dan API (pelanggan, bon, bayar, pembalik), layar web, pengingat di pekerja, lalu cabut "Bon pelanggan dan pengingat" dari Dalam Pengembangan.

## Fitur 5 langkah 2-3: kontrak dan API bon pelanggan (10 Des 2026)
- Endpoint: daftar/tambah/ubah pelanggan, riwayat, catat bon (`/debts`, batas bon dicek dengan kunci baris pelanggan), bayar (`/payments`, uang masuk `bayar_bon` di kas dalam satu transaksi, cicilan boleh, lebih dari sisa ditolak), pembatalan (`/entries/:id/reverse`, pemilik saja lewat `kas.koreksi`, diaudit termasuk penolakan). Buku kas menolak koreksi langsung `bayar_bon` (harus lewat bon).
- Keputusan terbuka untuk PO: (1) baris kas pembayaran dicocokkan lewat waktu transaksi yang sama karena `kas` tidak punya kolom penaut; usul migrasi kecil `kas.piutang_id` (FK gabungan + unik parsial) bila PO setuju, (2) catat bon dan bayar belum memakai `Idempotency-Key` (tabel `piutang` tanpa kolom kunci); tekan dua kali bisa tercatat dua kali selama saldo/batas masih cukup. Web akan menonaktifkan tombol saat mengirim.
- Berikutnya: layar web, bon dari pesanan, pengingat WA di pekerja, lalu cabut dari Dalam Pengembangan.

## Fitur 5 langkah 4: layar web bon pelanggan (10 Des 2026)
- `/pedagang/bon` (menu Lainnya, izin `bon.lihat`, paket Pedagang): daftar pelanggan (cari, "Masih bon" / "Semua"), tambah pelanggan (nomor opsional, batas bon opsional), rincian dengan sisa bon dan riwayat, catat bon (dicek terhadap batas di layar, API tetap menegakkan), terima bayar (awal terisi penuh, boleh dicicil), saklar pengingat WA per pelanggan, dan pembatalan oleh pemilik dengan alasan. Pengiriman ganda dicegah di layar; API belum punya Idempotency-Key (lihat langkah 2-3).
- "Bon pelanggan dan pengingat" tetap di Dalam Pengembangan sampai pengingat WA dan bon dari pesanan selesai.
- Saklar pengingat WA per pelanggan sengaja belum tampil di layar (pekerjanya belum ada, aturan 16). API-nya (`remindersOn`) sudah siap; saklar dipasang di langkah pengingat.

## Fitur 5 langkah 5-6: pengingat WA bon dan pencabutan dari Dalam Pengembangan (10 Des 2026)
- Pekerja: tugas harian `ingatkan_bon` pukul 10.00 WIB. Basis data yang menentukan siapa yang jatuh tempo (`bon_perlu_diingatkan`); pesan keluar lewat sesi WA toko bila ada yang terhubung, kalau tidak lewat sesi platform (sama dengan pesan pembeli); hasil tiap percobaan dicatat, termasuk gagal (jatah terpakai, nomor rusak tidak dicoba tiap hari). Log hanya berisi jumlah dan nama kelas error.
- Web: saklar pengingat per pelanggan kembali tampil; "Bon pelanggan" masuk daftar paket Pedagang dan keluar dari Dalam Pengembangan; tes `info-content` diperbarui.
- Tes pekerja `wa-test-queue` yang goyah (log belum tertulis saat event datang) diperbaiki dengan `vi.waitFor`.
- Belum: bon dari pesanan (ambil sekarang bayar nanti) dan bon dari Kasir (Kasir belum punya API). Teks paket hanya menjanjikan catat bon manual, cicilan, dan pengingat.
- Perlu keputusan PO: CLAUDE.md aturan 16 masih menyebut bon pelanggan, QRIS, kulakan/HPP, stok opname, laporan untung rugi, ekspor Excel sebagai belum tersedia; sebagian besar sudah jadi. Usul PR dokumentasi terpisah.
- Migrasi 0014 sampai 0018 belum dijalankan di server mana pun.

## Bon: tautan kas dan kunci idempotensi (migrasi 0019, disetujui PO 10 Des 2026)
- `kas.piutang_id` (FK gabungan, unik per pembayaran, wajib untuk sumber `bayar_bon` dan hanya untuk itu) menggantikan pencocokan waktu transaksi; `piutang.idempotency_key` (unik per toko). Catat bon dan bayar kini memakai `Idempotency-Key` (ulangan dijawab sama, isi beda ditolak `kunci_dipakai`, serentak aman). Layar mengirim kunci yang tetap untuk percobaan ulang.
- Migrasi 0014 sampai 0019 belum dijalankan di server.

## Fitur 6 langkah 1: skema lebih dari satu lapak (migrasi 0020, disetujui PO 10 Des 2026)
- `toko.induk_id` (lapak tambahan menunjuk lapak utama; satu tingkat, maksimal 2 tambahan, tidak bisa diganti, dijaga trigger dengan kunci baris induk), indeks unik `anggota_karyawan_satu` (karyawan hanya di satu lapak), fungsi `paket_toko` (paket milik lapak utama, hanya untuk anggota/admin), `buat_lapak_tambahan` (pemilik lapak utama; toko, keanggotaan, kategori bawaan, audit dalam satu langkah), dan `toko_bisa_terima_pesanan` kini mengikuti paket lapak utama serta menolak pesanan di lapak tambahan yang lapak utamanya bukan Juragan ("tidur").
- Belum: kontrak/API (guard memakai `paket_toko`, izin sensitif `lapak.kelola`, status tidur menolak tulis), web (pemilih lapak), admin, cabut dari Dalam Pengembangan.
- Migrasi 0014 sampai 0020 belum dijalankan di server.

## Fitur 6 langkah 2-3: kontrak dan API lebih dari satu lapak (10 Des 2026)
- Paket tiap lapak dibaca lewat `paket_toko` (paket lapak utama) di guard dan `/me`; `/me` membawa `parentStoreId` dan `asleep`. Lapak tidur (lapak utama bukan Juragan): semua tulis ditolak `lapak_tidur` (409) di guard, baca dan ekspor tetap jalan; pesanan online ditolak oleh basis data.
- `GET/POST /stalls` (tambah: izin sensitif `lapak.kelola`, paket Juragan, hanya dari lapak utama, maksimal 3, audit termasuk penolakan, tautan dibuat dari nama bila tidak diisi). Langganan di lapak tambahan dijawab `langganan_di_lapak_utama`. Karyawan di dua lapak ditolak `karyawan_di_lapak_lain`. Admin: daftar toko memakai paket lapak utama, ringkasan hanya menghitung lapak utama.
- Berikutnya: web (pemilih lapak, layar Tambah lapak, pesan lapak tidur), lalu cabut "Lebih dari satu lapak" dari Dalam Pengembangan.

## Fitur 6 langkah 4-5: layar web lebih dari satu lapak dan pencabutan dari Dalam Pengembangan (10 Des 2026)
- Lainnya > "Lapak": pemilih lapak (diingat di perangkat saja, `bk_lapak`), "Tambah lapak" dari lapak utama (paket Juragan, `lapak.kelola`; paket lain melihat petunjuk naik paket; penuh bila sudah 3), catatan lapak tambahan, bagian Langganan diganti catatan "diatur dari lapak utama". Lapak tidur menampilkan pemberitahuan di setiap layar pedagang; API yang menolak tulis.
- "Lebih dari satu lapak" keluar dari Dalam Pengembangan; Juragan: "Sampai 3 lapak dengan satu langganan", "Hingga 5 akun karyawan per lapak". Tersisa di Dalam Pengembangan hanya QRIS.
- Belum: tampilan laporan gabungan antar lapak (disepakati menyusul), salin katalog antar lapak, respons admin 409 untuk langganan lapak tambahan.
- Sebelum migrasi 0020 dijalankan di server: periksa tidak ada akun karyawan di lebih dari satu toko.

## Keputusan PO 10 Des 2026: QRIS didaftar sendiri oleh tiap pedagang
- Setiap pedagang mendaftarkan QRIS merchant miliknya sendiri (lewat bank atau PJP pilihannya). Uang masuk langsung ke rekening pedagang; BakulanKu tidak memegang dana dan tidak menjadi pihak pembayaran. Jadi tidak ada akun Xendit/sub-akun platform dan pertanyaan izin menahan dana tidak berlaku.
- Belum ada kode. Menunggu PO memilih bentuknya (lihat usulan A dan B di percakapan: A = QRIS statis milik pedagang ditampilkan ke pembeli dan pedagang menandai lunas, tanpa integrasi pembayaran; B = QRIS dinamis per pedagang dengan verifikasi otomatis, butuh integrasi penyedia per pedagang dan persetujuan eksplisit untuk kode pembayaran/webhook).
- "QRIS di muka" tetap di Dalam Pengembangan sampai ada yang rilis.

## Fitur 7 (opsi A): QRIS milik pedagang (10 Des 2026)
- Keputusan PO: QRIS didaftar sendiri oleh tiap pedagang, uang langsung ke rekening pedagang, pedagang menandai lunas. Skema `qris_toko` disetujui PO (migrasi 0021, belum dijalankan di server mana pun).
- API: GET/PUT/DELETE `/v1/merchant/stores/{id}/qris` (baca: `toko.pengaturan`; ubah dan hapus: `rekening.ubah`, sensitif, wajib autentikasi ulang, diaudit tanpa menyimpan kode). Validator `checkStaticQris` di `packages/shared` (CRC16, QRIS statis tanpa nominal, IDR, template merchant). Pesanan pembeli memuat `qris` pada status bayar_saat_ambil/disiapkan/siap_diambil lewat fungsi `qris_toko_publik` (hanya toko aktif).
- Web: Lainnya > QRIS toko (gambar dibaca dengan BarcodeDetector bila ada, atau tempel kode), kartu "Mau bayar pakai QRIS?" di status pesanan. QR digambar dengan encoder sendiri `lib/qr.ts` karena `pnpm add qrcode jsqr` ditolak kebijakan umur rilis (turbo 2.11.14 baru 4 hari); diverifikasi dengan zxing-cpp pada panjang 1 sampai 600. Jika PO mau, pakai pustaka setelah turbo cukup umur.
- Tersisa di Dalam Pengembangan: QRIS di muka lewat BakulanKu dengan konfirmasi otomatis (opsi B), menunggu keputusan PO.

## Login admin: surel, kata sandi, authenticator (10 Des 2026)
- PR #127 (tabel `admin_kredensial`, scrypt, CLI `admin:create --email` dan `admin:set-password`), #128 (API `POST /v1/admin/auth/login`, kunci akun 5x gagal/15 menit, OTP WhatsApp tidak membuka dan tidak dikirim ke akun admin, migrasi 0023), dan halaman `/admin/masuk` (PR 3). Migrasi 0022 dan 0023 belum dijalankan di server.
- Sebelum rilis: atur kata sandi tiap admin lewat `admin:create` (nomor yang sama dikenali), kalau tidak tidak ada admin yang bisa masuk.
- Autentikasi ulang aksi sensitif admin tetap memakai kesegaran sesi TOTP (8 jam); tidak ada langkah baru.

## Landing page: tata letak desktop dan perbandingan paket (10 Des 2026)
- Landing memakai kontainer lebar (`max-w-7xl`) dengan jarak dan huruf lebih besar dari 1024px; tablet dan ponsel menyesuaikan lebar. Paket: tabel perbandingan di lebar tablet ke atas (angka dari `limitsFor`, jadi tidak bisa melenceng dari API), kartu per paket di ponsel. Baris baru: QRIS milik pedagang (semua paket), Excel, bantuan prioritas, jumlah lapak, kulakan/untung rugi, bon.
- Dicek di 1440, 1024, 768, dan 360px (tanpa gulir samping, target 48px, aksesibilitas). Belum direview Antigravity.

## Landing: pendaftaran jadi halaman sendiri, footer baru, "Dalam Pengembangan" selebar halaman (10 Des 2026)
- Pendaftaran pindah dari landing ke `/daftar`: layar lebar dua kolom (judul dan langkah di kiri, form di kanan), tablet dan ponsel satu kolom (judul, form, langkah). Landing hanya memuat ajakan daftar. Semua tombol "Daftar" menuju `/daftar`.
- Footer baru di semua halaman publik, mengikuti susunan bimbel.bolinggo.org: latar gelap, 4 kolom (BakulanKu, Menu cepat, Informasi, Kontak kami), baris hak cipta. Tombol "Chat WhatsApp" memakai nomor bantuan dari portal admin (`/admin/pengaturan`); tanpa nomor, kolom hanya menunjuk ke halaman Bantuan.
- "Dalam Pengembangan" selebar kontennya; daftar di dalamnya membagi kolom menurut lebar kotaknya sendiri (container query).
- **Belum:** isian footer lain yang bisa diatur admin (nama, deskripsi, alamat, email, situs, media sosial) butuh kolom baru di `pengaturan_platform`, menunggu persetujuan PO atas skemanya. `e2e:full` tidak dijalankan di sesi ini (port 4000 dipakai API dev); jalankan di gerbang lokal berikutnya.

## Profil footer dari portal admin, dan halaman lebar (10 Des 2026)
- Migrasi **0024** (disetujui PO): `pengaturan_platform` bertambah `nama_aplikasi`, `deskripsi`, `email_pic` (semua boleh kosong, dibatasi panjang dan format di database). Nomor WhatsApp PIC memakai kolom `no_wa_bantuan` yang sudah ada. Perubahan tercatat di `audit_log` (`platform.profil_diubah`, trigger sendiri); hanya admin yang bisa mengubah (RLS + hak kolom). Kolom lain yang sempat diusulkan (alamat, peta, situs, media sosial) dibatalkan PO.
- API: `GET /v1/support-contact` (publik) kini membawa `appName`, `description`, `email`; `PUT /v1/admin/settings` menerima empat isian (yang tidak dikirim tidak berubah, `null` menghapus). `docs/openapi.json` diperbarui.
- Admin: `/admin/pengaturan` memuat empat isian. Footer memakai isian itu, dan memakai kalimat bawaan bila kosong.
- Landing: bagian "Daftarkan lapak Anda" dan "Tanya jawab" selebar konten (tanya jawab dua kolom dari laptop ke atas). Halaman Bantuan, Syarat layanan, dan Kebijakan privasi memakai lebar penuh dengan daftar isi di samping (lengket) dari laptop ke atas; `/masuk` dua kolom dengan penjelasan singkat. Header bersama (`PublicHeader`) untuk halaman-halaman itu dan `/daftar`.
- **Server:** migrasi 0024 harus dijalankan sebelum API baru dipasang (jalankan bersama 0014–0023). Halaman admin login (`/admin/masuk`) sengaja tidak diubah.

## Perbaikan regresi UI dan e2e pasca-redesign admin (11 Des 2026)
- Branch `fix/ui-e2e-regressions` dari `8b567a9`:
  1. **CSP (`style-src-attr`):** Mengganti `next/image` pada ikon `bakulanku-icon.png` dengan komponen `BrandIcon` (`<img>`) di `brand-logo.tsx`, `site-footer.tsx`, `page.tsx`, `info-page.tsx`, `store-front.tsx`, `masuk/page.tsx`, `daftar/page.tsx` serta mengganti bar inline `style={{ width }}` di `summary.tsx` dengan `<progress>`.
  2. **Target sentuh >= 48px:** Menaikkan ukuran tombol/tautan di `market-illustration.tsx` (`min-h-12`), `admin-shell.tsx`, `tabs.tsx`, `table-pagination.tsx`, `stat-card.tsx`, `confirm-dialog.tsx`, `registration-table.tsx`, `directory.tsx`, `merchant-shell.tsx`, `page-header.tsx`, `store-front.tsx`, dan `summary.tsx`.
  3. **Landmark & navigasi pedagang/admin:** Menampilkan kembali seluruh section landmark di `more-screen.tsx` (`/pedagang/lainnya`), `StoreDetail` (`directory.tsx`), dan `SettingsForm` (`settings-form.tsx`) agar dapat diakses langsung; memunculkan `<nav aria-label="Menu admin">` horizontal pada layar `< 1024px` (`admin-shell.tsx`); memberi `aria-label` unik pada `<aside>`; memperbaiki `label-content-name-mismatch` pada tombol profil dan lonceng notifikasi admin; menghapus tautan/tombol duplikat per baris di `registration-table.tsx` dan `directory.tsx`.
  4. **Alur persetujuan pendaftaran (`registration-sheet.tsx`):** Mengirim keputusan setuju/tolak langsung dari sheet tanpa modal konfirmasi bertumpuk sehingga pesan status `${storeName} disetujui.` tampil setelah klik `Setujui`.
  5. **Penyesuaian spec (`apps/web/e2e/`):** Memperbarui selektor/teks di `landing.spec.ts`, `admin-layar.spec.ts`, `admin-ringkasan.spec.ts`, `admin-tagihan.spec.ts`, `admin-totp.spec.ts`, `admin.spec.ts`, dan `admin-whatsapp.spec.ts` sesuai UI redesign yang disengaja.
- **Hasil verifikasi:** `pnpm lint` (0 warnings), `pnpm typecheck` (7/7), `pnpm --filter @bakulanku/web build`, `e2e/csp.spec.ts` (2/2), dan `pnpm --filter @bakulanku/web test:e2e --workers=2` (347/347 lulus). `pnpm --filter @bakulanku/web test:e2e:full` tidak dijalankan karena `http://localhost:4000/health` sedang dipakai server lain; jalankan di gerbang lokal bersih.

## Tes LCP landing tahan beban (11 Des 2026)
- Branch `fix/lcp-test-isolated`. Tes LCP (`e2e/landing-lcp.spec.ts`, dipindah dari `landing.spec.ts`) gagal di gerbang lokal dua kali berturut-turut (3116 dan 2828 ms) dan juga di `main` (2956 ms), padahal 1,7 detik bila dijalankan sendiri: CPU diperlambat 4x, jadi angkanya mengikuti beban mesin.
- Perbaikan: project Playwright `lcp` baru jalan sesudah semua tes lain selesai (`dependencies: ['main']`, jadi tanpa beban paralel), dan mengukur sampai 3 kali dengan browser baru, lulus bila satu kali di bawah 2,5 detik. Beban hanya menambah waktu, jadi regresi nyata lambat di ketiganya; angka semua percobaan dicetak. Batas 2,5 detik tidak diubah.
- Dicek: lulus (1736 ms) dan gagal bila batas sengaja 1000 ms (tiga angka tercetak). Suite 360px penuh 358 dari 358 lulus. Catatan: bila project `main` gagal, `lcp` tidak dijalankan.

## Gateway WhatsApp generik: catatan untuk frontend (11 Des 2026)
- Branch `feature/wa-gateways-generic` (belum digabung). Kontrak berubah: pedagang boleh memilih layanan (`provider`: wazap atau starsender), mengisi `baseUrl` dan `timeoutMs` sendiri; admin menyiapkan StarSender di samping Wazap. Rekaman review: `docs/review/WA-GATEWAYS.md`.
- **Untuk BK-FE:** perombakan `components/merchant/settings/wa-settings.tsx` dan `(admin)/admin/wa-gateways.tsx` yang sedang berjalan di folder utama masih mengunci "Alamat API" dan "Batas waktu" sebagai kolom baca-saja ("dikelola admin platform"). Itu tidak berlaku lagi. Pakai logika formulir yang sudah ada: `lib/store/wa-settings.ts` (`WaForm`, `waFormOf`, `waBody`, `WA_PROVIDER_OPTIONS`) dan `waProviderDefinition()` dari `packages/shared` untuk kolom per layanan. Pilihan layanan, alamat (boleh kosong), dan batas waktu (boleh kosong) harus tetap ada; kolom ID sesi hanya untuk Wazap; kunci tidak pernah ditampilkan ulang. Alamat hanya huruf kecil, https, tanpa port. Selesaikan perombakan di atas branch ini (atau rebase setelah digabung), jangan menimpa berkasnya.
- Tes yang harus tetap lulus: `apps/web/test/wa-settings.test.ts`, `e2e/wa-lapak.spec.ts`, `e2e/admin-whatsapp*.spec.ts`.

## Foto produk (opsional) (11 Des 2026)
- Branch `feature/product-photo` (dari `main` 2988fd4), belum di-push. Migrasi `0029_produk_foto` (belum dijalankan di database mana pun), rancangan disetujui PO: foto disimpan di `/srv/data/bakulanku/foto`, tampil juga di katalog publik, dikompres saat unggah (di HP, server tetap menegakkan JPEG/WebP maksimal 400 KB).
- API: `PUT/DELETE /v1/merchant/stores/:storeId/products/:productId/photo` (izin `produk.ubah`, diaudit sebagai `produk.foto_dipasang`/`produk.foto_dihapus`), `GET .../photo/:photoId` untuk toko, `GET /v1/stores/:slug/products/:productId/photo/:photoId` untuk publik (hanya produk aktif, bukan tembakau, toko aktif; dijaga policy database). `photoId` ada di daftar produk dan katalog publik; foto baru = alamat baru.
- Server: `PHOTO_DIR` di `app.env` (setup.sh menuliskannya; tanpa itu produksi memakai `/srv/data/bakulanku/foto`). `backup.sh` menyalin foto yang belum ada ke `backup/foto`, `restore.sh` mengembalikan yang hilang.
- **Untuk BK-FE:** perombakan UI di folder utama menyentuh `product-editor.tsx`, `product-list-screen.tsx` dan `store-front.tsx`/`product-card.tsx`. Pertahankan `PhotoField` (kolom foto di formulir, boleh kosong), `ProductPhoto` (gambar kecil ukuran tetap di daftar, detail, dan kartu katalog), serta alur simpan: barang disimpan dulu, foto dikirim sesudahnya, dan bila foto gagal barangnya tetap tersimpan.
- Belum ada: foto untuk produk tembakau tidak tampil publik (disengaja); pembersihan berkas yatim bila proses mati di tengah unggah (berkas tanpa baris di `produk_foto`) belum ada tugas terjadwal.

## Kasir: API penjualan di lapak (12 Des 2026), PR 1 dari 3
- Branch `feature/pos-sales`. `POST /v1/merchant/stores/:storeId/pos-sales` (izin `kasir.transaksi`, bawaan karyawan, header `Idempotency-Key`). Satu transaksi database: pesanan `kasir` langsung `selesai`, pembayaran lunas (`tunai` atau `qris_di_lapak`), uang masuk di kas, stok keluar dan HPP.
- Tanpa perubahan skema. Harga dibaca server (harga hari ini, satuan, grosir). Rokok boleh di sini saja. Stok dikunci berurutan; stok tidak cukup = 409 `stok_kurang`. Stok dihitung dari yang ada di rak, **tanpa memotong cadangan pesanan online** (barang sudah di tangan pembeli).
- Kirim ulang dengan kunci sama = penjualan yang sama (200); kunci sama untuk barang lain = 409 `kunci_dipakai`.
- **Belum ada:** layar Kasir (PR 2, setelah Antigravity selesai dengan tampilan barunya), scan barcode dan pembatalan transaksi kasir (PR 3), bon dari Kasir. Tidak ada transaksi tanpa internet.
- **Untuk BK-FE (PR 2):** endpoint web `createPosSale` sudah ada di `endpoints.ts` (idempoten).

## Kasir: layar `/pedagang/kasir` (12 Des 2026), PR 2 dari 3
- Di branch `feature/pos-sales`, di atas API PR 1. File: `apps/web/src/components/merchant/pos/` (`pos-screen`, `pos-picker`, `pos-checkout`), logika di `src/lib/pos/sale.ts` (dites di `test/pos-sale.test.ts`), tes e2e `e2e/kasir.spec.ts`. Menu: "Kasir" di submenu samping dan di Lainnya > Fitur & Panduan.
- Alur: ketuk barang (satu satuan dan bukan timbang = langsung 1; selain itu pilih satuan/berat) → bar "N jenis barang · Rp…" → laci Penjualan (stepper, tunai/QRIS, uang diterima dan kembalian, pengingat umur bila ada rokok) → "Selesai" → struk dari jawaban server. Satu `Idempotency-Key` per isi penjualan: menekan Selesai lagi setelah koneksi putus = penjualan yang sama.
- Harga di layar hanya perkiraan; yang dicatat adalah hitungan server. Tidak ada mode offline.
- `PreviewDrawer`: tombol tutup dinaikkan ke 48px (aturan tombol ≥ 48px).
- **Untuk BK-FE:** pertahankan alur, idempotensi, dan teks "Anda"; tampilan boleh dipoles. Tautan WA di detail pesanan web perlu disembunyikan untuk `source === 'kasir'` (nomor pembeli `-`): belum dikerjakan.
- **Belum ada:** scan barcode, pembatalan transaksi kasir, bon dari Kasir, struk cetak/bagikan.

## Kasir: barcode dan pembatalan (12 Des 2026), PR 3 dari 3
- **Barcode:** ketik atau scan (pemindai USB/Bluetooth mengetik kode lalu Enter) di kolom cari: kode angka ≥ 4 digit yang sama persis dengan barcode barang langsung memasukkannya. Tombol "Scan barcode" memakai kamera lewat `BarcodeDetector` dan hanya tampil bila browser mendukung (Chrome Android); tanpa itu tidak ada tombol, pemindai/keyboard tetap jalan. Belum diuji di perangkat nyata.
- **Pembatalan:** `POST /v1/merchant/stores/:storeId/pos-sales/:orderId/void` (izin `pesanan.batalkan`: hanya pemilik, minta kode WA, audit `kasir.dibatalkan` termasuk percobaan yang ditolak). Satu transaksi: stok kembali dengan modal saat keluar (`stok_mutasi` penyesuaian), uang dibalik di kas (`koreksi`, bertanggal sama dengan aslinya), pesanan jadi `dibatalkan`. Dua kali = 409 `sudah_dibatalkan`.
- Koreksi buku kas untuk baris `kasir` kini ditolak (409 `batalkan_lewat_kasir`), supaya uang dan stok tidak berpisah (sama dengan bon dan pengeluaran).
- Tombol "Batalkan penjualan ini" ada di struk Kasir (hanya pemilik). **Belum ada** daftar penjualan Kasir hari ini untuk membatalkan penjualan lama: harus lewat layar baru dari Antigravity bila PO mau.
- Tautan WA di detail pesanan web untuk penjualan kasir masih perlu disembunyikan (nomor `-`).

## Kasir: bon, riwayat, struk, dan pesan WA pesanan (12 Des 2026), sebelum merge
- **Pesan WA ke pembeli setelah pesan lewat link toko:** isi pesanan (nama dan jumlah, maks 20 baris lalu "dan N barang lainnya"), total, tautan pantau pesanan. Dikirim sekali per pesanan baru (ulangan kunci yang sama tidak mengirim lagi), lewat sesi WA toko. Bila pesanan langsung diterima otomatis, teksnya "Total … Bayar saat ambil"; bila belum, "pedagang akan menimbang dulu, belum perlu bayar". Antrean WA yang mati hanya dicatat di log, pesanan tetap jadi. File: `packages/shared/src/messages.ts` (`orderReceivedMessage`), `apps/api/src/routes/buyer-orders.ts`.
- **Bon dari Kasir:** `paymentChannel: 'bon'` + `customerId` di `POST /pos-sales`. Tidak ada perubahan skema: catatan `piutang` (utang) terhubung ke pesanan lewat `pesanan_id`, tanpa baris kas dan tanpa `payments`. Butuh izin `bon.kelola` dan paket dengan `customer_credit`; menghormati batas bon pelanggan. Pembatalan penjualan bon mengurangi bon (catatan pembalik) dan menolak bila bon sudah sebagian dibayar (`saldo_negatif`). Pembatalan catatan bon yang berasal dari Kasir lewat daftar bon ditolak (`batalkan_lewat_kasir`) supaya stok ikut kembali.
- **Riwayat:** `GET /pos-sales?date=` (hari toko, terbaru dulu, total yang tidak dibatalkan) dan layar `/pedagang/kasir/riwayat` dengan tombol Batalkan untuk pemilik.
- **Struk:** `/pedagang/kasir/struk/[orderId]`, dicetak dengan `window.print()`, CSS cetak menyembunyikan menu.
- Tautan "Chat WhatsApp" disembunyikan di detail pesanan bila sumbernya `kasir`.
- **Perlu keputusan PO:** CLAUDE.md aturan 16 masih menyebut "bon dari Kasir" belum ada; sekarang sudah ada, jadi kalimatnya perlu diubah (bon dari pesanan tetap belum ada).

## Paket: Pemula disamakan dengan Pedagang (12 Des 2026), menunggu persetujuan PO untuk migrasi 0030
- Keputusan PO: Pemula punya semua fitur Pedagang; yang beda hanya jumlah transaksi (100 per bulan, pesanan online dan penjualan Kasir dihitung bersama) dan batas 100 produk. Akun karyawan Pemula jadi 1 (sama dengan Pedagang). Juragan tetap: Excel, 3 lapak, 5 karyawan, bantuan prioritas.
- Kode: `packages/shared/src/plans.ts` (Pemula memakai daftar fitur Pedagang), kuota di `POST /pos-sales` (`409 transaksi_penuh`), teks paket di landing, bantuan, syarat, dan tagihan.
- **Migrasi `0030_kuota_transaksi_kasir.sql` (skema): hanya menghapus pengecualian `sumber <> 'kasir'` pada fungsi `toko_bisa_terima_pesanan`. Belum dijalankan di DB dev `bakulanku`; hanya dipakai DB tes. Perlu persetujuan PO sebelum merge dan sebelum dijalankan di mana pun.**
- Efek samping: "Barang masuk" manual di Stok ditolak untuk semua paket (`pakai_kulakan`), karena kulakan kini ada di semua paket; stok naik lewat Kulakan atau hitung ulang. Masa uji coba 30 hari kini hanya mengangkat batas 100 produk dan 100 transaksi.
- Tes: 5 spec e2e (bon, kulakan, opname, produk, untung-rugi) disesuaikan karena petunjuk "naik paket" untuk Pemula tidak muncul lagi. 35 spec e2e lain sudah gagal sebelum perubahan ini (usang terhadap redesign Antigravity), tidak disentuh.

## Kode pesanan dan Lacak pesanan (12 Des 2026), selesai (merge dan tampilan)
- **Kode pesanan** `BK-` + 6 karakter tanpa 0/O/1/I/L (31 simbol), dibuat database (`buat_kode_pesanan()`, kolom `pesanan.kode_pesanan` unik, migrasi **0031**, termasuk isi untuk pesanan lama). Nomor urut `#1057` tetap ada untuk pedagang. Kode tampil di pesan WA ke pembeli, halaman pesanan pembeli, dan detail pesanan pedagang.
- **Lacak:** `POST /v1/orders/lookup` (publik): kode + nomor WA pemesan mengembalikan `{orderId, trackingToken}` (tautan yang sama dengan di WA). Satu jawaban yang sama untuk kode salah, nomor salah, atau tidak ada; penjualan Kasir tidak ditemukan. Batas: 30 percobaan per 10 menit per alamat, dan 10 percobaan salah per jam per nomor (`429 terlalu_sering`; jawaban benar mengembalikan jatah). Fungsi `cari_pesanan_kode` (SECURITY DEFINER) hanya mengembalikan satu pesanan, tidak pernah daftar.
- **Web:** halaman `/lacak` (`apps/web/src/app/lacak/`), tautan "Lacak pesanan" di landing, header publik, dan footer; `/lacak` masuk `RESERVED_SLUGS`. Tampilan sengaja polos, **untuk dirapikan Antigravity** (kontrak sudah beku, tidak mengubah logika di `lib/buyer/track-order.ts`).
- Migrasi 0031 belum dijalankan di DB dev `bakulanku`; staging/produksi butuh 0027-0031 sebelum API baru.

## Permohonan paket dengan bukti bayar (12 Des 2026), PR 1 dari 2: skema dan API

Keputusan PO: pemilik memilih paket berbayar dan siklus, transfer ke rekening platform, mengunggah bukti (foto atau PDF, maks 5 MB), admin memeriksa. Paket **hanya** berubah saat admin menyetujui. Ubah paket manual oleh admin tetap ada sebagai jalan darurat (butuh tiket dan alasan). WA hanya ke pemilik saat disetujui atau ditolak.

- **Migrasi 0032** (menunggu persetujuan PO untuk dijalankan di DB dev, staging, produksi): tabel `permohonan_paket` (satu permohonan terbuka per toko, harga disalin dari `harga_paket` oleh trigger, status hanya maju, hanya admin yang menyetujui atau menolak) dan `bukti_bayar` (hanya tambah, maks 5 berkas per permohonan). RLS: pemilik toko dan admin. `rekening_platform_untuk_toko` kini juga menjawab saat ada permohonan terbuka. Fungsi baru `harga_paket_untuk_toko` (pemilik hanya melihat harga yang sudah diatur dan tidak gratis).
- **API** (`routes/plan-requests.ts`): pemilik `GET/POST /billing/requests`, `POST .../:id/proof`, `.../submit`, `.../cancel`, `GET .../proof/:proofId`; admin `GET /v1/admin/plan-requests` (dengan jumlah menunggu), `GET .../proof/:proofId`, `POST .../approve`, `POST .../refuse` (alasan wajib). Menyetujui = satu transaksi: tagihan `lunas` (`manualReference = bukti:<id>`), langganan berubah (periode dihitung dari masa yang tersisa), permohonan `disetujui`, `audit_log`. Penolakan yang diaudit dikembalikan (bukan dilempar) agar baris audit tersimpan.
- **Berkas bukti**: `proof-storage.ts`, folder `bukti-bayar` di dalam `PHOTO_DIR` (tidak publik, `no-store`, isi dicek lewat byte awal, bukan ekstensi).
- Tes: `packages/db/test/plan-requests.test.ts` (13), `apps/api/test/plan-requests.test.ts` (19).
- **PR 2 (selesai, fungsional)**: layar pemilik `components/merchant/settings/plan-requests.tsx` (tab Langganan: pilih paket dan siklus dari harga platform, rekening tujuan, unggah bukti, kirim ke admin, batalkan, riwayat dengan alasan tolak) dan antrean admin `components/admin/plan-request-queue.tsx` di `/admin/permohonan` (menu "Permohonan paket" dengan lencana jumlah, lihat bukti, setujui dengan konfirmasi, tolak dengan alasan). Logika di `lib/billing/plan-request.ts` (foto besar dikecilkan di HP). e2e `permohonan-paket.spec.ts` (7). Tampilan fungsional; **Antigravity menata ulang**. Catatan: pemilik hanya melihat jumlah berkas bukti, bukan gambarnya.

- **Lacak, tampilan baru (Antigravity, dicek 12 Des 2026)**: hasil pelacakan tampil langsung di halaman `/lacak` (komponen `OrderStatusView` mode `embedded`), token tidak lagi masuk ke alamat. Dicek: lint, build, 409 tes web, `lacak.spec` (3, diperbarui untuk tampilan inline). Belum di-commit di folder utama.

## Bayar di muka dengan bukti (QRIS atau transfer ke pedagang) — PR 1: skema dan API

Keputusan PO 12 Des 2026: tanpa Xendit/aplikasi pihak ketiga, tanpa biaya admin. Pembeli membayar ke QRIS atau rekening pedagang sendiri,
mengunggah bukti lewat link pesanan, pedagang mengecek lalu menekan "Pembayaran masuk" atau "Belum masuk".

- Migrasi **0033** (belum dijalankan di DB dev; butuh persetujuan): nilai `transfer` pada `kanal_bayar`, tabel `bukti_bayar_pesanan` (RLS: pembeli
  lewat token/akun, staf toko; sisip hanya saat pesanan `menunggu_bayar` + `qris`; maks 10 berkas; keputusan hanya maju), fungsi
  `rekening_toko_untuk_pesanan` dan `toko_bisa_bayar_di_muka`.
- API: `POST /v1/orders/:id/proof`, `GET /v1/orders/:id/proof/:proofId`, `GET .../merchant/stores/:id/orders/:id/proof/:proofId`,
  `POST .../orders/:id/payment/accept` (pembayaran `lunas` + kas + status `disiapkan` dalam satu transaksi, audit) dan `.../payment/refuse` (alasan, WA ke pembeli, audit).
  `createOrderBody.paymentMethod` (`qris` ditolak 409 bila toko tak punya QRIS/rekening). Pesanan pembeli memuat `payTo` dan `proofs`.
- Mesin status: `menunggu_bayar → disiapkan` boleh oleh pedagang hanya dengan fakta `paymentProofWaiting`.
- Review Antigravity selesai dan temuannya diperbaiki: `docs/review/BAYAR-DI-MUKA-API.md`.

### PR 2: layar dan klaim

- Pembeli: pilihan "Cara bayar" di keranjang (`cart-sheet.tsx`), panel `prepay-panel.tsx` di halaman pesanan (rekening, QRIS, unggah bukti, status bukti).
- Pedagang: `payment-proof-panel.tsx` di detail pesanan (lihat bukti, "Pembayaran masuk" dengan pilihan Transfer/QRIS, "Belum masuk" dengan catatan, chat WA). Fungsional; **Antigravity menata ulang tampilannya**.
- Klaim: aturan 16 di CLAUDE.md/AGENTS.md, syarat, bantuan, perbandingan paket diubah (bayar di muka ke pedagang, tanpa biaya admin). Butir Xendit dihapus dari kebijakan privasi (tidak dipakai). "Dalam Pengembangan" sekarang: bon dari pesanan online, laporan gabungan antar lapak.
- e2e baru `bayar-di-muka.spec.ts` (3). Spec lama yang gagal karena redesain (kode-ambil, pesanan, qris, toko-publik, alur-pembeli, pesanan-status) bukan dari perubahan ini; tugas Antigravity.

## Perbaikan UI/UX Admin, Kasir, Langganan, OTP, dan Halaman Publik (Antigravity, 12 Des 2026)

- **Admin Pengaturan (`/admin/pengaturan`)**:
  - `settings-form.tsx`: seksi Identitas Platform & Kontak Publik (`sm:grid-cols-2`), penghitung karakter deskripsi, pratinjau footer realistis (`lg:sticky`), serta tombol `Simpan pengaturan` & `Batalkan perubahan` di kiri footer form.
  - `billing-settings.tsx`: tab Harga Paket dikelompokkan per paket dengan pratinjau Rupiah langsung & badge hemat tahunan; tab Rekening Penerima memakai `SearchDropdown` bank, seksi verifikasi keamanan terpisah, kartu `Rekening Aktif` berheader, dan tombol simpan di kiri.
  - `wa-gateways.tsx`: tata letak master–detail 2 panel (`lg:grid-cols-12`) dengan daftar jalur di kiri, indikator alur 3 langkah, form 2 kolom, dan blok `Uji & Aktivasi Jalur` di kanan.
- **Admin Verifikasi & Permohonan (`/admin/verifikasi`, `/admin/permohonan`)**:
  - `registration-queue.tsx` & `plan-request-queue.tsx`: menghapus toolbar atas terpisah dan tombol `Buka Dashboard`; menyatukan input cari, `SearchDropdown` kategori dagangan/paket, dan `Segarkan` dalam 1 bar; menyeragamkan 4 KPI `AdminStatCard`, `AdminTabs`, tabel desktop (`useWide()`), kartu mobile/tablet, serta `TablePagination`.
  - `plan-request-queue.tsx`: `PreviewDrawer` bukti transfer terintegrasi dengan mode penolakan (`Kembali` ↔ `Tolak permohonan`) dan chip alasan cepat.
- **Admin Detail Toko (`/admin/toko/[storeId]`)**:
  - `directory.tsx` & `subscription-panel.tsx`: merapikan header stat & tombol aksi responsif, `AdminTabs` scrollable, serta tata letak 2 kolom (`Paket Langganan` & `Tagihan`) tanpa tombol melebar penuh dan `PreviewDrawer` dengan `footer`.
- **Kasir (`/pedagang/kasir`)**:
  - `merchant-shell.tsx`: memindahkan menu `Kasir` ke `Menu Utama`.
  - `pos-screen.tsx`, `pos-picker.tsx`, `pos-checkout.tsx`, `pos-history.tsx`: tata letak *full-screen* split-screen, nama toko & jam otomatis di header, tab `Kasir` & `Histori Transaksi` (dengan pencarian, filter status, jumlah data, pagination, dan label `Batalkan transaksi`), mode `Grid` / `Daftar`, filter jumlah data & pagination katalog, kontrol `- / qty / +` & toast pada kartu, serta cetak struk langsung di halaman yang sama via `printReceiptBrowser` dan `PreviewDrawer`.
- **Langganan Pedagang (`/pedagang/lainnya?tab=langganan`)**:
  - `billing.tsx` & `plan-requests.tsx`: memberi jarak antar bagian, kartu pilihan paket 2 kolom (`sm:grid-cols-2`), `PreviewDrawer` bukti transfer, dan `ConfirmDialog` pembatalan permohonan.
- **OTP, Pesanan & Halaman Publik**:
  - `otp-step.tsx` & `reauth-provider.tsx`: input OTP 6 kotak individual di atas `<input>` aksesibel tunggal dan perapian pill status modal.
  - `order-detail.tsx`: tombol `Cetak struk` dan `Kirim struk WA` hanya aktif saat status `siap_diambil` atau `selesai`.
  - `landing-header.tsx`, `lacak/page.tsx`, `lacak/track-form.tsx`, `info-page.tsx`, `site-footer.tsx`, `footer-profile.tsx`: menyamakan header landing page untuk `/lacak` & `/bantuan`, menata ulang form `/lacak` dengan hasil inline di bawahnya, merapikan sidebar daftar isi `/bantuan`, serta menyeimbangkan footer 2 sub-kolom `Menu cepat`.
- **Verifikasi**: seluruh file yang diubah lulus `eslint --max-warnings 0`, `pnpm --filter @bakulanku/web typecheck`, dan `pnpm --filter @bakulanku/web build` (`next build`, 47/47 halaman).

## Keamanan pesanan: nomor dikonfirmasi, kedaluwarsa, batas, blokir (12 Des 2026), PR 1 dari 3
Rencana lengkap: `docs/ORDER-SAFETY-PLAN.md`. PR 2 (pesanan tambahan, migrasi 0035) dan PR 3 (cari pesanan lewat kode WA; menyentuh OTP, **PR tersendiri dan review keamanan**) belum dikerjakan.
- **Migrasi 0034** (belum dijalankan di DB dev): `pesanan.nomor_dikonfirmasi_pada` dan `tidak_diambil`, tabel `nomor_diblokir`, fungsi `konfirmasi_nomor_pesanan`, `batas_pesanan_nomor`, `batalkan_pesanan_kedaluwarsa`; `terima_otomatis_pesanan` tidak menerima pesanan yang nomornya belum dikonfirmasi. Pesanan lama dianggap sudah dikonfirmasi.
- Aturan: nomor yang pernah menyelesaikan pesanan di toko itu (atau pembeli masuk dengan nomor yang sama) langsung terkonfirmasi; selain itu pembeli menekan "Ya, ini pesanan saya" di link WA. Sebelum itu pedagang tidak bisa menerima/mengonfirmasi harga (409 `nomor_belum_dikonfirmasi`). Batal sendiri bila 60 menit tidak dikonfirmasi; `menunggu_bayar` tanpa uang/bukti batal sendiri setelah 24 jam (worker tiap 10 menit, pembeli dikabari WA).
- Batas 3 pesanan terbuka per nomor per toko (429); blokir nomor per toko (izin `toko.pengaturan`, diaudit, 403 `nomor_diblokir`); pembatalan dengan tanda "tidak diambil": 2 kali dalam 90 hari, nomor itu wajib bayar di muka (409 `wajib_bayar_di_muka`).
- Layar (fungsional, **Antigravity menata ulang**): `confirm-phone.tsx`, `block-number-button.tsx`, `blocked-numbers.tsx` (Lainnya, tab Toko), kotak centang di `cancel-sheet.tsx`, chip papan "Belum dikonfirmasi pembeli".
- Tes: db `order-safety` (13), api `order-safety` (9), worker `lapsed-orders`, e2e `keamanan-pesanan` (2). Tes lama yang membuat pesanan dari nomor asing memakai `h.confirmNumber`.

## Pesanan tambahan (12 Des 2026), PR 2 dari 3
- **Migrasi 0035** (belum dijalankan di DB dev): `pesanan.induk_pesanan_id`, trigger penjaga (satu nomor, satu toko, induk bukan tambahan dan bukan Kasir, status belum `siap_diambil`, maksimal 3 tambahan, nomor dikonfirmasi ikut induk), fungsi `tautan_pesanan`. Tambahan tidak dihitung di batas 3 pesanan terbuka.
- API `POST /v1/orders/:orderId/add-on` (token pesanan): jadi pesanan baru dengan kode sendiri; WA ke pembeli memuat "Tambahan untuk pesanan BK-…". `order` kini memuat `storeSlug`, `parent`, `addOns`, `canAddOn`; papan pedagang memuat `parent`/`addOns`.
- Web: halaman pesanan pembeli menampilkan "Tambahan pesanan" dan tombol "Tambah barang" yang membuka halaman toko dengan `?tambah=…&kode=…#t=…`; keranjang lalu mengirim sebagai tambahan tanpa isi data. Layar fungsional; **Antigravity menata ulang**, dan pedagang belum punya tampilan khusus tambahan di detail pesanan (hanya data di API).
- `e2e/alur-pembeli.spec.ts` (2 tes) masih gagal sejak desain ulang Antigravity (sudah usang sebelum PR ini).
- Berikutnya: PR 3 "Cari pesanan saya" lewat kode WA (OTP; PR tersendiri + review keamanan).

## Cari pesanan saya + perbaikan review PR 1/2 (12 Des 2026), PR 3 dari 3
- **Migrasi 0036** (belum dijalankan): fungsi `cari_pesanan_nomor(hp)`; tidak ada tabel baru. API `POST /v1/orders/find/request` (kode WA ke nomor; nomor tanpa pesanan berjalan menjawab sama tetapi tidak dikirimi apa pun) dan `/find/verify` (tukar kode dengan maksimal 10 pesanan berjalan beserta link). **Tidak membuat sesi** dan tidak menyentuh kode auth; memakai layanan OTP yang ada dengan tujuan baru `cari_pesanan` (batas percobaan, jeda, batas per jam yang sama). Web: kartu "Lupa kode pesanan?" di `/lacak`.
- Review Antigravity PR 1+2 (verdict perlu perbaikan) sudah diperbaiki: (1) konfirmasi nomor kini butuh token yang hanya ada di pesan WhatsApp (`#c=…`, `confirmTokenFor`), bukan link dari jawaban pembuatan pesanan; `pembeli_user_id` tidak lagi cukup; (2) tambahan dari link tanpa sesi tidak lagi 500; (3) `FOR UPDATE` di trigger tambahan; (4) kunci advisory per toko+nomor untuk batas 3 pesanan terbuka; (5) `gate.allow` dijalankan sebelum cek batas; (6) pesan WA bayar di muka tidak lagi bilang "Bayar saat ambil"; (7) trigger tambahan diganti nama agar berjalan sesudah trigger nomor; (8) "tidak diambil" ditolak untuk `menunggu_bayar`. Tes konkurensi dan tes token ditambahkan. Belum: `Idempotency-Key` untuk tambahan (dibatasi 3 tambahan), tes kedaluwarsa `menunggu_bayar` di worker.

## Kategori bawaan toko baru (12 Des 2026)
- Migrasi 0037 (belum dijalankan): `buat_kategori_bawaan` memakai daftar kelontong eceran+grosir dari PO (struktur hibrid), ditambah dua kategori pasar segar: Sayur & buah, Daging, ayam & ikan, Sembako & curah, Mie instan & makanan kering, Bumbu dapur & bahan masakan, Minuman & sachet, Minuman dingin, Jajanan & snack, **Rokok & tembakau** (ditandai tembakau, aturan 15), Kebersihan diri, Kebersihan rumah, Perlengkapan bayi, Plastik & perlengkapan warung, Obat-obatan & gas, Lainnya (15). Hanya untuk toko baru; toko yang ada tidak diubah (pemilik bisa menambah sendiri). Sub-kategori belum ada di skema (kategori datar).
- **Detail Pesanan Pedagang & Panel Bukti Bayar (`/pedagang/pesanan/[orderId]`, 12 Des 2026)**:
  - `order-detail.tsx`: menambahkan tombol `Segarkan` di sebelah `Chat WhatsApp` pada header pesanan.
  - `payment-proof-panel.tsx`: merapikan kartu `Pembayaran di Muka`, menghapus tombol `Chat pembeli` ganda, mengganti pilihan `Transfer | QRIS` menjadi segmented control, menyejajarkan tombol `Belum masuk` dan `Pembayaran masuk` (`grid-cols-2`), menambahkan chip alasan cepat penolakan, serta pratinjau bukti bayar lewat `PreviewDrawer`.
- **Papan Pesanan Pedagang (`/pedagang/pesanan`, 12 Des 2026)**:
  - `stat-card.tsx` & `order-board.tsx`: menambahkan dukungan klik (`onClick` & `active`) pada 4 kartu KPI (`Pesanan baru`, `Disiapkan`, `Siap diambil`, `Selesai bulan ini`), memuat data `finished` langsung agar badge tab `Selesai` menghitung jumlah transaksi selesai pada bulan berjalan, serta menyesuaikan ukuran angka & ikon (`grid-cols-2` di mobile/tablet, `text-xl sm:text-2xl xl:text-3xl`).
- **Header Halaman Login (`/masuk`, 12 Des 2026)**:
  - `apps/web/src/app/masuk/page.tsx`: mengganti `PublicHeader` dengan `LandingHeader` (`activePath="/masuk"`) agar konsisten dengan landing page.

## Cari lapak (13 Des 2026)
- **Migrasi 0038** (belum dijalankan): ekstensi `pg_trgm`, `toko.tampil_di_pencarian` (bawaan aktif), fungsi `cari_lapak(q, pasar, batas, mulai)`. Pencarian publik `GET /v1/search/stores?q&marketId&cursor`: nama, los, pasar, kota, dan kategori yang punya produk aktif (kategori tembakau tidak pernah disebut); kata yang diketik semua harus ketemu, atau nama yang mirip (salah ketik). Hanya toko aktif yang tidak mematikan pencarian; tidak ada nomor HP atau angka keuangan di jawaban. Pedagang mengatur di Lainnya > Pesanan dan jam buka ("Tampil di pencarian lapak").
- Web: `/cari` (kolom, filter pasar, kartu hasil dengan Buka/Tutup), kolom pencarian di hero landing, "Cari lapak" di header dan footer; `cari` masuk `RESERVED_SLUGS`.
- Belum: saran slug otomatis dari nama + blok; urutan "buka sekarang dulu"; Antigravity belum menata ulang tampilan.
- `e2e/lainnya.spec.ts` gagal sebagian sejak sebelum perubahan ini (target sentuh kotak hari 42px, tombol keluar); bukan dari fitur ini.

## Pesan WhatsApp yang gagal: coba ulang dan kirim ulang (13 Des 2026)
- **Tahap 1** (`e5322f4`): `NOTIFICATION_POLICY` per jenis pesan. `kode` (OTP) dicoba 2 menit; `pesanan` (konfirmasi pesanan) 1 jam; `status` 3 jam. Jeda antar coba 5, 10, 20, 40 detik, lalu 1 menit, jadi gateway yang pulih ditemukan dalam semenit. Pesan yang lewat batas umurnya tidak dikirim (`expiresAt` di data job). Tanpa perubahan skema DB.
- **Tahap 2**: `POST /v1/orders/:orderId/resend-confirmation` (token pesanan): kirim ulang pesan konfirmasi ke nomor di pesanan (bukan nomor kiriman klien), satu per menit dan maksimal 3 per jam per pesanan, hanya selama nomor belum terkonfirmasi. Tombol "Kirim ulang pesan ke WhatsApp" di kotak "Konfirmasi pesanan Anda".
- **Tahap 3** (migrasi 0039, belum dijalankan di DB mana pun selain DB uji): kolom `pesanan.pesan_wa_status` (`terkirim`/`gagal`) dan `pesan_wa_pada`. Worker menulisnya lewat fungsi `catat_pesan_wa_pesanan` hanya pada percobaan terakhir sebuah pesan (bukan saat masih dicoba ulang). Hanya hasil dan waktu, tanpa nomor atau isi pesan. Pesan terkait pesanan membawa `orderId` di data job.
  - Pedagang: bila pesan terakhir ke pembeli `gagal`, detail pesanan menampilkan kotak "Pesan belum sampai ke pembeli" dengan tombol "Kirim ulang pesan" (`POST /v1/merchant/stores/:storeId/orders/:orderId/resend-message`, izin `pesanan.proses`, 30 per 10 menit). Pesan dibangun ulang dari keadaan pesanan sekarang (konfirmasi nomor, total, siap diambil, batal); status lain ditolak. Tanda `gagal` dihapus saat dikirim ulang, jadi ketukan kedua tidak mengirim dobel.
  - Admin: kartu "Pengiriman WhatsApp" di ringkasan (Lancar / Terputus sejak kapan / Belum ada kabar, plus terkirim dan gagal hari ini WIB). Sumbernya Redis (`bk:wa:gateway`, `bk:wa:hari:<tanggal>`), diisi worker, hanya angka. Kolom `whatsapp` di `GET /v1/admin/summary` bernilai null bila server tidak menyimpannya.
  - Belum: pemantau daftar pesan gagal untuk admin (point 3 lama), dan pengingat/status lain yang dikirim worker langsung (bukan lewat antrean) belum mencatat hasil. Job gagal dihapus dari Redis setelah 10 menit (isi pesan memuat nomor HP).
  - Spec e2e `admin-ringkasan` sudah gagal sebelum perubahan ini di "Buka antrean" (href `/admin/verifikasi`); bagian kartu WhatsApp-nya lulus.
- **Halaman Cari Lapak (`/cari`, 13 Des 2026)**:
  - `apps/web/src/app/cari/page.tsx` & `search-stores.tsx`: mengganti `<select>` pasar menjadi `SearchDropdown`, menambahkan bar ringkasan hasil & tombol `Reset filter`, memperluas grid hasil menjadi `sm:grid-cols-2 lg:grid-cols-3` pada `max-w-6xl`, serta menyamakan tinggi kartu lapak dengan footer `Kunjungi →`.
- **Hero Landing Page (`/`, 13 Des 2026)**:
  - `apps/web/src/app/page.tsx`: menempatkan `Daftar Gratis →` dan `Sudah punya toko? Masuk` sebagai CTA utama di atas, lalu memindahkan bar pencarian lapak (`Cari lapak`) ke bawahnya dalam bingkai terpadu dengan tombol sekunder.
- **Status Pesanan Pembeli (`/pesanan/[orderId]`, 13 Des 2026)**:
  - `apps/web/src/components/buyer/order-status-view.tsx`: menonaktifkan tombol `Tambah barang` (beserta keterangan penjelas) ketika pesanan sudah memiliki bukti pembayaran berstatus `menunggu` atau `diterima`.
- **Header Struk & Data Pelanggan pada Struk (`/pedagang/pesanan/[orderId]`, 13 Des 2026)**:
  - `apps/web/src/lib/merchant/printer.ts` & `apps/web/src/components/merchant/orders/order-detail.tsx`: melengkapi header struk dengan nama pasar, los/lapak, dan link toko (`ReceiptStoreMeta`), serta memisahkan blok data transaksi & pelanggan rata kiri (`No. Struk`, `Tanggal`, `Pelanggan`, `No. WA`, `Pembayaran`, `Ambil`) di pratinjau struk, cetak browser, Bluetooth ESC/POS, dan teks WhatsApp.
- **Daftar Pesanan Pedagang (`/pedagang/pesanan`, 13 Des 2026)**:
  - `apps/web/src/components/merchant/orders/order-board.tsx`: menampilkan nomor telepon pembeli (`buyerPhone`) di kartu mobile/tablet, baris tabel desktop, dan `PreviewDrawer`; menambahkan tombol **Lihat detail** langsung di baris/kartu pesanan serta pencarian berdasarkan nomor telepon dan kode pesanan.
- **Penyesuaian Daftar & Detail Pesanan Pedagang (13 Des 2026)**:
  - `apps/web/src/components/merchant/orders/order-board.tsx`: menghilangkan tombol `Lihat detail` di baris tabel dan kartu, serta mengubah tombol aksi `Terima` pada baris tabel menjadi tombol ikon (`Check`).
  - `apps/web/src/components/merchant/orders/order-detail.tsx`: menampilkan nomor telepon pembeli di subjudul header tepat di samping nomor pesanan.
- **Ambil Pesanan (`/pedagang/pesanan/ambil`, 13 Des 2026)**:
  - `apps/web/src/components/merchant/orders/pickup-screen.tsx`: menampilkan kode pesanan pembeli (`order.code`, misal `BK-...`) pada daftar pesanan siap ambil, header verifikasi, notifikasi selesai, serta mendukung pencarian berdasarkan `order.code`.
- **Penyeragaman Cetak Struk Kasir & Pesanan (13 Des 2026)**:
  - `apps/web/src/components/merchant/thermal-receipt.tsx`: mengekstrak `PrinterStatusBar`, `ThermalReceiptCard`, dan `ReceiptPrintActions` (Cetak via Browser + Cetak Bluetooth + Atur printer) agar dipakai bersama.
  - `order-detail.tsx`, `pos-checkout.tsx`, dan `pos-history.tsx`: kini menggunakan pratinjau struk thermal lengkap (header toko + info transaksi & pelanggan rata kiri) serta opsi cetak Browser & Bluetooth yang identik.
- **Keamanan Pesanan di `/pedagang/lainnya` (13 Des 2026)**:
  - `apps/web/src/components/merchant/settings/more-screen.tsx`: memisahkan **Keamanan pesanan** (`BlockedNumbersSection`) menjadi tab tersendiri (`Keamanan`, `?tab=keamanan`) agar tab `Toko & Jam Buka` lebih fokus dan rapi.
  - `apps/web/src/components/merchant/settings/blocked-numbers.tsx`: menambahkan badge jumlah nomor diblokir, form 2 kolom responsif, empty state dengan ikon `ShieldCheck`, pencarian cepat saat > 5 nomor, tanggal blokir (`formatOrderDateTime`), tombol `Buka blokir` yang jelas, serta dialog konfirmasi (`ConfirmDialog`).

## Batas waktu batal penjualan Kasir (13 Des 2026)
- `apps/web/src/components/merchant/pos/pos-history.tsx`: menambahkan `canTakeBack(sale, now)` memakai `POS_VOID_WINDOW_HOURS` dari `@bakulanku/shared`. Tombol `Batalkan transaksi` hanya tampil untuk penjualan `selesai` yang masih dalam batas waktu; lewat batas waktu, tampil keterangan `Sudah lewat {POS_VOID_WINDOW_HOURS} jam, tidak bisa dibatalkan lagi. Untuk koreksi, catat di buku kas.`. Dialog batal menampilkan batas pukul `HH.MM` bila sisa waktu < 3 jam, dan bila API menjawab 409 `lewat_batas_waktu`, pesan server ditampilkan apa adanya lalu daftar dimuat ulang.
- `apps/web/e2e/kasir.spec.ts`: memperbarui helper `sale` memakai waktu sekarang agar tes histori tetap valid, serta menambah skenario e2e untuk penjualan baru (tombol tampil) vs penjualan 3 hari lalu (tombol hilang, keterangan tampil).

## Pesan WhatsApp: sisa pekerjaan selesai, dan batas waktu batal penjualan Kasir (13 Des 2026)
- **Pesan yang dikirim worker sendiri** (pesanan kedaluwarsa, pengingat bon, pengingat tagihan) kini ikut melapor ke kartu "Pengiriman WhatsApp" lewat `report` di `scheduledTasks`. Kegagalan dibedakan: sesi terputus, timeout, 5xx, dan kunci ditolak (401/403) dianggap masalah gateway; nomor yang tidak dikenal atau permintaan yang ditolak (400/404/422) tidak (`isGatewayFault`).
- **Daftar pesan gagal untuk admin**: `GET /v1/admin/whatsapp-failures`, 50 terakhir, disimpan di Redis `bk:wa:gagal` (3 hari). Isinya hanya waktu, jenis pesan, id toko (dijadikan nama toko oleh API), dan kode alasan (misal `SESSION_UNAVAILABLE`, `EXPIRED`); tidak ada nomor dan tidak ada isi pesan. Tampil di ringkasan admin sebagai "Pesan WhatsApp yang gagal terkirim", hanya bila ada isinya.
- **Batas waktu batal penjualan Kasir**: `POS_VOID_WINDOW_HOURS = 24` (`packages/shared/src/constants.ts`). API menolak pembatalan lebih dari 24 jam sesudah penjualan dengan 409 `lewat_batas_waktu` (penolakan masuk audit log). Riwayat Kasir menyembunyikan tombol "Batalkan transaksi" dan menulis keterangan; koreksi sesudahnya lewat buku kas (`kas.koreksi`). Ubah satu konstanta itu bila PO mau jendela lain.
- Spec `admin-ringkasan` diperbaiki (tautan "Buka antrean", batas target sentuh hanya di `main`, tautan masuk). Kartu statistik admin tidak lagi melebar di 360px (`min-w-0`, keterangan boleh membungkus).
- **Header Detail Pesanan Pedagang (`/pedagang/pesanan/[orderId]`, 13 Des 2026)**:
  - `apps/web/src/components/merchant/page-header.tsx`: menambahkan prop opsional `titleExtra` pada `PageHeader`.
  - `apps/web/src/components/merchant/orders/order-detail.tsx`: menampilkan nomor HP pembeli sebagai pill di samping nama pemesan (`titleExtra`) dan menonjolkan kode booking (`order.code`) dalam ukuran besar (`text-base sm:text-lg font-extrabold tracking-wider`) di atas ringkasan meta pesanan.
- **Tab & Histori Kasir (`/pedagang/kasir`, 13 Des 2026)**:
  - `apps/web/src/components/merchant/pos/pos-screen.tsx`: tab Kasir/Histori Transaksi diganti tab garis bawah (2 kolom sama lebar di HP) dengan badge jumlah transaksi selesai hari ini.
  - `apps/web/src/components/merchant/pos/pos-history.tsx`: tiga kartu ringkasan memakai `AdminStatCard` standar (sama dengan menu Produk, sekaligus bisa diklik untuk filter status); satu baris alat (cari, tanggal, status dropdown); jumlah per halaman dipindah ke bawah bersama pagination; tabel ringkas di tablet/desktop dan kartu dua baris di HP; aksi `Batalkan transaksi` dipindah ke menu titik tiga; total transaksi dibatalkan dicoret.
- **Penyegaran Menu Pesanan (13 Des 2026)**:
  - `orders/order-board.tsx`: kartu statistik memakai `AdminStatCard` standar (sama dengan menu Produk); toolbar 1 baris dengan kotak pencarian di kiri dan filter status `AdminTabs` di kanan; tombol `Segarkan` jadi ikon; `Kode ambil` jadi tombol utama saat ada pesanan siap; tombol ikon aksi tahap (`Terima`/`Mulai siapkan`/`Tandai siap`) dan ikon langsung `Chat WhatsApp` + `Lihat detail` dengan tooltip `fixed` (`IconTip`, tidak terpotong *overflow*); baris tabel dapat diklik langsung untuk membuka drawer pratinjau; kode booking tampil di baris/kartu; judul kolom tanpa huruf kapital; drawer pratinjau disusun ulang.
  - `orders/order-detail.tsx`: `Segarkan` jadi ikon; baris `Nomor HP` di kartu Pembeli & Pengambilan.
  - `orders/cancel-sheet.tsx`: alasan cepat (chip) sebelum kolom alasan.
  - `ui/sheet.tsx`: di tablet/desktop (md+) tampil sebagai modal di tengah, di HP tetap sheet bawah (berlaku untuk semua pemakai `Sheet`).
  - `orders/pickup-screen.tsx`: judul kolom tanpa huruf kapital.

## Laporan keluar masuk barang: kontrak API (13 Des 2026)
- `GET /v1/merchant/stores/:storeId/stock/report?from&to` (izin `stok.lihat`, fitur baru `stock_report`: **hanya Pedagang dan Juragan**, Pemula ditolak 403 `fitur_paket`; keputusan PO 13 Des 2026). Periode paling lama 366 hari, hari menurut zona waktu toko; tanpa `from`/`to` = bulan berjalan sampai hari ini.
- Per produk (satuan dasar): `opening` (stok awal), `received` (masuk), `sold` (keluar, termasuk penjualan Kasir dan pesanan), `damaged` (rusak), `adjustment` (penyesuaian bertanda: stok opname, koreksi hitung, penjualan Kasir yang dibatalkan), `closing`. Selalu `opening + received - sold - damaged + adjustment = closing`. Produk yang tidak bergerak dan tidak punya stok tidak muncul. Hanya jumlah, tanpa nilai modal.
- Tanpa perubahan skema. Layar belum ada: tugas BK-FE (Antigravity), kontrak sudah beku (`docs/openapi.json`, `apps/web/src/lib/api/endpoints.ts` `getStockReport` sudah ada). Ekspor Excel untuk laporan ini belum ada (`excel_export` hanya Juragan).

## Laporan keluar masuk barang: layar (13 Des 2026)
- Halaman `/pedagang/laporan-stok` (`apps/web/src/app/(pedagang)/pedagang/laporan-stok/page.tsx`, `layout.tsx`) dan komponen `StockReportScreen` (`apps/web/src/components/merchant/stock-report/stock-report-screen.tsx`): pemilih periode (`Bulan ini`, `7 hari terakhir`, `Bulan lalu`, serta tanggal `Dari`/`Sampai` maks 366 hari), pencarian nama produk, 2 kartu ringkasan (`Produk bergerak`, `Stok akhir 0 atau minus`), tabel desktop (`tabular-nums`, satuan dasar, badge `Minus`), serta kartu 2 kolom untuk HP 360px tanpa gulir samping.
- Keadaan memuat, kosong (`Belum ada barang yang bergerak pada periode ini`), galat (`ErrorBlock` dengan `Coba lagi`), akses tanpa izin `stok.lihat`, dan paket Pemula (`UpgradeHint` tanpa memanggil API).
- Tautan masuk `Laporan stok` ditambahkan di `merchant-shell.tsx` dan `more-screen.tsx` (hanya tampil bila izin `stok.lihat` dan `canUse('stock_report', storePlan(store))`).
- Tes e2e baru: `apps/web/e2e/laporan-stok.spec.ts` (belum dijalankan di sesi ini karena pembatasan tanpa perintah shell; perlu dijalankan lewat `pnpm check` / `test:e2e`).

## Ekspor laporan stok (13 Des 2026)
- `GET /v1/merchant/stores/:storeId/stock/export?from&to` (izin `stok.lihat`, fitur `excel_export` = **hanya Juragan**, 10 per 10 menit): berkas `stok-<dari>-<sampai>.xlsx` berisi sheet "Ringkasan" (nama toko, periode, jumlah barang) dan "Stok per barang" (satuan, stok awal, masuk, keluar, rusak, penyesuaian, stok akhir; jumlah berupa angka dengan tiga desimal). Hanya jumlah, tanpa nilai modal. `xlsx.ts` mendapat sel jumlah desimal (`{ quantity }`).
- Web (`apps/web`): `cash-export.ts` dirapikan dengan helper umum `downloadExcel` plus `downloadStockExcel(storeId, range)` (tes unit di `test/stock-export.test.ts`); `StockReportScreen` mendapat tombol **Unduh Excel** dan **Cetak** (`window.print`, tata letak cetak A4 dengan header judul/toko/periode serta tabel penuh semua produk tanpa kartu HP dan navigasi/filter disembunyikan) khusus paket Juragan, dan `UpgradeHint` (`feature="excel_export"`) untuk paket Pedagang; `e2e/laporan-stok.spec.ts` diperbarui untuk skenario Juragan & Pedagang (belum dijalankan di sesi ini karena pembatasan tanpa perintah shell).

## Toko baru: masa percobaan (13 Des 2026, migrasi 0040)
- Keputusan PO: toko baru belum "terpercaya" sampai ada **satu pesanan selesai dari pembeli lain** (bukan nomor toko itu sendiri, bukan nomor anggotanya, bukan penjualan Kasir). Fungsi DB `toko_terpercaya(toko)`.
- Selama belum terpercaya: tidak muncul di "Cari lapak" (`cari_lapak` diperbarui) dan tidak bisa menerima bayar di muka (`toko_bisa_bayar_di_muka` diperbarui, API 409 `bayar_di_muka_belum_tersedia`). Tautan toko, bayar saat ambil, dan Kasir tetap normal.
- `GET /v1/stores/:slug` punya field baru `acceptsPrepay`; layar pembeli menyembunyikan pilihan "Bayar di muka" bila false.
- Harness tes: `h.store(slug)` otomatis terpercaya; `h.store(slug, { vouched: false })` untuk toko baru. Tes: `new-store-trial.test.ts`.

## Bukti pendaftaran pedagang (13 Des 2026, migrasi 0041)
- Pendaftaran baru wajib mengirim **los/blok** (`stall`), satu **foto lapak** (`POST /v1/merchant-registrations/:id/photo`, JPEG/PNG/WebP maks 5 MB, dikirim sebelum kode OTP diperiksa; `verify` menolak 409 `foto_belum_ada` tanpa foto, kode tidak terpakai), dan boleh mengirim **titik lokasi** (`location: { latitude, longitude }`, keduanya atau tidak sama sekali).
- Foto disimpan privat di disk yang sama dengan bukti bayar (`proofs`), hanya dibaca admin (`GET /v1/admin/merchant-registrations/:id/photo`), dan **dihapus saat pendaftaran ditolak**. Saat disetujui, los dan titik pindah ke toko (`toko.los`, `toko.lintang/bujur`).
- Antrean admin: `stall`, `location`, `hasPhoto`, dan petunjuk baru `perangkat_sama` (alamat yang sama dalam 24 jam; yang disimpan hanya hash HMAC `jejak_perangkat`, tidak pernah alamat IP) dan `tanpa_titik_lokasi`.
- Tes: `admin.test.ts` ("evidence of a new merchant"), `registration.test.ts` ("the photo of the stall"), helper `test/stall-photo.ts`.
- **Web (BK-FE, 13 Des 2026):**
  - Pendaftaran (`registration-form.ts`, `registration-form.tsx`, `stall-photo.ts`, `stall-photo-step.tsx`, `sign-up-flow.tsx`, `signup-steps.ts`): kolom wajib `Los atau blok` (`stall`, 1–40 huruf), blok opsional `Lokasi lapak` (`Pakai lokasi saya sekarang` via `navigator.geolocation.getCurrentPosition`, `Lokasi tersimpan` + `Hapus`, pesan ramah non-pemblokir bila gagal), dan langkah foto lapak sebelum kode WhatsApp (kompresi canvas sisi terpanjang 1600 px JPEG kualitas ~0,8, pratinjau, `Ganti foto`, penanganan galat `foto_tidak_valid`/`foto_terlalu_besar`/jaringan, serta kembali ke langkah foto saat `409 foto_belum_ada`).
  - `lib/api/endpoints.ts`: entri `merchantRegistrationPhoto` dan `adminRegistrationPhoto` sesuai kontrak.
  - Antrean admin (`registration-warnings.tsx`, `registration-table.tsx`, `registration-queue.tsx`, `registration-sheet.tsx`): tampilkan los, foto lapak (klik untuk memperbesar, atau `Tidak ada foto`), tautan `Lihat di peta` ke OpenStreetMap (`Tanpa lokasi` bila null), dan teks petunjuk `perangkat_sama` serta `tanpa_titik_lokasi` tanpa alamat IP.
  - Tes & e2e diperbarui (`test/registration-form.test.ts`, `e2e/mock-api.ts`, `e2e/signup.spec.ts`, `e2e/admin.spec.ts`, `e2e/admin-layar.spec.ts`); belum dijalankan di sesi ini karena pembatasan tanpa perintah shell.
- **Modal OTP di Lacak Pesanan (`/lacak`, 14 Des 2026)**:
  - `apps/web/src/app/lacak/find-orders.tsx`: mengubah langkah verifikasi kode OTP pada fitur *Lupa kode pesanan?* dari input teks inline menjadi modal responsif (`Sheet` + `OtpStep compact`) dengan 6 kotak angka, hitung mundur kirim ulang, serta info nomor WhatsApp tujuan; alur `/daftar` tetap seperti sebelumnya.
- **Header & Tombol Halaman Daftar (`/daftar`, 14 Des 2026)**:
  - `apps/web/src/app/daftar/page.tsx`: mengganti `PublicHeader` dengan `LandingHeader` (`activePath="/daftar"`) agar seragam dengan halaman landing dan masuk, serta menghapus tombol `Daftar lewat WhatsApp` (`SignUpByWhatsApp`).
- **Full Page Login Admin & Lebar Halaman Publik (14 Des 2026)**:
  - `apps/web/src/app/(admin)/admin/masuk/page.tsx`: mengubah tata letak login admin dari kartu terpusat (`max-w-4xl`) menjadi *split-screen full page* (`min-h-dvh w-full lg:grid-cols-12`) dengan catatan keamanan rata tengah vertikal di panel kiri, tetap responsif di HP/tablet.
  - `apps/web/src/app/cari/page.tsx` & `apps/web/src/app/lacak/page.tsx`: menyamakan lebar container utama menjadi `max-w-7xl px-4 sm:px-6 lg:px-10` seperti landing page.
- **Lebar Halaman Toko Publik (`/[slugToko]`, 14 Des 2026)**:
  - `apps/web/src/components/buyer/store-front.tsx`: menyamakan lebar container utama menjadi `max-w-7xl px-4 sm:px-6 lg:px-10` seperti landing page, tetap responsif di HP dan tablet.
- **Pembaruan Kasir & Histori Transaksi (`/pedagang/kasir`, 14 Des 2026)**:
  - `apps/web/src/components/merchant/pos/pos-screen.tsx`: menyamakan kotak pencarian barang dengan gaya halaman Pesanan (ikon di kiri, tanpa label di atas, tooltip `title`); menghapus drawer pilihan barang (`PosPicker`) sehingga mengetuk kartu langsung menambahkan barang ke keranjang; menampilkan pilihan satuan langsung di dalam kartu/daftar bila produk memiliki lebih dari satu satuan.
  - `apps/web/src/components/merchant/pos/pos-history.tsx`: menyamakan tata letak kartu tabel dengan menu Pesanan (toolbar 1 baris pencarian + tanggal di kiri dan `AdminTabs` di kanan, header tabel bersih, baris dapat diklik untuk pratinjau struk); menempatkan tombol aksi langsung (`Cetak struk` & `Batalkan transaksi`) dengan tooltip `fixed` (`IconTip`, tanpa menu titik tiga); membatasi pembatalan transaksi hanya dalam 10 menit sejak transaksi selesai.
- **Produk, Tambah Barang, & Harga Hari Ini (14 Des 2026)**:
  - `apps/web/src/components/merchant/products/product-list-screen.tsx`: kartu statistik `AdminStatCard` dapat diklik untuk memfilter (`Semua`, `Produk aktif`, `Perlu perhatian stok`); toolbar pencarian & dropdown kategori disamakan dengan menu Pesanan tanpa label di atas dan memakai tooltip `title`.
  - `apps/web/src/lib/products/form.ts`: menambahkan pilihan satuan dasar `ons` dan `gram` untuk produk timbang (`BASE_UNITS.timbang`).
  - `apps/web/src/components/merchant/products/daily-prices-screen.tsx`: menambahkan 3 kartu statistik `AdminStatCard` (`Barang harian`, `Sudah dicek`, `Belum dicek`) serta menyamakan kotak pencarian dengan menu Pesanan tanpa label di atas dan memakai tooltip `title`.
- **Kas Harian & Laporan Bulanan (`/pedagang/kas` & `/pedagang/kas/laporan`, 14 Des 2026)**:
  - `apps/web/src/components/merchant/cash/cash-screen.tsx`: memindahkan kartu statistik `AdminStatCard` (`grid-cols-2 gap-4 xl:grid-cols-4`, seragam dengan menu Pesanan) tepat di bawah `PageHeader` dan menaruh `CashSubnav` di bawah kartu statistik.
  - `apps/web/src/components/merchant/cash/cash-report-screen.tsx`: memindahkan 4 `AdminStatCard` tepat di bawah `PageHeader`, menaruh `CashSubnav` & filter periode `AdminTabs` di bawah kartu statistik, memindahkan tombol `Unduh Excel` ke sisi kanan `PageHeader`, serta menghapus banner penjelasan dan tombol tautan `Lihat laporan untung rugi`.
- **Standarisasi Untung Rugi, Lainnya, Bon, Kulakan, Opname, & Laporan Stok (14 Des 2026)**:
  - `apps/web/src/components/merchant/cash/profit-screen.tsx`: memindahkan 4 `AdminStatCard` (`grid-cols-2 gap-4 xl:grid-cols-4`) ke bawah `PageHeader` dan meletakkan `CashSubnav` + `AdminTabs` di bawah kartu statistik.
  - `apps/web/src/components/merchant/settings/more-screen.tsx`: menyamakan gaya tab pengaturan dengan `CashSubnav` (`inline-flex flex-wrap rounded-xl border bg-card p-1`).
  - `apps/web/src/components/merchant/bon/bon-screen.tsx`: kartu statistik `AdminStatCard` interaktif (`Semua`, `Masih bon`) serta kotak pencarian tanpa label di atas dengan tooltip `title`.
  - `apps/web/src/components/merchant/purchasing/purchasing-screen.tsx`: kartu statistik `AdminStatCard` interaktif dan kotak pencarian tanpa label di atas dengan tooltip `title`.
  - `apps/web/src/components/merchant/stock-take/stock-take-screen.tsx`: kotak pencarian hitung & konfirmasi tanpa label di atas dengan tooltip `title`, serta kartu statistik riwayat interaktif.
  - `apps/web/src/components/merchant/stock-report/stock-report-screen.tsx`: memindahkan tombol `Unduh Excel` & `Cetak` ke kanan `PageHeader`, meletakkan kartu statistik tepat di bawah `PageHeader`, serta menyatukan filter pencarian, tanggal, dan bulan (`type="month"`) ke dalam toolbar kartu tabel.
- **Penyempurnaan Detail Pesanan (`/pedagang/pesanan/[orderId]`, 14 Des 2026)**:
  - `apps/web/src/components/merchant/orders/order-detail.tsx`: memindahkan `Ringkasan Pembayaran` (dan aksi utama) ke atas `Pembeli & Pengambilan` pada kolom kanan yang sticky di desktop (`lg:sticky lg:top-6`), menambahkan baris footer total pada kartu `Rincian Barang`, menyederhanakan `Pembeli & Pengambilan` tanpa pengulangan nama/HP, menghubungkan stepper progres dengan garis horizontal (serta banner khusus saat dibatalkan), dan menambahkan *sticky action bar* di layar HP.
  - `apps/web/src/components/merchant/orders/confirm-form.tsx` & `substitute-sheet.tsx`: mengubah `ConfirmForm` menjadi 2 kolom responsif (`lg:grid-cols-12`) tanpa pembungkus kartu luar yang kosong, melengkapi panel kanan dengan ringkasan status barang, cara bayar, perkiraan awal, catatan pembeli, serta menyandingkan tombol `Batalkan pesanan` dengan `Kirim total ke ...`; merapikan kolom pencarian di `SubstituteSheet`.
  - `apps/web/src/components/merchant/orders/cancel-sheet.tsx`: menambahkan catatan peringatan dengan ikon `AlertTriangle` di bagian atas modal.
- **Filter Tanggal Seragam (`DateStepperFilter`, 14 Des 2026)**:
  - `apps/web/src/components/merchant/date-stepper.tsx`: mengekstrak komponen kapsul `< Hari ini · Sen, 14 Des 2026 >` yang responsif di HP dan tablet (mengetuk label tengah membuka pemilih tanggal native untuk lompat cepat).
  - `cash-screen.tsx`, `pos-history.tsx`, & `stock-report-screen.tsx`: seluruh filter tanggal di menu pedagang kini memakai `DateStepperFilter` yang seragam.
- **Pengambilan Barang Bayar di Muka (`/pedagang/pesanan/ambil`, 14 Des 2026)**:
  - `apps/web/src/components/merchant/orders/pickup-screen.tsx`: bila pesanan sudah dibayar di muka (`paymentMethod === 'qris'`), menampilkan status hijau *Sudah lunas di muka (Transfer / QRIS)* tanpa meminta pilihan `Tunai` / `QRIS di lapak` lagi dan tombol berubah menjadi `Serahkan barang`; juga merapikan label `Kode ambil (4 angka)` agar tidak ikut merenggang.
- **Dashboard Admin (`/admin/ringkasan`, 14 Des 2026)**:
  - `apps/web/src/components/admin/summary.tsx`: menyeimbangkan KPI strip menjadi 4 kartu (`Perlu diperiksa`, `Toko aktif`, `Pengguna terdaftar`, `Percobaan ditolak`), mempertahankan `Grafik Pendaftaran Pedagang` dan `Sebaran Paket Toko`, serta mengganti grafik progress-bar duplikat dengan panel `Kesehatan WhatsApp` (`WhatsappHealthWidget`) sejajar dengan `Status Operasional Toko`. Grafik aktivitas transaksi harian & toko aktif harian belum ditambahkan karena tabel `pesanan` dibatasi RLS untuk `admin_platform` (`0001_security.sql`) sehingga memerlukan persetujuan PO untuk perubahan skema/RLS.
- **Grafik Aktivitas Transaksi Harian & Toko Aktif Harian di Dashboard Admin (14 Des 2026 — dengan persetujuan PO)**:
  - **Catatan untuk Agent Backend (`BK-BE`)**:
    - `packages/db/migrations/0042_admin_daily_activity.sql` (+ `meta/_journal.json` idx 42): menambahkan fungsi `SECURITY DEFINER` `admin_daily_platform_activity(p_from timestamptz, p_to timestamptz)` yang dijaga `WHERE app_is_admin()` dan mengembalikan `(day text, transactions integer, active_stores integer)` dari tabel `pesanan` (non-`dibatalkan`) dalam zona waktu `Asia/Jakarta`, tanpa nominal uang maupun detail toko/pembeli. Hak eksekusi diberikan hanya kepada role `bakulanku_app`. **Jalankan `pnpm db:migrate` pada DB lokal/staging.**
    - `packages/shared/src/api.ts`: menambahkan field `dailyActivity` (array `{ date, transactions, activeStores }`) pada schema `adminSummary` dan meregenerasi `docs/openapi.json` + `docs/api.md` lewat `pnpm openapi`.
    - `apps/api/src/routes/admin-summary.ts`: memanggil `admin_daily_platform_activity` untuk 7 hari terakhir (WIB) dan mengisi hari tanpa transaksi dengan `0`.
  - **Frontend & E2E**:
    - `apps/web/src/components/admin/summary.tsx`: menambahkan `DailySeriesChart` untuk **Grafik Aktivitas Transaksi Harian** dan **Grafik Toko Aktif Harian** di bawah `Grafik Pendaftaran Pedagang` & `Sebaran Paket Toko`.
    - `apps/web/e2e/admin-ringkasan.spec.ts`: melengkapi fixture `summary` dengan `dailyActivity`.
- **Penyeragaman UI Role Admin (14 Des 2026)**:
  - `apps/web/src/app/(admin)/admin/admin-screen.tsx`: halaman error/gagal muat role admin (`gate.state === 'failed'`) kini memakai lebar penuh (`isWideContent`) sama seperti halaman non-admin, tidak lagi terkungkung `max-w-md`.
  - `apps/web/src/components/admin/admin-shell.tsx`: menambahkan `AdminHeaderContext` dan hook `useAdminRefresh` agar setiap halaman admin dapat menampilkan tombol `Segarkan` di sisi kanan `PageHeader` serta catatan waktu/keterangan tepat di bawah deskripsi `PageHeader`.
  - `apps/web/src/components/admin/summary.tsx`: memindahkan tombol muat ulang (diganti menjadi `Segarkan`) ke kanan `PageHeader` dan keterangan `Angka per ... · "Hari ini" menurut WIB` ke bawah deskripsi `PageHeader`, menghapus kartu terpisah di atas KPI.
  - `apps/web/src/app/(admin)/admin/registration-queue.tsx`, `apps/web/src/components/admin/plan-request-queue.tsx`, `apps/web/src/components/admin/directory.tsx`, & `apps/web/src/components/admin/audit-log.tsx`: memindahkan tombol `Segarkan` ke `PageHeader` (dan catatan WIB/pembaruan ke bawah deskripsi `PageHeader`), serta menyeragamkan kotak pencarian (`<Search>` + tombol hapus `<X>`, tanpa label di atas, tooltip `title`) dan dropdown filter `<select>` mengikuti pola halaman `Pesanan` non-admin.
  - `apps/web/src/app/(admin)/admin/settings-form.tsx`: menyesuaikan layout tab pada `/admin/pengaturan` (`SettingsTabs`) agar seragam dengan `CashSubnav` (`inline-flex w-full flex-wrap items-center gap-1 rounded-xl border border-border bg-card p-1 sm:w-auto`).
- **Penyeragaman Tab Bar Full-Width & Garis Kartu Statistik (14 Des 2026)**:
  - `apps/web/src/app/(admin)/admin/settings-form.tsx`, `apps/web/src/components/merchant/pos/pos-screen.tsx`, & `apps/web/src/components/merchant/settings/more-screen.tsx`: menyeragamkan container tab menjadi full-width pill bar (`flex w-full flex-wrap items-center gap-1 rounded-xl border border-border bg-card p-1`) seperti `CashSubnav` di Kas Harian.
  - `apps/web/src/components/admin/stat-card.tsx`: menyamakan tinggi garis pembatas bawah (`border-t`) pada `AdminStatCard` yang memiliki tautan aksi (`Serahkan ->` di menu Pesanan) dengan memakai `-my-4 min-h-12` agar tinggi visual baris footer sejajar tanpa mengurangi area sentuh 48px.
- **Mode Peta (OpenStreetMap + Leaflet) pada Halaman Cari Lapak (`/cari`, 14 Des 2026)**:
  - **Kontrak & Backend (`BK-BE`)**:
    - `packages/shared/src/api.ts`: menambahkan field `latitude` (`number | null`) dan `longitude` (`number | null`) pada `storeSearchResult.items`, serta meregenerasi `docs/openapi.json` dan `docs/api.md` lewat `pnpm openapi`.
    - `apps/api/src/routes/public-store.ts`: pada `GET /v1/search/stores`, mengambil kolom `latitude` & `longitude` dari tabel `toko` (`status = 'aktif'`) untuk setiap hasil `cari_lapak` dan menyertakannya di respons JSON.
  - **Frontend**:
    - `apps/web/package.json`: menambahkan `leaflet` dan `@types/leaflet`.
    - `apps/web/src/components/cari/stores-map.tsx`: komponen peta interaktif OpenStreetMap (client-only) dengan pin SVG kustom BakulanKu, popup detail lapak & tautan `Kunjungi lapak →`, auto-fit bounds, dan sinkronisasi pilihan dengan daftar lapak.
    - `apps/web/src/app/cari/search-stores.tsx`: menambahkan toggle **Daftar | Peta**; pada mode Peta menampilkan layout split 2 kolom di desktop (daftar lapak di kiri, peta interaktif di kanan) dan peta di atas daftar pada layar HP/tablet.
- **Halaman Error Seragam Tanpa Sidebar & PageHeader (14 Des 2026)**:
  - `apps/web/src/components/admin/admin-shell.tsx` & `apps/web/src/app/(admin)/admin/admin-screen.tsx`: menambahkan prop `showPageHeader` (diisi `gate.state !== 'failed'`) pada `AdminShell` sehingga saat gagal muat di portal admin, sidebar dan kartu `PageHeader` tidak tampil — seragam dengan portal pedagang (`merchant-store.tsx`).
- **Header Seragam, Mode Terang/Gelap/Otomatis, & Halaman Profil User (14 Des 2026)**:
  - **Tema (Terang, Gelap, Otomatis Perangkat)**:
    - `apps/web/src/app/globals.css`: menambahkan palet `:root.dark` serta token `--sidebar` / `--sidebar-foreground` agar sidebar tetap gelap dan kontras di mode terang maupun gelap.
    - `apps/web/src/components/theme-provider.tsx`, `apps/web/src/components/theme-toggle.tsx`, & `apps/web/src/app/layout.tsx`: menyediakan `ThemeProvider`, tombol pengalih tema bulat (`Terang`, `Gelap`, `Otomatis`), dan skrip inisialisasi bernonce untuk mencegah kedipan tema saat muat.
  - **Header Seragam di Semua Role**:
    - `apps/web/src/components/admin/admin-shell.tsx`, `apps/web/src/components/merchant/merchant-shell.tsx`, & `apps/web/src/components/public-header.tsx`: menyeragamkan header dengan badge role + nama halaman di kiri, serta tombol bulat pengalih tema, lonceng notifikasi, dan avatar inisial user (menu dropdown: nama, nomor/info, role, `Profil Saya`, `Pengaturan`, `Unduh Aplikasi`, `Keluar`) di kanan.
  - **Endpoint & Halaman Profil User**:
    - `packages/shared/src/api.ts`, `apps/api/src/routes/contract.ts`, `apps/api/src/routes/auth.ts`, `apps/api/src/routes/store-settings.ts`, & `apps/web/src/lib/api/endpoints.ts`: menambahkan `PATCH /v1/me` (ubah nama pengguna, tanpa nomor HP) dan `GET`/`PATCH /v1/merchant/stores/:storeId/profile` (ubah nama lapak, pasar, los/alamat lapak, kategori, dan titik koordinat peta); meregenerasi `docs/openapi.json` dan `docs/api.md`.
    - `apps/web/src/app/(pedagang)/pedagang/profil/page.tsx` (`MerchantProfileScreen` + `LocationPickerMap`), `apps/web/src/app/(admin)/admin/profil/page.tsx` (`AdminProfilePanel`), dan `apps/web/src/app/(pembeli)/akun/page.tsx` (`AccountProfileScreen`).
- **Sidebar Profil Semua Role & Google Maps Tile Layer + CSP (14 Des 2026)**:
  - `apps/web/src/components/merchant/merchant-shell.tsx`, `apps/web/src/app/(admin)/admin/admin-screen.tsx`, & `apps/web/src/components/admin/admin-shell.tsx`: menambahkan menu **Profil Saya** ke sidebar role Pedagang (`QUICK_LINKS`) dan role Admin (`SECTIONS.profile`).
  - `apps/web/src/lib/csp.ts` & `apps/web/test/csp.test.ts`: mengizinkan domain tile peta (`https://*.google.com https://*.googleapis.com https://*.gstatic.com https://*.tile.openstreetmap.org`) pada `img-src` agar peta tampil tanpa diblokir CSP.
  - `apps/web/src/components/cari/stores-map.tsx` & `apps/web/src/components/profile/location-picker-map.tsx`: memakai tile layer **Google Maps** (`mt{0..3}.google.com`) serta tautan langsung `Google Maps` di popup lapak.
- **Izin Kolom Koordinat Lapak (`0043_toko_location_grant.sql`, 14 Des 2026 — dengan persetujuan PO)**:
  - `packages/db/migrations/0043_toko_location_grant.sql` (+ `meta/_journal.json` idx 43): menambahkan `GRANT UPDATE (lintang, bujur) ON toko TO bakulanku_app;` agar pembaruan titik koordinat peta dari `PATCH /v1/merchant/stores/:storeId/profile` tidak ditolak PostgreSQL.
  - `apps/web/src/components/merchant/profile/merchant-profile-screen.tsx`: hanya mengirim `latitude` & `longitude` bila berubah dari data awal.
- **Penyempurnaan UI Menu Profil Semua Role (14 Des 2026)**:
  - `apps/web/src/components/profile/profile-section.tsx`: menambahkan komponen `ProfileSection` bergaya Settings Row (judul/konteks di kiri 4 kolom, kartu form di kanan 8 kolom).
  - `apps/web/src/components/profile/user-profile-card.tsx`, `apps/web/src/components/admin/admin-profile-panel.tsx`, & `apps/web/src/components/profile/account-profile-screen.tsx`: memakai `ProfileSection`, deteksi perubahan (*dirty state*) dengan tombol `Reset` & `Simpan Profil`, serta section tambahan `Keamanan & Sesi Admin` / `Pintasan Akun`.
  - `apps/web/src/components/merchant/profile/merchant-profile-screen.tsx`: menerapkan 3 section (`Identitas Akun`, `Informasi Lapak`, `Lokasi & Titik Peta`), tautan `Lihat Lapak Publik` di `PageHeader`, tab pill full-width (`Data Diri` | `Lapak & Lokasi`) pada layar HP/tablet, toggle lipat untuk input koordinat manual, serta *dirty state* dengan tombol `Reset` & `Simpan Perubahan Lapak`.
- **Halaman `/cari` Mode Google Maps Penuh (14 Des 2026)**:
  - `apps/web/src/app/cari/page.tsx`, `apps/web/src/components/cari/stores-map.tsx`, & `apps/web/src/app/cari/search-stores.tsx`: mengubah `/cari` menjadi kanvas Google Maps penuh dengan *floating search pill*, *floating filter chips* (`Pasar`, `Buka sekarang`, jumlah lapak, `Mode Daftar`), auto-zoom ke lokasi GPS pengunjung (dengan tombol *Lokasi saya*), pin berikon BakulanKu berlabel nama lapak, serta alur klik 2 langkah (klik pertama memusatkan peta + membuka kartu pratinjau lapak, klik kedua / tombol `Kunjungi Lapak` mengarahkan ke `/[slugToko]`).
- **Visibilitas Lokasi Publik & Penanganan `nama_toko_dipakai` (14 Des 2026 — BK-FE)**:
  - `apps/web/src/components/signup/registration-form.tsx`: memperbarui teks lokasi lapak menjadi jujur bahwa titik lokasi tampil di peta "Cari lapak" agar pembeli bisa menemukan lapak Anda, boleh dikosongkan, dan bisa diubah nanti di Profil (teks foto lapak di `stall-photo-step.tsx` tetap).
  - `apps/web/src/lib/registration-form.ts`, `apps/web/src/components/signup/registration-form.tsx`, & `apps/web/src/components/merchant/profile/merchant-profile-screen.tsx`: menambahkan `storeNameErrorMessage` dan menampilkan galat 409 `nama_toko_dipakai` di bawah kolom nama toko/lapak (bukan galat umum), serta tetap di langkah formulir pada pendaftaran. Antrean admin (`registration-sheet.tsx`) tetap membuka sheet dan menampilkan pesan API saat persetujuan ditolak dengan `nama_toko_dipakai`.
  - `apps/web/test/registration-form.test.ts`, `apps/web/e2e/signup.spec.ts`, & `apps/web/e2e/admin.spec.ts`: memperbarui/menambah tes unit dan spec e2e terkait (belum dijalankan di sesi ini karena pembatasan tanpa perintah shell).

## Nama lapak unik, audit profil lapak, koordinat publik (14 Des 2026, migrasi 0044)
- Keputusan PO: **dua lapak tidak boleh bernama sama** (huruf besar/kecil dan spasi ganda diabaikan). Ditolak 409 `nama_toko_dipakai` saat daftar, saat admin menyetujui, saat lapak ganti nama, dan saat menambah lapak tambahan. Indeks unik `toko_nama_unik` (migrasi 0044) menjaga bila dua permintaan datang bersamaan; migrasi berhenti dengan daftar nama bila data sudah punya kembar (ubah dulu secara manual). Pendaftaran yang ditolak atau masih menunggu tidak dihitung sebagai nama terpakai.
- `PATCH /v1/merchant/stores/:id/profile` (hanya pemilik: `toko.pengaturan` tidak bisa diberikan ke karyawan) mencatat `toko.profil_diubah` di `audit_log` (kategori `pengaturan`): nilai lama dan baru untuk nama, los, pasar, kategori, dan titik; penolakan (pasar tidak ada, nama terpakai) juga dicatat. Tanpa perubahan, tidak ada catatan.
- Titik lokasi lapak **tampil publik** di peta "Cari lapak" (keputusan PO); teks pendaftaran sudah menyebut itu. Foto lapak tetap hanya untuk admin.
- Tes baru: `store-profile.test.ts` (profil lapak dan `PATCH /v1/me`), `admin-summary.test.ts` (aktivitas harian dan fungsi `admin_daily_platform_activity`), `admin.test.ts` ("one name for one stall"), `stalls.test.ts`.
- **Blokir nomor di pesanan berjalan & saran link toko admin (14 Des 2026 — BK-FE)**:
  - `apps/web/src/components/merchant/orders/block-number-button.tsx` & `apps/web/src/components/merchant/orders/order-detail.tsx`: menampilkan `BlockNumberButton` di kartu `Pembeli & Pengambilan` untuk setiap pesanan berjalan (`status !== 'selesai' && status !== 'dibatalkan'`) bagi pemilik (`toko.pengaturan`), tanpa duplikasi dengan kotak `Menunggu pembeli`, serta memakai `ConfirmDialog` konfirmasi singkat sebelum memanggil `POST blocked-numbers`.
  - `apps/web/src/lib/api/endpoints.ts` & `apps/web/src/app/(admin)/admin/registration-sheet.tsx`: menambahkan entri `adminSlugSuggestions`, mengambil saran link toko saat sheet persetujuan dibuka untuk pendaftaran menunggu (mengisi kolom dengan saran pertama dan menampilkan saran lain sebagai tombol `Pakai: ...` >= 48px), fallback senyap ke `suggestSlug` lokal bila gagal, dan memuat ulang saran saat ditolak `409 slug_dipakai`.
  - `apps/web/e2e/pesanan.spec.ts` & `apps/web/e2e/admin.spec.ts`: memperbarui fixture dan menambah skenario e2e terkait (belum dijalankan di sesi ini karena pembatasan tanpa perintah shell).
- **Harga paket dinamis dari admin di landing, Syarat Layanan, & Bantuan (15 Des 2026 — BK-FE)**:
  - `apps/web/src/lib/use-plan-prices.ts` & `apps/web/src/components/plan-price.tsx`: menambahkan hook `usePlanPrices` (cache modul sekali muat untuk `GET /v1/plan-prices` via `getPublicPlanPrices`), fungsi murni `resolvePlanPrice` dan `formatHelpPlanPrices`, serta komponen `PlanPrice` dan `PlanPriceSentence`. Pemula selalu `Gratis` (`selamanya`), paket berbayar menampilkan nominal `formatRupiah` + `per bulan` (serta `atau Rp... per tahun` bila tahunan > 0), `Gratis` untuk `0`, `Harga belum diumumkan` untuk `null`, placeholder netral saat memuat tanpa lompatan tata letak, dan `Hubungi bantuan untuk harga` saat gagal.
  - `apps/web/src/content/plans.tsx`, `apps/web/src/app/page.tsx`, `apps/web/src/components/landing/plan-comparison.tsx`, & `apps/web/src/content/help.tsx`: menghapus harga tertulis (`29_000`/`29.000`, `59_000`/`59.000`) dan menggantinya dengan `PlanPrice` / `PlanPriceSentence` (`terms.tsx` memakai `PlanCards` dari `plans.tsx`).
  - `apps/web/test/plan-prices.test.ts`, `apps/web/test/info-content.test.ts`, `apps/web/e2e/landing.spec.ts`, `apps/web/e2e/landing-lcp.spec.ts`, & `apps/web/e2e/info-pages.spec.ts`: menambah tes unit dan e2e untuk ketiga keadaan harga (terisi, `0`/`null`, gagal) di landing dan Bantuan (belum dijalankan di sesi ini karena pembatasan tanpa perintah shell).
- **Menu Pencadangan Database Admin (`/admin/pencadangan`, 15 Des 2026 — BK-FE)**:
  - `apps/web/src/app/(admin)/admin/pencadangan/page.tsx`, `apps/web/src/app/(admin)/admin/admin-screen.tsx`, & `apps/web/src/components/admin/admin-shell.tsx`: menambahkan menu `Pencadangan` (ikon `DatabaseBackup`) dengan judul `Pencadangan Database` pada route `/admin/pencadangan`.
  - `apps/web/src/components/admin/backup-format.ts` & `apps/web/src/components/admin/backup-panel.tsx`: menampilkan status cadangan terakhir yang berhasil (WIB + ukuran), peringatan `stale` (`Belum ada cadangan berhasil dalam 36 jam terakhir. Periksa server.` / `Belum pernah ada cadangan`), tombol `Cadangkan sekarang` (>= 48px) dengan `ConfirmDialog`, penanganan 409 apa adanya dari API, polling tiap 10 detik saat ada item `diminta`/`berjalan` (berhenti saat selesai atau tab tersembunyi), riwayat tabel/kartu responsif, catatan jujur lokasi `/srv/data/bakulanku/backup/db` dan retensi 30 hari, serta keadaan memuat/kosong/galat.
  - `apps/web/test/backup-format.test.ts` & `apps/web/e2e/admin-pencadangan.spec.ts`: menambah tes unit helper format dan spec e2e Playwright (360px & 1365px, `stale`, minta cadangan + polling berhenti, 409, gagal muat + coba lagi; belum dijalankan di sesi ini karena pembatasan tanpa perintah shell).

- 15 Des 2026 (BE-01): izin baru `toko.blokir_nomor` (pemilik saja, sensitif, kode WhatsApp baru, audit kategori `pengaturan`) untuk `POST` dan `DELETE /blocked-numbers`; `GET` tetap `toko.pengaturan`. Tanpa migrasi (izin pemilik dihitung dari kode).

- 15 Des 2026: domain produksi diganti PO menjadi `bakulanku.bolinggo.org` (sebelumnya `bakulanku.zuhd.dev`). ID paket Android `dev.zuhd.bakulanku` tidak berubah. Berkas deploy, TWA, dan dokumen sudah disesuaikan.

- 15 Des 2026: kode OTP pendaftaran pedagang dikirim SETELAH foto lapak diterima (keputusan PO). `POST /v1/merchant-registrations` hanya menjawab `{ registrationId }`; kode diminta lewat `POST …/otp`, yang menolak 409 `foto_belum_ada` bila foto belum ada. Batas satu kode per 45 detik per nomor kini ada di permintaan kode. Tanpa migrasi.

## Nonaktifkan toko: manual oleh admin + otomatis karena tidak ada transaksi (16 Des 2026, migrasi 0050 — menunggu persetujuan PO untuk dijalankan)
- Keputusan PO: toko tanpa pesanan `selesai` dalam **90 hari** (`STORE_INACTIVE_DAYS`, `packages/shared/src/constants.ts`) nonaktif **otomatis**, bukan sekadar ditandai untuk ditinjau. Nonaktif = **hilang dari publik saja** (pencarian, peta, halaman toko, pesanan online baru); pemilik/karyawan tetap bisa login dan memakai dashboard. Admin juga bisa menonaktifkan/mengaktifkan manual dengan alasan wajib.
- Kolom baru di `toko` (lewat `packages/db/src/schema.ts` + migrasi tangan, bukan `drizzle-kit generate` — lihat catatan di migrasi): `dinonaktifkan_oleh` (`'admin_platform'` | `'sistem'`), `alasan_nonaktif`, `dinonaktifkan_pada`.
- Tiga fungsi SQL baru (`packages/db/migrations/0050_toko_nonaktif.sql`): `admin_ubah_status_toko` (dipanggil admin lewat `POST /v1/admin/stores/:targetStoreId/status`, `SECURITY DEFINER`, audit ditulis oleh handler API bukan di fungsi); `nonaktifkan_toko_pasif` (dipanggil worker tiap hari jam 04:00 WIB, `apps/worker/src/jobs/scheduled.ts`, menulis audit sendiri karena tidak ada sesi/handler API); `aktifkan_toko_sendiri` (dipanggil pemilik lewat `POST /v1/merchant/stores/:storeId/reactivate`, **hanya** untuk toko yang dinonaktifkan `'sistem'` — nonaktif oleh admin hanya admin yang bisa aktifkan lagi).
- Pemilik melihat alasan & siapa yang menonaktifkan lewat `GET`/`PATCH .../profile` (`status`, `deactivatedBy`, `deactivationReason` di `storeProfile`); admin lewat `GET`/`POST .../status` (field sama di `adminStore`). Pesan WA baru: `storeDeactivatedMessage`, `storeReactivatedMessage` (`packages/shared/src/messages.ts`).
- Web: `apps/web/src/components/admin/directory.tsx` (tombol + dialog alasan di `StoreDetail`), `apps/web/src/components/merchant/profile/merchant-profile-screen.tsx` (banner nonaktif + tombol "Aktifkan toko saya" hanya untuk kasus `'sistem'`).
- Tes baru: `apps/worker/test/store-deactivation.test.ts`, tambahan di `apps/api/test/admin-stores.test.ts` dan `apps/api/test/store-profile.test.ts`. Gerbang penuh lulus; migrasi 0050 sudah dijalankan di DB dev dengan persetujuan PO, dikomit dan dipush ke `main` (commit `60f1b90`).

## Rating toko oleh pembeli (16 Des 2026, migrasi 0051 — menunggu persetujuan PO untuk dijalankan)
- Keputusan PO (lewat `AskUserQuestion`): siapa saja yang pernah pesan boleh rating, **termasuk tanpa akun** (lewat link lacak). **Satu rating per pesanan `selesai`** (pembeli berulang boleh rating lagi di pesanan baru), tetapi rata-rata & jumlah **publik** dihitung per **nomor WhatsApp berbeda** yang menyelesaikan transaksi, bukan per rating — supaya pembeli yang pesan & rating berkali-kali tidak menggandakan bobotnya. Moderasi **hanya admin platform**, alasan wajib, tercatat di audit; pedagang tidak punya cara menyembunyikan/menghapus rating sendiri.
- Tabel baru `ulasan_toko` (`packages/db/migrations/0051_ulasan_toko.sql`, tangan seperti 0050): RLS `baca` (staf/admin selalu, publik hanya toko aktif), `buat`/`ubah` (lewat sesi login atau token lacak pada pesanan `selesai` miliknya — pola yang sama dengan RLS `pesanan`), `hapus` (`app_is_admin()` saja). `POST /v1/orders/:orderId/review` melakukan upsert (`onConflictDoUpdate` pada `pesanan_id`) sehingga rating kedua pada pesanan yang sama memperbarui, bukan menambah baris.
- Empat fungsi SQL baru, semua `SECURITY DEFINER` karena RLS `pesanan` menyembunyikan nama/nomor pembeli dari pemanggil yang bukan pemilik pesanan itu sendiri (publik anonim, atau admin tanpa `akses_support` aktif):
  - `ringkasan_ulasan_toko(toko_id)`: rata-rata & jumlah publik per nomor HP berbeda (dipakai `GET /v1/stores/:slug`, `GET /v1/search/stores`, `GET /v1/admin/stores/:id`).
  - `ulasan_toko_publik(toko_id, batas, mulai)`: daftar ulasan publik (nama pembeli dari `pesanan.nama_pembeli`, **tanpa nomor HP**) untuk `GET /v1/stores/:slug/reviews`.
  - `ulasan_toko_admin(toko_id, batas, mulai)`: daftar ulasan untuk moderasi admin (nama + nomor HP mentah, disamarkan oleh handler lewat `maskPhone()`) untuk `GET /v1/admin/stores/:id/reviews`; diberi penjagaan ganda (`app_is_staff`/`app_is_admin` di dalam fungsi, dan `asAdmin()` di rute).
  - `cari_lapak()` diperbarui (`DROP`+`CREATE`) menambah kolom `rating_rata`/`jumlah_rating` lewat `CROSS JOIN LATERAL ringkasan_ulasan_toko`; urutan pencarian tidak berubah.
- `DELETE /v1/admin/stores/:targetStoreId/reviews/:reviewId` (admin, alasan wajib) menulis audit `toko.ulasan_dihapus` (objek `ulasan_toko`).
- Web: badge rating (bintang + rata-rata + jumlah pembeli) di halaman toko publik, hasil pencarian `/cari`, dan header detail toko admin; form bintang + komentar opsional di status pesanan pembeli saat `status === 'selesai'` (`order-status-view.tsx`, komponen `OrderReviewCard`); section daftar ulasan di halaman toko publik (`store-reviews.tsx`, dipakai juga oleh pencarian dan admin); tab **Rating & Ulasan** baru di `StoreDetail` admin dengan tombol `Hapus` per ulasan (dialog alasan, pola sama seperti dialog nonaktifkan toko).
- Tes baru: `apps/api/test/order-review.test.ts` (kelayakan hanya setelah `selesai`, token maupun sesi, upsert, isolasi RLS antar toko, agregasi per nomor HP berbeda, tidak pernah membawa nomor HP ke publik), tambahan di `apps/api/test/admin-stores.test.ts` (daftar tersamar, hapus+audit, 403 non-admin, tidak ada rute hapus untuk pemilik toko). Gerbang penuh (`eslint .`, `turbo run typecheck test build`) lulus di branch `feature/rating-toko`; migrasi 0051 **belum** dijalankan di DB manapun — menunggu persetujuan PO eksplisit sebelum `pnpm db:migrate`, dan belum di-push/commit.
- Belum dikerjakan (lanjutan yang sudah disepakati urutannya dengan PO): desain fitur "gratis ongkir" disubsidi pedagang dengan kurir sendiri per radius toko.

## Gratis ongkir: pedagang kirim pesanan sendiri per radius (16 Des 2026, migrasi 0052 — menunggu persetujuan PO untuk dijalankan)
- Keputusan PO (brainstorming + `AskUserQuestion`): pedagang mengatur sendiri bisa kirim atau tidak, radius, dan biaya kirim (0 = gratis) lewat profil toko. Pembeli memilih ambil di lapak atau kirim ke lokasi (titik peta + alamat bebas teks, **bukan** pencarian alamat/geocoding di v1 — sengaja dipotong dari cakupan, lihat `docs/superpowers/specs/2026-12-16-gratis-ongkir-design.md`). Pembeli baru (riwayat **pesanan online** `selesai` di toko ini ≤ 3, Kasir tidak dihitung) wajib bayar di muka untuk kirim; pembeli lama boleh bayar saat sampai. Tidak ada status pesanan baru: `siap_diambil` dipakai juga untuk kirim, kode ambil yang sama disebutkan ke kurir sebagai bukti serah terima. Toko hanya boleh mengaktifkan kirim kalau sudah punya titik lokasi **dan** sudah bisa menerima bayar di muka (QRIS/rekening) — mencegah pembeli baru terjebak tanpa cara bayar.
- Skema baru (`packages/db/migrations/0052_pengiriman_toko.sql`, tangan seperti 0050/0051): `toko.bisa_kirim`, `radius_kirim_km` (`numeric(5,2)`), `biaya_kirim` (`bigint`); `pesanan.metode_kirim` (`CHECK` `ambil_sendiri`/`kirim`), `alamat_kirim`, `lintang_kirim`/`bujur_kirim` (`numeric(9,6)`), `jarak_kirim_km` (`numeric(6,2)`), `biaya_kirim` (`bigint`) — jarak dan biaya **dibekukan** saat pesanan dibuat, tidak pernah dihitung ulang dari pengaturan toko yang sedang berjalan. Fungsi SQL baru `riwayat_selesai_pembeli(toko_id, no_wa)` (`SECURITY DEFINER STABLE`, pola sama seperti `ringkasan_ulasan_toko`), menghitung pesanan `selesai` non-Kasir nomor itu **di toko ini saja** (pola pengecualian Kasir sama seperti `batas_pesanan_nomor`).
- `PATCH /v1/merchant/stores/:id/profile` (`store-settings.ts`) menolak mengaktifkan kirim tanpa titik lokasi (`lokasi_toko_belum_diisi`) atau tanpa bayar di muka (`bayar_di_muka_belum_diatur`), dan menolak menghapus titik lokasi selagi kirim aktif (`nonaktifkan_kirim_dulu`).
- `POST /v1/stores/:slug/orders` (`buyer-orders.ts`) menolak kirim kalau toko belum mengaktifkannya (`pengiriman_tidak_tersedia`), kalau di luar radius — `distanceKm` haversine, tepat di radius tetap diterima (`di_luar_jangkauan_kirim`), atau kalau pembeli baru memilih bukan QRIS (`wajib_bayar_dimuka_pelanggan_baru`). Ongkir ikut `estimatedTotal`/`finalTotal` (dua tempat di `merchant-orders.ts`: alur konfirmasi dan alur terima langsung). Pesan WA "siap" bercabang: `readyForDeliveryMessage` untuk kirim, `readyForPickupMessage` untuk ambil sendiri (tidak ada status baru).
- Web: `cart-sheet.tsx` menampilkan pilihan ambil/kirim hanya kalau `store.delivery.enabled`, peta `LocationPickerMap` yang sudah ada, alamat bebas teks, pratinjau ongkir langsung; `merchant-profile-screen.tsx` punya section **Pengiriman** (toggle, radius, biaya) dengan error inline untuk tiga kode 409 di atas; `order-status-view.tsx`/`order-detail.tsx` menampilkan alamat/jarak/ongkir saat kirim, tampilan ambil sendiri tidak berubah.
- Dikerjakan dengan alur subagent-driven (per `superpowers:subagent-driven-development`): 8 task backend (Claude Code, masing-masing implementer+reviewer terpisah) lalu 4 task frontend didelegasikan ke Antigravity (`agy`, worktree terpisah `feature/gratis-ongkir-fe`) karena kontrak OpenAPI sudah beku sejak task skema zod. Antigravity menulis `docs/review/gratis-ongkir-fe.md`; Claude Code mereview dan menambahkan bagian "Review oleh Claude Code" di file yang sama sebelum digabung — sesuai pembagian di bagian 1 dokumen ini.
- Dua celah ditemukan sendiri sesudah kedua jalur selesai, diperbaiki langsung (bukan temuan PO): `publicStore` belum membawa titik koordinat toko (pratinjau ongkir di sisi pembeli jadi tidak bisa menolak di luar jangkauan sebelum kirim — server tetap benar menolaknya saat submit, jadi tidak ada risiko uang, hanya UX); dan rencana implementasi tidak pernah memberi task untuk `admin-stores.ts` mengisi field `delivery` yang sudah wajib di skema sejak awal (ini penyebab asli 7 tes `admin-stores.test.ts` yang selama ini dilaporkan "gagal pra-eksis tak terkait" oleh setiap task berturut-turut).
- Tes baru: `apps/api/test/order-delivery.test.ts` (gerbang kirim lengkap: radius, batas pembeli baru, isolasi lintas toko, batas radius persis), tambahan di `store-profile.test.ts`, `merchant-orders.test.ts` (termasuk uji regresi: pesanan kirim yang sudah jalan tetap benar walau toko mematikan kirim belakangan), `public-catalog.test.ts`, `store-search.test.ts`, `buyer-catalog.test.ts` (web). Gerbang penuh (`eslint .`, `turbo run typecheck test build`) lulus di branch `feature/gratis-ongkir`; `pnpm openapi` sudah dijalankan (tidak ada rute baru, hanya field `delivery` bertambah). Migrasi 0052 **belum** dijalankan di DB manapun — menunggu persetujuan PO eksplisit sebelum `pnpm db:migrate`, dan belum di-push.
- Belum dikerjakan (lanjutan yang sudah disepakati urutannya dengan PO): brainstorming "batas antrian pesanan online" (per toko, semua pesanan online, Kasir dikecualikan), lalu "open bill" Kasir ala kafe.
- **Kartu Barang Kasir Disamakan dengan Toko Publik (16 Des 2026)**:
  - `apps/web/src/components/merchant/pos/pos-screen.tsx`: kartu barang di mode Grid kini menampilkan info harga grosir (`Grosir Rp...`), pilihan multi-satuan lengkap dengan keterangan isi (`formatUnitContent`, mis. `renceng (isi 10 sachet)`), tombol cepat barang timbang (`+ 1/4 kg`, `+ 1/2 kg`, `+ 1 kg`), serta tombol `+ Tambah ke keranjang` seperti pada halaman toko publik (`product-card.tsx`).
- **Pengaturan Pengiriman Dipindah ke `/pedagang/lainnya` Tab `Toko & Jam Buka` (16 Des 2026)**:
  - `apps/web/src/components/ui/form-controls.tsx`: menambahkan dukungan `disabled` pada `SwitchField`.
  - `apps/web/src/components/merchant/settings/settings-form.tsx`: mengelompokkan kartu menjadi 3 sub-bagian rapi (`Penerimaan Pesanan`, `Pengiriman Kurir Toko`, `Jadwal Buka Lapak`), memindahkan pengaturan `Terima pesanan kirim`, `Radius maksimal (km)`, dan `Biaya kirim tetap` ke sini memakai `SwitchField`, menambahkan *dirty state* + tombol `Reset`, serta `NoticeBadge` pojok kanan atas.
  - `apps/web/src/components/merchant/profile/merchant-profile-screen.tsx`: menghapus bagian `Pengiriman` agar `/pedagang/profil` fokus pada `Identitas Akun`, `Informasi Lapak`, dan `Lokasi & Titik Peta`.
- **Navigasi Header/Footer & Lanjut Belanja di Toko Publik dan Status Pesanan (16 Des 2026)**:
  - `apps/web/src/components/buyer/order-status-view.tsx`: menambahkan `LandingHeader` dan `SiteFooter` saat tidak `embedded`, bar navigasi `← Pesanan saya` & `Cari toko lain` di atas kartu pesanan, serta kartu **Mau belanja lagi?** (`Belanja lagi di {storeName}` dan `Cari toko lain`) saat pesanan `selesai` atau `dibatalkan`.
  - `apps/web/src/components/buyer/store-front.tsx`: menambahkan `LandingHeader`, `SiteFooter`, dan tautan `← Cari lapak lain` di atas banner toko publik.

## Verifikasi pedagang: pendaftaran yang macet di "Belum isi kode" (16 Des 2026, migrasi 0053 — baru dijalankan di DB dev lokal)
- Masalah: pendaftar yang belum memasukkan kode WhatsApp (`menunggu_otp`) tampil di antrean tetapi admin tidak punya aksi apa pun, dan API menolak setujui/tolak (benar: nomornya belum terbukti milik pendaftar). Sistem sudah menghapusnya otomatis setelah 7 hari (migrasi 0009), tetapi admin tidak diberi tahu.
- Lembar detail kini menjelaskan keadaan itu, menghitung sisa hari sebelum dihapus otomatis, dan mengarahkan ke **Chat WA** (sudah ada). Tombol baru **Batalkan** (alasan wajib) memanggil `POST /v1/admin/merchant-registrations/:registrationId/cancel`: hanya dari `menunggu_otp`, status menjadi `ditolak`, audit `pendaftaran.dibatalkan`, foto dihapus, dan **tidak ada pesan WA** ke nomor itu (belum terverifikasi). Yang sudah memasukkan kode ditolak dengan `sudah_diverifikasi` (putuskan lewat Setujui/Tolak). Sengaja tidak ada "setujui tanpa kode".
- Migrasi `0053_batalkan_pendaftaran_belum_kode.sql`: satu policy RLS `batalkan_belum_kode` (UPDATE admin, `menunggu_otp` → `ditolak`, `diproses_oleh` = admin itu). Efek samping yang ditangani: `SELECT … FOR UPDATE` di Setujui kini bisa mengunci baris `menunggu_otp`, jadi Setujui memeriksa status secara eksplisit (tes lama "nomor belum terverifikasi tidak bisa disetujui" menangkapnya).
- Tes: blok `cancelling a registration…` di `apps/api/test/admin.test.ts` (alasan+audit+tanpa pesan, ditolak sesudah kode dimasukkan, sekali saja, 401/403 untuk non-admin).

## Pencadangan: 3 kali sehari dengan rotasi berlapis (16 Des 2026 — berkas deploy, belum dipasang di server)
- Timer `bakulanku-backup.timer` kini 01.30, 11.30, dan 18.30 WIB (sebelumnya sekali sehari). `backup.sh` memanggil `deploy/rotate-backups.sh` **hanya setelah dump baru ditulis dan terbaca ulang** (`pg_restore --list`), jadi cadangan lama tidak pernah dihapus karena cadangan baru gagal. Penghapusan lama "semua yang lebih dari 30 hari" diganti rotasi: semua cadangan 3 hari terakhir; lalu yang terbaru per hari sampai hari ke-17; lalu yang terbaru per minggu sampai hari ke-73; selalu minimal 2 cadangan terbaru berapa pun umurnya. Salinan konfigurasi `etc-<stamp>.tar.gz` ikut dihapus bersama dump-nya. Mirror foto tidak disentuh.
- Sengaja **tidak** "hanya simpan yang terakhir": cadangan terbaru bisa sudah memuat kerusakan yang baru ketahuan keesokan harinya. Cadangan sebelum migrasi tetap dirapikan `prune-backups.sh` seperti sebelumnya.
- Tes: `packages/db/test/deploy-files.test.ts` blok `rotate-backups.sh` (jendela harian/mingguan dengan jam tetap, minimal 2 terbaru, berkas bukan cadangan dibiarkan, urutan di `backup.sh`, tiga `OnCalendar`). Teks panel Pencadangan dan README ikut diperbarui.
- Belum dikerjakan: **salinan cadangan ke luar server** (server hilang = cadangan hilang). Perlu keputusan PO soal tujuan (mis. object storage atau server kedua) dan kunci akses, jadi tidak dikerjakan sendiri.
- Untuk mengaktifkan di server: `update.sh` (memasang unit timer baru dan skrip). Belum dijalankan.

## Menu admin dipadatkan (16 Des 2026, hanya tampilan; rute dan API tidak berubah)
- Sidebar admin dikelompokkan: Dashboard · **Persetujuan** (Verifikasi pedagang, Permohonan paket, badge tetap) · **Data** (Toko, Pengguna) · **Sistem** (Catatan audit, Pencadangan, Pengaturan; terlipat, otomatis terbuka bila halaman aktif ada di dalamnya) · Profil Saya. Semua alamat lama tetap sama, jadi tautan dan bookmark tidak putus. Verifikasi pedagang dan Permohonan paket sengaja **tidak** digabung jadi satu halaman: isinya berbeda (data pendaftar vs bukti transfer) dan gabungan akan mengubah rute.
- Ikut dibereskan: fixture `adminStore` di e2e admin (`akses-bantuan`, `paket`, `tagihan`, `toko`, `audit`) sudah basi sejak fitur nonaktif toko/kirim (35 tes gagal dengan ZodError, bukan karena menu); kini lengkap. Seluruh `e2e/admin-*.spec.ts` lulus (114).

## Open bill di Kasir: backend dan UI selesai, review akhir lulus (16 Des 2026, migrasi 0054 — dijalankan di DB dev dulu, server menyusul lewat pull)
- Bill = pesanan Kasir berstatus `bill_terbuka` (mis. meja/pelanggan yang belum selesai belanja). Stok keluar saat barang dimasukkan ke bill, harga jual dan HPP dibekukan saat barang masuk, dan bayar = pesanan `selesai` (kas dan status dalam satu transaksi).
- Enam rute di bawah `/v1/merchant/stores/:storeId/pos-bills`, izin `kasir.transaksi`; buka, tambah barang, dan bayar wajib header idempotensi: `GET` daftar bill terbuka (ada field `max`), `POST` buka bill, `POST /:orderId/items` tambah barang, `POST /:orderId/items/:itemId/cancel` batalkan satu baris, `POST /:orderId/pay` bayar, `POST /:orderId/cancel` batalkan bill. Kode galat: `bill_penuh`, `bill_tidak_ada`, `bill_sudah_ditutup`, `bill_kosong`, `baris_tidak_ada`, `baris_sudah_dibatalkan`, `kunci_dipakai` (kunci sama, isi beda), `bill_belum_dibayar` (void bill yang belum dibayar), `stok_kurang`, `transaksi_penuh` (batas paket dihitung saat bill dibuka).
- Aturan untuk frontend (Task 8): tampilkan `finalTotal` untuk bill (`estimatedTotal` tetap sebesar total batch pertama karena role aplikasi tidak punya hak UPDATE atasnya); bill bukan pesanan online, jadi tidak muncul di `GET /orders` maupun papan pesanan; riwayat menaruh bill pada hari **dibayar** dan jendela void 24 jam dihitung dari pembayaran; void bill yang belum dibayar ditolak (`bill_belum_dibayar`, gunakan batalkan bill); maksimal 5 bill terbuka per toko (lihat `max` di `GET /pos-bills`).
- Migrasi `0054`: nilai enum `bill_terbuka` pada `status_pesanan`, nilai `dibatalkan` pada `status_item`, kolom `item_pesanan.kunci_tambah` (idempotensi tambah barang). Sudah dijalankan **hanya** di DB dev lokal; staging/produksi menunggu persetujuan PO.
- Selesai (16 Des 2026, migrasi `0055`): fungsi `admin_daily_platform_activity` tidak lagi menghitung bill terbuka sebagai transaksi, dan bill Kasir yang sudah dibayar dihitung pada hari bayarnya (`selesai_pada`). Status dibandingkan sebagai teks supaya aman dijalankan dalam satu `db:migrate` dengan 0054. Tes di `admin-summary.test.ts`.
- Gerbang lokal lulus (eslint, typecheck, test, build); `pnpm openapi` tidak mengubah `docs/openapi.json` maupun `docs/api.md`. Belum di-push.
- UI (Task 8) didelegasikan ke Antigravity dengan kontrak di `docs/openapi.json`; Claude Code mereview hasilnya.
- **UI Open bill di Kasir (Task 8, Antigravity, 16 Des 2026 — sudah digabung ke `feature/open-bill-kasir`; belum di-push):**
  - Ditambahkan `apps/web/src/lib/pos/bill.ts`, `pos-payment.tsx` (ekstraksi pembayaran Tunai/QRIS/Bon dari `pos-checkout.tsx`), `pos-bills.tsx`, `pos-bill-detail.tsx`, serta integrasi tab `Bill Terbuka` + mode `new-bill` / `add-to-bill` di `pos-screen.tsx`, nama pemesan di `pos-receipt.tsx`, dan penyesuaian waktu pembayaran untuk void di `pos-history.tsx`.
  - Tes: `apps/web/test/pos-bill.test.ts` (5 tes) dan `apps/web/e2e/kasir-open-bill.spec.ts` (4 skenario e2e API tiruan).
  - Verifikasi: `pnpm --filter @bakulanku/web test` (46 berkas, 436 lulus, 1 skip), `npx eslint apps/web --max-warnings 0`, `pnpm --filter @bakulanku/web typecheck`, `next build`, dan `playwright test e2e/kasir-open-bill.spec.ts e2e/kasir*.spec.ts` (16/16 lulus). Catatan review lengkap di `docs/review/OPEN-BILL-UI.md`.

  - Putaran perbaikan setelah review: (1) keranjang penjualan biasa dipisah dari keranjang bill, struk bill tetap tampil walau daftar dimuat ulang, kunci idempotensi diganti saat muat ulang, galat data basi menawarkan "Muat ulang"; (2) tes struk menunggu muat ulang daftar (diuji dengan mencabut perbaikan: tes gagal); (3) masuk langkah Bayar memuat ulang total dari server, kembalian dan struk dihitung dari `finalTotal` server, peringatan bila total berubah (naik: tagih selisih; turun: kembalikan selisih), struk memakai waktu bayar.
  - Review akhir seluruh branch (model terkuat): tidak ada temuan kritis; stok keluar sekali sepanjang siklus (buka, tambah, batal baris, bayar, batalkan penjualan), tidak ada deadlock baru, bill tidak bocor ke `GET /orders`, dashboard, antrean, kuota, laporan kas/untung. Dua temuan Important (total bayar basi, dokumen basi) sudah ditutup. Tes e2e: Kasir dan open bill 20/20, admin lulus.
  - Catatan: 10 e2e di suite penuh gagal **juga di `main`** (bukan dari open bill): `alur-pembeli` (3, tombol pembeli 40px < 48px), `lainnya` (2), `pesanan-status` (2), `toko-publik` (3). Perlu perbaikan terpisah.
  - Catatan deploy: bila perbaikan `admin_daily_platform_activity` (0042) dibuat sebagai migrasi baru, jangan dijalankan dalam satu `db:migrate` yang sama dengan 0054 bila memakai literal `'bill_terbuka'` (Drizzle menjalankan semua migrasi tertunda dalam satu transaksi, nilai enum baru belum boleh dipakai); bandingkan sebagai teks (`status::text`) atau deploy 0054 lebih dulu.
  - Sisa kecil (ditunda): `GET /orders/:orderId` masih mengembalikan bill bila id-nya diketahui (hanya pedagang toko itu); `piutang_idempotensi` belum ada di `db-errors` (konflik kunci serentak jadi 500); pembalikan stok pada batal baris duplikat dengan `voidSale` (bisa dijadikan helper bersama).

## QRIS tidak bisa dihapus saat masih dibutuhkan (16 Des 2026, keputusan PO)
- `DELETE /v1/merchant/stores/:storeId/qris` ditolak 409 bila (a) masih ada pesanan bayar di muka (`qris`) yang belum `selesai`/`dibatalkan` (`masih_ada_bayar_di_muka`), atau (b) pengiriman menyala dan toko belum punya rekening (`pengiriman_butuh_bayar_di_muka`). Percobaan yang ditolak dicatat di audit (`qris.hapus_ditolak`). Dialog hapus di UI menjelaskan syarat ini. Tanpa migrasi.
- Peta "Cari lapak" sudah hanya menampilkan lapak berstatus aktif (keputusan PO: ditampilkan saja yang aktif); sudah ada tesnya di `store-search.test.ts`.
- **Alur Bill Terbuka Tanpa Pindah Tab Paksa di Menu Kasir (16 Des 2026)**:
  - `apps/web/src/components/merchant/pos/pos-bill-modals.tsx`: menambahkan `PosSaveToBillSheet` (simpan keranjang Kasir ke bill baru atau gabung ke bill terbuka yang sudah ada) dan `PosBillCatalogSheet` (drawer pilih barang langsung di tab `Bill Terbuka` tanpa melempar ke tab `Kasir`).
  - `apps/web/src/components/merchant/pos/pos-screen.tsx`: menghapus mode bajak keranjang (`cartMode` / banner `Membuka bill baru`) dan menambahkan tombol **Simpan ke bill** di footer keranjang desktop & bar mobile.
- **Penggabungan Kasir & Bill Terbuka dalam 1 Tab (`Kasir`) dengan Bill Switcher (16 Des 2026)**:
  - `apps/web/src/components/merchant/pos/pos-screen.tsx`: menyatukan tab menu Kasir kembali menjadi 2 tab (`Kasir` | `Histori Transaksi`), menambahkan *Bill Switcher Strip* (`Transaksi Baru`, pil masing-masing bill terbuka, `+ Bill baru`) di atas katalog, serta panel keranjang kanan yang otomatis menampilkan isi & aksi bill terbuka (termasuk tambah barang langsung dari katalog dan simpan tambahan) atau keranjang penjualan langsung.

- **2026-12-16 (BK-FE)**: Memindahkan pengalih bill terbuka di `/pedagang/kasir` (`apps/web/src/components/merchant/pos/pos-screen.tsx`) dari strip pil mengambang di atas katalog menjadi dropdown **Pesanan / Bill Aktif** + tombol **+ Bill (n/max)** di header panel keranjang kanan (desktop) dan kartu ringkas di atas katalog untuk tampilan mobile/tablet (`< lg`).

- **2026-12-16 (BK-FE)**: Memperbarui tampilan **Backup & Pemulihan** (`apps/web/src/components/admin/backup-panel.tsx`) dengan 4 kartu ringkasan, kartu jadwal/lokasi server + prosedur pemulihan aman, serta tabel riwayat berhalaman; menghapus breadcrumb ganda di `apps/web/src/components/admin/admin-shell.tsx` sehingga hanya menggunakan breadcrumb header layout; dan di `apps/web/src/components/buyer/store-front.tsx`, menghapus teks "Pesan tanpa akun · Bayar saat ambil di lapak" serta mengubah bagian **Rating & ulasan pembeli** menjadi tab bersama **Daftar Barang**.

## Backup terjadwal dan verifikasi dari menu admin (16 Des 2026, desain disetujui PO)
- Desain: `docs/superpowers/specs/2026-12-16-backup-terjadwal-verifikasi-design.md`. Cakupan keputusan PO: jadwal dan batas simpan dari menu, serta verifikasi backup; tanpa pemulihan, unduh, dan unggah.
- Migrasi `0057_cadangan_terjadwal` (sudah dijalankan di DB dev): tabel `pengaturan_cadangan` (satu baris, RLS admin, GRANT UPDATE hanya kolom pilihan), kolom `sha256`, `berkas_dihapus_pada`, `verifikasi_*` pada `cadangan_database` (UPDATE app hanya `verifikasi_status` dan `verifikasi_diminta_oleh`, policy hanya ke `diminta`, satu verifikasi per waktu).
- Kontrak (beku, `docs/openapi.json` diperbarui): `GET /v1/admin/backups` kini membawa `summary` (jadwal berikutnya, ukuran tersimpan, disk bebas, ukuran database, penjadwal hidup) dan per baris `fileRemoved` serta `verification`; `GET` dan `PUT /v1/admin/backups/settings`; `POST /v1/admin/backups/:backupId/verify` (202, 409 `verifikasi_berjalan` atau `berkas_tidak_ada`). Semua diaudit (`cadangan.pengaturan_diubah`, `cadangan.verifikasi_diminta`, termasuk yang ditolak).
- Skrip: `backup-scheduled.sh` (timer tiap menit), `verify-backup.sh` (dipanggil `backup-request.sh`), `rotate-backups.sh` dan `prune-backups.sh` menandai berkas yang dihapus, `backup.sh` mencatat checksum (update terpisah supaya cadangan sebelum migrasi tetap aman sebelum kolomnya ada). `update.sh` menonaktifkan `bakulanku-backup.timer` lama dan menyalakan timer baru. Tes di `packages/db/test/deploy-files.test.ts`, `backup-settings.test.ts`, `apps/api/test/admin-backup-settings.test.ts`.
- **Untuk Antigravity (UI)**: kontrak sudah beku. Tambahkan di `backup-panel.tsx`: kartu ringkasan dari `summary` (jadwal berikutnya, ruang disk, peringatan bila `schedulerAlive` false), panel pengaturan (aktif, 1 sampai 6 jam, empat batas simpan, dengan penjelasan akibat dalam bahasa sehari-hari dan pesan galat dari API), tombol "Periksa" per baris yang berkasnya ada (status `verification`, polling selama `diminta` atau `berjalan`), dan baris `fileRemoved` ditandai. Endpoint sudah ada di `apps/web/src/lib/api/endpoints.ts` (`getAdminBackupSettings`, `saveAdminBackupSettings`, `verifyAdminBackup`). Target sentuh 48px, 360 sampai 390px, "Anda", tanpa klaim pemulihan.
- Deploy: `git pull`, `update.sh` (menerapkan 0057, memasang timer baru). Cadangan sebelum migrasi tetap diambil sebelum 0057.

## Tampilan backup terjadwal dan verifikasi (17 Des 2026, BK-FE Antigravity, direview Claude Code)
- `/admin/pencadangan` kini memakai `summary`, panel pengaturan jadwal dan batas simpan, tombol "Periksa", dan penanda berkas yang sudah dihapus. Catatan di `docs/review/BACKUP-UI.md`. Server menyusul lewat `update.sh` setelah push (menunggu PO).

## Enam perbaikan dari lapangan (17 Des 2026, keputusan PO, Claude Code)
- Branch lokal (belum di-push, belum direview): `fix/web-kamera-dan-zoom-peta` (tombol Ambil foto; peta zoom 16 saat lokasi ditemukan), `fix/web-printer-dan-footer-struk` (printer diingat selama aplikasi terbuka; footer struk sampai 400 huruf, tersimpan per HP), `feat/wa-ucapan-pesanan-selesai` (ucapan teks tetap sesudah serah terima pesanan online; penjualan Kasir tidak), `feat/toko-baru-tampil-di-pencarian` (migrasi `0058`).
- **Mengubah keputusan 13 Des 2026:** toko baru langsung tampil di pencarian dan peta. Bayar di muka dan pengiriman tetap menunggu satu pesanan online selesai.
- Belum: gerbang lokal penuh (`scripts/check-local.sh`), uji di HP nyata (kamera, printer Bluetooth). `0058` belum dijalankan di DB dev maupun server.

## Perbaikan WA dan peta (18 Des 2026, disetujui PO)

- Kalimat WA: "pesanan diterima" tidak lagi menyebut timbang; "total pesanan" memuat kapan dan bagaimana membayar (di muka: unggah bukti; saat ambil; ke kurir); "siap diambil/diantar" memuat total yang harus dibayar, atau bahwa pembayaran sudah diterima.
- Cari lapak: filter jarak 2/4/8/14/20 km (bawaan 2 km) dari titik pembeli yang dibulatkan 3 desimal, disaring di `cari_lapak` (migrasi `0059`). Tidak dipakai saat mengetik kata atau memilih lokasi, atau bila lokasi tidak diizinkan. Zoom awal 18; menggeser jarak menyesuaikan peta ke radiusnya.
- **Perbaikan penting:** cap waktu `0058` di journal lebih kecil daripada `0057`, sehingga akan dilewati di database yang sudah ada. Sudah dibetulkan dan dijaga `packages/db/test/migration-journal.test.ts`. `drizzle-kit generate` memberi cap waktu sekarang, yang masih lebih kecil daripada entri terakhir: naikkan dengan tangan.
- Catatan enam perbaikan 17 Des: sudah di-merge dan di-push.
- Belum dikerjakan: tombol filter di atas peta masih setinggi 40px (lama, di bawah 48px).
- Branch: `fix/db-urutan-migrasi-0058`, `feat/peta-filter-jarak`, `feat/wa-kalimat-pesanan`, digabung di `integrasi/18des`. Deploy menunggu persetujuan PO terpisah.

## Hemat paket tahunan dan laporan kas semua lapak (19 Des 2026, disetujui PO)

- Kartu paket tahunan di Ganti atau Perpanjang Paket menampilkan "Hemat Rp… (setara N bulan gratis)" bila harga tahunan lebih murah daripada 12 kali harga bulanan; N hanya ditulis bila hematnya kelipatan bulan utuh. Hanya tampilan, tanpa perubahan database.
- Laporan kas semua lapak (Juragan, hanya pemilik, izin `lapak.kelola`): `GET /v1/merchant/stores/:storeId/stalls/cash-report`. Tiap lapak dibaca dalam konteks database-nya sendiri (pemilik adalah anggota semua lapaknya), jadi isolasi antar toko tidak berubah dan tidak ada migrasi. Lapak yang tertidur (paket turun) tidak ikut. Tampil di Laporan kas sebagai blok "Semua lapak Anda", hanya bila pemilik punya dua lapak atau lebih. Untung rugi gabungan belum ada.
- "Dalam Pengembangan" kini kosong: "Bon dari pesanan online" ditiadakan PO, "Laporan gabungan antar lapak" sudah jadi. Blok itu tidak tampil selama daftarnya kosong (`IN_DEVELOPMENT`); aturan 16 di `CLAUDE.md` diperbarui.

## Pengalihan sesuai peran (19 Des 2026, disetujui PO)

- Hanya tampilan web; tidak menyentuh kode login, sesi, atau database. Masa berlaku sesi tidak berubah (aturan 17).
- `/masuk` dan `/admin/masuk`: yang sudah login langsung dikirim ke tempatnya (admin ke `/admin`, pemilik atau karyawan ke `/pedagang/pesanan`, `?next=` tetap diikuti hanya bila jalur di situs ini). Di `/admin/masuk` hanya admin yang dikirim; pemilik tetap boleh masuk sebagai admin. Pembeli (belum punya halaman rumah) tetap di form.
- Halaman peran lain: pemilik atau karyawan yang membuka `/admin` dikirim ke lapak; admin tanpa lapak yang membuka `/pedagang` dikirim ke `/admin` (admin yang juga punya lapak tetap).
- Landing `/` tidak dialihkan paksa. Tombol "Masuk" di header menjadi "Buka lapak" atau "Buka admin" bila perangkat pernah login. Petunjuk "pernah login" hanya `bk_masuk=1` di localStorage (tanpa data pribadi); `/v1/me` ditanya hanya bila petunjuk itu ada, jadi pengunjung baru tidak membuat permintaan tambahan. Dihapus saat keluar atau saat sesi sudah habis.
- Tes: `apps/web/test/signed-in.test.ts`, `apps/web/e2e/arahkan-peran.spec.ts`; mock `GET /v1/me` di `login.spec.ts` dan `admin-masuk.spec.ts` kini 401 sampai kode diterima.

- **2026-12-24 (BK-FE / Unslop Polish)**: Merapikan detail UI lintas area (`apps/web/src`): menghapus label `uppercase tracking-wider`/`tracking-widest` dan menurunkan bobot berlebih (`font-extrabold` -> `font-semibold`/`font-bold`) di shell admin/pedagang, tabel, backup, error/404, dan POS; mengganti `transition-all` dan `shadow-lg` berlebih menjadi transisi spesifik (`transition-colors`/`transition-[width]`) serta `shadow-md`; menghapus `animate-pulse` placeholder peta di `/cari` dan `cart-sheet`; serta menenangkan eyebrow hero dan kartu fitur statis di `apps/web/src/app/page.tsx`.

## Lokasi manual saat tambah lapak (24 Des 2026, disetujui PO)

- Pemilik Juragan yang menambah lapak boleh memilih "Lokasi belum terdaftar (isi manual)" dan mengetik nama dan kota. Tidak menunggu admin.
- Migrasi 0060: fungsi `cari_atau_buat_lokasi_pemilik(p_induk, p_nama, p_kota)`. Memakai lokasi yang sudah ada dengan nama dan kota yang sama (huruf besar kecil dan spasi berlebih diabaikan), atau membuatnya dan mencatat `pasar.dibuat` di audit_log. Hanya pemilik lapak utama yang aktif. Batas 5 lokasi baru per pemilik; lewat itu fungsi mengembalikan NULL dan API menjawab 409 `batas_lokasi`.
- Kontrak: `POST /v1/merchant/stores/{storeId}/stalls` menerima `marketId` atau `customMarketName` dengan `customMarketCity`, tidak keduanya (sama seperti pendaftaran).
- Tes: `packages/db/test/lokasi-pemilik.test.ts`, `apps/api/test/stalls.test.ts`, `apps/web/e2e/lapak.spec.ts`.
- Berikutnya di cabang terpisah: jenis dagangan lebih luas (perluasan enum `jenis_dagangan`).

## Jenis dagangan lebih luas (24 Des 2026, disetujui PO)

- `jenis_dagangan` bertambah dari 5 jadi 12 nilai: makanan dan minuman jadi, jajanan dan kue, warung kelontong, pakaian dan kain, elektronik dan aksesori, perabot dan peralatan rumah, tanaman dan bunga. 'Lainnya' tetap terakhir.
- Migrasi 0061 hanya menambah nilai enum (ditulis tangan; hasil `drizzle-kit generate` tidak dipakai karena snapshot lama tertinggal dan menyertakan perubahan tabel lain). Nilai lama tidak berubah, toko dan pendaftaran yang ada aman.
- `GOODS_CATEGORIES` di `packages/shared` menjadi sumber urutan di formulir daftar, tambah lapak, profil toko, dan saringan admin. Tes: `packages/db/test/jenis-dagangan.test.ts` membandingkannya dengan enum database.
- Belum ada kolom teks bebas untuk "Lainnya" (tidak termasuk persetujuan PO).

## Tim dan absensi, Tahap 1 (24 Des 2026, disetujui PO)

- Pekerja dan absensi harian untuk paket Pedagang ke atas (`canUse('workforce')`; batas pekerja aktif per lapak: Pedagang 5, Juragan 15; Pemula tidak punya). Pemilik mencatat siapa masuk, izin, sakit, alpa, atau libur untuk hari mana pun sampai hari ini; karyawan yang akunnya dihubungkan ke seorang pekerja bisa menekan Masuk dan Pulang sendiri dari HP-nya.
- Migrasi 0062: tabel `pekerja` dan `absensi` (RLS, FK gabungan `(id, toko_id)`, tanpa DELETE, satu catatan per pekerja per hari). Karyawan hanya melihat dan mengisi barisnya sendiri; trigger `absensi_jaga` hanya mengizinkannya mengisi jam pulang yang masih kosong pada barisnya yang berstatus hadir.
- Izin baru: `tim.kelola` (hanya pemilik, tidak bisa diberikan) dan `absensi.mandiri` (bawaan karyawan). Kontrak: 8 rute tag "Tim" (`/workers`, `/attendance`, `/attendance/me`). Layar: `/pedagang/tim` (Hari ini, Rekap bulan, Pekerja) dan `/pedagang/absen`; pintasan di Lainnya, tab "Fitur & Panduan".
- Kode galat: `batas_pekerja` 409, `bukan_karyawan_lapak` 400, `akun_sudah_terhubung` 409, `pekerja_tidak_ada` 404, `pekerja_nonaktif`, `tanggal_depan`, `jam_tidak_masuk_akal`, `sudah_tercatat` 409, `belum_masuk` 409, `sudah_pulang` 409, `bukan_pekerja` 404.
- **Keputusan perancang yang perlu dicatat PO:** `tim.kelola` tidak masuk `SENSITIVE_PERMISSIONS` (tidak minta kode ulang lewat WhatsApp setiap ketukan, karena mencatat absensi dilakukan berkali-kali sehari). Gantinya, setiap penulisan masuk `audit_log` (`pekerja.tambah`, `pekerja.ubah`, `absensi.catat`). Bila PO ingin kode ulang, ubah di `packages/shared/src/permissions.ts`.
- Tugas pekerja ("kasir", "helper", dll.) baru label. Belum membuka atau mencabut izin Kasir. Libur pasar bersama belum ada.
- Belum dikerjakan (perlu persetujuan PO, skema baru): Tahap 1b (tugas "kasir" benar-benar mengatur izin `kasir.transaksi`, berubah di `hasPermission`, wajib tinjauan keamanan, branch sendiri); Tahap 2 (aturan gaji harian, mingguan, bulanan, bagi hasil, potongan tidak masuk, bonus, kasbon, slip, pembayaran menjadi pengeluaran dan kas dalam satu transaksi; dasar bagi hasil omzet atau laba belum diputuskan); Tahap 3 (kategori pengeluaran operasional dan rekap tim). Gaji tetap "Dalam Pengembangan".
- Tes: `packages/db/test/tim.test.ts`, `apps/api/test/{team-contract,workers,attendance}.test.ts`, `apps/web/test/team.test.ts`, `apps/web/e2e/tim.spec.ts`.


## Penggajian, Tahap 2 (24 Des 2026, disetujui PO)

Branch `feat/tim-gaji`, migrasi `0063_penggajian.sql` (4 tabel, enum `gaji` pada kategori pengeluaran). Rancangan: `docs/superpowers/specs/2026-12-24-penggajian-tahap-2-design.md`.

- **Aturan gaji** per pekerja (`aturan_gaji`, berlaku sejak tanggal): harian, mingguan, bulanan, bagi hasil. Bagi hasil dihitung dari **omzet kotor** (keputusan PO). Izin dan sakit bisa dibayar atau tidak.
- **Hitungan** (`packages/shared/src/payroll.ts`): harian = tarif x hari dibayar; mingguan/bulanan = pokok dikurangi `floor(pokok / hari kerja)` x hari tidak dibayar; bagi hasil tanpa potongan otomatis. Hari yang belum dicatat **tidak dipotong** dan muncul sebagai peringatan "N hari belum dicatat" (keputusan perancang). Total tidak pernah di bawah 0.
- **Slip**: angka dibekukan saat dibayar; satu pengeluaran `gaji` dan satu kas keluar. Slip mingguan/bulanan harus satu minggu/bulan penuh yang sudah lewat; periode maksimal 31 hari. Pembatalan butuh izin `kas.koreksi`: kas pembalik, pengeluaran dibatalkan, kasbon pulih. Pengeluaran milik slip atau kasbon tidak bisa dibatalkan dari menu pengeluaran (409 `pengeluaran_gaji`).
- **Kasbon**: tercatat sebagai pengeluaran saat diberikan; cicilan dipotong dari slip, kasbon tertua dulu. Belum ada pembatalan kasbon.
- **Kode error**: `periode_tidak_sesuai`, `rentang_terlalu_panjang`, `rentang_tanggal`, `periode_belum_selesai`, `aturan_belum_ada`, `aturan_sudah_ada`, `kasbon_melebihi_sisa`, `sudah_dibayar`, `periode_beririsan`, `kunci_dipakai`, `pekerja_nonaktif`, `slip_tidak_ada`, `sudah_dibatalkan`, `kas_sudah_dikoreksi`, `bukan_pekerja`, `pekerja_tidak_ada`.
- **Web**: tab "Gaji" di Tim; pekerja melihat "Slip saya" di Absen. Semua aksi tulis lewat `canUse('workforce')`.
- Server: setelah gabung, jalankan `git pull --ff-only` lalu `update.sh` (migrasi 0063).

## Pengeluaran operasional dan rekap tim, Tahap 3 (24 Des 2026, disetujui PO)

Branch `feat/tim-rekap`, migrasi `0064_kategori_operasional.sql` (hanya menambah nilai enum).

- **Kategori baru** (pilihan perancang, bisa diubah PO): `listrik_air` (Listrik dan air), `kemasan`, `perawatan`, `pulsa_internet` (Pulsa dan internet). Muncul di form pengeluaran, laporan kas, dan laba rugi tanpa perubahan lain. `gaji` tetap hanya dari slip dan kasbon.
- **Rekap tim**: `GET /v1/merchant/stores/:storeId/team/recap?month=TTTT-BB` (izin `tim.kelola`, pemilik saja, keputusan perancang). Per pekerja: hari per status, gaji dibayar (slip dibayar yang periodenya mulai di bulan itu; slip batal tidak dihitung), kasbon diberikan di bulan itu, sisa kasbon saat ini; plus jumlah seluruh tim. Tampil di tab "Rekap bulan".
- Server: setelah gabung, `git pull --ff-only` lalu `update.sh` (migrasi 0064).

## Tugas "kasir" mengatur izin Kasir, TIM-1b (24 Des 2026, disetujui PO)

Branch `feat/tim-kasir`, tanpa migrasi. **Temuan:** `kasir.transaksi` sudah ada di izin dasar semua karyawan, jadi "tugas kasir memberi izin Kasir" tidak ada artinya. Yang dikerjakan adalah kebalikannya: membatasi.

- Karyawan yang akunnya **dihubungkan ke pekerja** lapak itu hanya boleh memakai Kasir bila pekerjanya aktif **dan** tugasnya `kasir` (tanpa membedakan huruf besar kecil dan spasi). Tugas lain atau pekerja nonaktif: Kasir ditolak (403) dan `kasir.transaksi` tidak ada di daftar izin `GET /v1/me`.
- Karyawan yang **tidak dihubungkan** ke pekerja manapun: tidak berubah (tetap boleh), supaya akun yang sudah ada tidak tiba-tiba kehilangan Kasir. Pemilik tidak pernah dibatasi.
- Berlaku langsung tiap permintaan: mengganti tugas, menonaktifkan, atau melepas akun memengaruhi karyawan itu seketika. Perubahannya sudah tercatat di audit `pekerja.ubah` (tugas, aktif, ada tidaknya akun).
- Kode: `withheldFromWorker` di `packages/shared/src/permissions.ts` (`Membership.withheld`), `apps/api/src/withheld.ts`, dipakai `guard.ts` dan `routes/auth.ts`. Tidak ada migrasi: kebijakan baca `pekerja` sudah membiarkan karyawan melihat catatannya sendiri.
- Menu Kasir di web tidak disembunyikan (menu memang tidak difilter izin); karyawan yang dibatasi melihat pesan "Anda belum diberi izin untuk ini".

## Resep dan bahan baku, RSP-1 (24 Des 2026, disetujui PO)

Branch `feat/resep-bahan-baku`, migrasi `0065_resep_bahan_baku.sql`. Rencana: `docs/superpowers/plans/2026-12-24-resep-bahan-baku-rsp-1.md`; rancangan: `docs/superpowers/specs/2026-12-24-produk-komposit-resep-design.md` (bagian 7 memuat keputusan PO).

- **Keputusan PO**: tidak dibatasi jenis dagangan atau paket; bagian "Resep & bahan baku" tertutup secara bawaan. Lapak `makanan_minuman` dan `jajanan_kue` mendapat ajakan "Atur bahan dan resep menu Anda" di daftar produk. Bahan baku **tidak dihitung** ke batas 100 produk aktif Pemula. Stok bahan boleh minus; HPP menu disimpan kosong bila ada bahan yang belum pernah dikulak.
- **Data**: `produk.bahan_baku` (wajib `lacak_stok`, tidak boleh tembakau) dan tabel `resep_item` (menu, bahan, jumlah per satu satuan dasar menu; FK gabungan, RLS, satu bahan sekali per menu, resep satu tingkat). Indeks `mutasi_sekali_per_item` diganti per (item pesanan, produk) agar satu item menu bisa memotong beberapa bahan.
- **API**: `GET/PUT /v1/merchant/stores/:storeId/products/:productId/recipe` (`produk.lihat` / `produk.ubah`); `GET products?type=sale|ingredient|all`; `isIngredient` dan `recipeCount` di produk. Bahan baku tidak muncul di katalog publik, pesanan online, dan Kasir.
- **Penjualan**: ambil pesanan dan Kasir memotong stok tiap bahan (`recipeQuantity`, pembulatan setengah ke atas tiga desimal, bagian yang jadi nol dilewati) dalam transaksi yang sama; HPP item = `recipeCost`. Void dan pembatalan item bon mengembalikan semua bahan.
- **Kode error**: `bahan_bertembakau`, `bahan_punya_resep`, `bahan_dipakai_resep`, `menu_punya_resep`, `menu_bahan_baku`, `menu_tembakau`, `menu_lacak_stok`, `bahan_tidak_ada`, `bukan_bahan`, `produk_tidak_ada`.
- **Web**: sakelar "Tandai sebagai bahan baku" di editor barang; bagian resep hanya di halaman ubah barang (barang baru disimpan dulu); takaran boleh "200 g" atau "150 ml" (diubah ke kg/liter); filter jenis di daftar produk.
- Server: setelah gabung, `git pull --ff-only` lalu `update.sh` (migrasi 0065, cadangan otomatis).
- Belum: panduan mulai tidak punya langkah resep; data demo belum berisi bahan baku. RSP-2 (transfer stok antar cabang) dan RSP-3 (menu terlaris, tutup shift, notifikasi stok menipis) belum dirancang.

## Barang terlaris, RSP-3A (24 Des 2026, disetujui PO)

Branch `feat/menu-terlaris`, **tanpa migrasi**. Rancangan: `docs/superpowers/specs/2026-12-24-analitik-shift-stok-menipis-design.md`.

- **API**: `GET /v1/merchant/stores/:storeId/reports/best-sellers?from&to&source=all|kasir|online&sort=quantity|sales|profit&limit=1..25` (izin `kas.lihat_laporan`, semua paket, rentang maksimal 366 hari). Memakai baris yang sama dengan laporan untung rugi: pesanan `selesai`, item `tersedia`, subtotal > 0, hari menurut zona waktu toko. Pesanan batal tidak dihitung.
- **Hitungan**: jumlah dalam satuan dasar produk (satu dus isi 12 dihitung 12 pcs); satu produk satu baris. Bila ada satu baris tanpa modal, modal dan untung produk itu kosong (`null`) dan tampil "Untung belum lengkap", tidak ditebak; urut menurut untung menaruhnya paling bawah. `totalSales` memuat semua penjualan periode untuk persentase kontribusi.
- **Web**: halaman `/pedagang/kas/terlaris` (tab "Terlaris" di menu kas; periode, urutan, asal penjualan) dan kartu "5 barang terlaris bulan ini" di dashboard, hanya untuk yang berizin laporan kas.
- **Belum dikerjakan dari rancangan** (keputusan perancang, perlu persetujuan PO bila diinginkan): tampilan gabungan semua cabang Juragan dan lembar tambahan di ekspor Excel; rentang tanggal kustom (baru bulan ini, 7 hari, bulan lalu seperti laporan kas lain).
- **Temuan saat memeriksa rancangan RSP-2 dan RSP-3**: lihat catatan peninjauan di percakapan 24 Des 2026. Ringkas: RSP-2 butuh keputusan cara transaksi lintas lapak (RLS membatasi satu lapak per transaksi); RSP-3B hanya perlu banner dan ringkasan WA karena `stok_minimum` sudah ada di `produk_stok`; RSP-3C perlu keputusan kanal pengeluaran (tunai atau bukan) dan memakai izin `kasir.transaksi`.

## Stok menipis, RSP-3B bagian banner (25 Des 2026, disetujui PO)

Branch `feat/stok-menipis-banner`, **tanpa migrasi**.

- **API**: `GET /v1/merchant/stores/:storeId/stock/low?limit=1..10` (izin `stok.lihat`, fitur `low_stock_alert`, semua paket). Barang yang dilacak stoknya dan aktif (bahan baku ikut): `habis` bila stok <= 0, `menipis` bila `stok_minimum` diisi (> 0) dan stok <= batas, sama dengan aturan daftar produk. Jawaban memuat `emptyCount` dan `lowCount` untuk semua barang, serta `items` (yang habis dulu, lalu menurut nama) sebanyak `limit` (bawaan 5).
- **Web**: kartu peringatan di atas dashboard ("N barang habis, M barang hampir habis", lima barang pertama, tautan ke `/pedagang/produk?stok=perhatian`). Kartu hilang bila tidak ada barang menipis atau gagal dimuat, dan tidak diminta sama sekali oleh yang tak berizin `stok.lihat`. Daftar produk kini membuka filter "Perlu perhatian stok" bila alamatnya `?stok=perhatian`.
- **Ringkasan WA harian**: lihat bagian berikutnya.

## Ringkasan stok menipis lewat WhatsApp, RSP-3B bagian WA (25 Des 2026, disetujui PO)

Branch `feat/ringkasan-stok-wa`, **migrasi 0066** (perlu `update.sh`; migrasi hanya menambah dua kolom dan dua fungsi, aman diulang pada data yang ada).

- **Skema**: `toko.ringkasan_stok_wa boolean NOT NULL DEFAULT false` (sakelar pemilik; hak `UPDATE` kolom ini untuk `bakulanku_app`) dan `toko.ringkasan_stok_terkirim date` (hari toko terakhir yang sudah dicoba; tidak bisa diubah peran aplikasi). Fungsi `stok_menipis_perlu_dikabari(timestamptz)` dan `tandai_ringkasan_stok(uuid, date)`, SECURITY DEFINER, hanya untuk `bakulanku_worker_fn`.
- **Aturan**: toko `aktif` yang sakelarnya menyala, jam setempat sudah >= 08.00, belum dicoba hari itu, dan ada barang aktif berlacak stok yang habis (stok <= 0) atau di bawah/di batas `stok_minimum` (> 0). Dikirim ke nomor pemilik, paling banyak 10 barang (yang habis dulu, lalu menurut nama) dengan jumlah semuanya dan tautan `/pedagang/produk?stok=perhatian`. Tidak dikirim bila tidak ada yang menipis.
- **Worker**: tugas `ringkasan_stok_menipis`, tiap jam (`0 * * * *`) supaya tiap zona waktu dapat di paginya sendiri. Kunci idempotensi `stok-<tokoId>-<hari>`. Gagal kirim tetap menghabiskan hari itu (seperti pengingat bon), supaya nomor yang rusak tidak dicoba tiap jam. Log hanya angka (terkirim, gagal, belum tercatat), tanpa nomor, nama barang, atau isi pesan. Pengirim: sesi WA toko bila terhubung, bila tidak lewat platform (seperti pengingat lain).
- **API/Web**: `GET/PATCH /settings` kini memuat `lowStockDigest`. Sakelar "Ringkasan stok lewat WhatsApp" ada di Pengaturan Lapak (halaman Lainnya), bukan di tab WhatsApp seperti tertulis di rancangan, karena sakelar toko lain sudah di sana; bawaan mati.
- **Keputusan perancang**: teks pesan memakai "Anda"-netral dan mengingatkan bahwa ringkasan sekali sehari dan bisa dimatikan; semua paket (fitur `low_stock_alert` ada di semua paket).

## Tutup shift kasir, RSP-3C (25 Des 2026, disetujui PO)

Branch `feat/tutup-shift-kasir`, **migrasi 0067** (perlu `update.sh`; hanya menambah satu kolom bawaan `tunai` dan satu tabel baru).

- **Kanal pengeluaran**: `pengeluaran.kanal` `tunai` (bawaan, termasuk semua data lama) atau `non_tunai`. `POST /expenses` menerima `channel` (boleh dikosongkan) dan semua jawaban pengeluaran memuatnya. Form "Catat pengeluaran" punya pilihan "Dibayar dari: Uang tunai / Transfer atau QRIS". Pengeluaran dari kulakan dan gaji tetap `tunai`.
- **API** (semua izin `kasir.transaksi`, fitur `pos`, diaudit `shift.buka` dan `shift.tutup` kategori `keuangan`, penolakan ikut dicatat): `GET /shifts/current` (shift terbuka, atau `null` plus `suggestedOpeningFloat` dari hitungan shift terakhir), `POST /shifts` (`openingFloat`, wajib `Idempotency-Key`, satu shift terbuka per lapak, 409 `shift_sudah_buka`), `POST /shifts/:id/close` (`countedCash`, `note`). `GET /shifts` (riwayat semua shift) memakai `kas.lihat_laporan`, yang hanya dimiliki pemilik.
- **Hitungan uang seharusnya** = modal awal + kas masuk tunai - kas keluar tunai sejak shift dibuka. Baris kas dihitung tunai bila `kanal = tunai`, atau baris pengeluaran (tanpa kanal) yang pengeluarannya `tunai`; pembatalan pengeluaran dan koreksi penjualan ikut (tanda dibalik). QRIS di lapak, transfer, dan bon baru (utang bersih) hanya masuk `ringkasan_nontunai`, tidak memengaruhi laci. Waktu memakai jam database (`dibuat_pada`), bukan jam aplikasi.
- **Aturan**: selisih bukan nol wajib bercatatan (400 `catatan_wajib`); hanya kasir pembuka atau pemilik yang boleh menutup (403 `bukan_shiftmu`); menutup ulang dengan angka yang sama memberi jawaban yang sama, angka lain 409 `shift_sudah_ditutup`; **menutup shift tidak menulis buku kas**, koreksi dilakukan sengaja lewat menu Kas. Shift tertutup tidak bisa diubah dan tidak ada yang dihapus (trigger).
- **Web**: kartu "Shift kasir" di atas halaman Kasir (tidak wajib untuk berjualan): buka shift (saran modal dari hitungan terakhir hanya terisi setelah kasir menekan "Sudah saya hitung"), tutup shift (hitung buta: angka sistem baru terlihat setelah ditutup, lalu selisih dan ringkasan non-tunai), dan halaman pemilik `/pedagang/kas/shift` (tab "Shift" di menu kas).
- **Keputusan perancang**: hitung buta; shift tidak mewajibkan penjualan; selisih memakai nama kasir pembuka walau pemilik yang menutup (nama penutup ikut tampil); riwayat shift khusus pemilik karena `kas.lihat_laporan` tidak bisa diberikan ke karyawan; data penjualan diambil seluruh lapak (bukan hanya penjualan kasir ini) karena laci satu per lapak. Batas: baris kas yang transaksinya mulai sebelum penutupan tetapi baru selesai sesudahnya tidak ikut hitungan (selisih sangat tipis di milidetik penutupan).

## Transfer stok antar lapak, RSP-2 (25 Des 2026, disetujui PO: fungsi SECURITY DEFINER)

Branch `feat/transfer-stok-cabang`, migrasi **0068**. Spek: `docs/superpowers/specs/2026-12-24-transfer-stok-cabang-design.md`.

- **Database:** tabel `transfer_stok`, `transfer_stok_item`, kolom `stok_mutasi.transfer_id`, fungsi `buat_transfer_stok` dan `batalkan_transfer_stok` (SECURITY DEFINER, `search_path` dikunci, EXECUTE hanya untuk `bakulanku_app`). RLS tidak dilonggarkan: tabel hanya terbaca pemilik grup, tulis hanya lewat fungsi. Skema ada di `docs/erd.md`.
- **API (kontrak `docs/openapi.json`, izin `lapak.kelola`, fitur `multi_stall`):** `GET /stalls/stock` (stok semua lapak, tiap lapak dibaca di konteksnya sendiri, `q` dan `level=perhatian`, maks 200 barang per lapak), `GET /stalls/transfers`, `POST /stalls/transfers` (Idempotency-Key), `POST /stalls/transfers/:transferId/void` (alasan wajib), `POST /stalls/product-copy` (salin barang ke lapak tujuan: nama, jenis, satuan; stok nol; kategori milik lapak tujuan wajib dipilih, rokok hanya ke kategori rokok). Penolakan fungsi (`transfer_stok:<kode>`) dipetakan ke pesan Indonesia di `db-errors.ts`.
- **Web:** `/pedagang/transfer-stok` (tab Stok dan Transfer, lembar Pindahkan stok dengan saran barang yang sama berdasar nama dan satuan, lembar batalkan), pintasan "Stok semua lapak" di Lainnya untuk pemilik Juragan.
- **Keputusan saya (Ruling):** (1) ringkasan stok tanpa filter kategori (cukup pencarian dan filter menipis/habis); (2) harga jual tidak ikut disalin saat "Salin ke lapak tujuan" kecuali harga satuan dasar barang kemasan; (3) tidak ada cek batas barang aktif saat menyalin karena hanya paket Juragan yang bisa; (4) rokok hanya bisa pindah antar barang rokok (kategori tembakau sama di kedua lapak); (5) pembatalan mengembalikan jumlah yang sama dengan nilai rata-rata tertimbang tujuan saat itu, supaya nilai tidak hilang atau bertambah.
- **Tes:** `packages/db/test/transfer-stok.test.ts` (15), `apps/api/test/stock-transfers.test.ts` (8), `apps/web/test/stock-transfer.test.ts` (6), `apps/web/e2e/transfer-stok.spec.ts` (5).
- **Server:** perlu `git pull --ff-only` dan `update.sh` (backup otomatis) untuk migrasi 0068.

## Barang terlaris semua lapak (25 Des 2026, tanpa migrasi)

Branch `feat/terlaris-semua-lapak`. `GET /stalls/best-sellers` (izin `lapak.kelola`, fitur `multi_stall`, query sama dengan `/reports/best-sellers`): tiap lapak aktif diperingkat di konteks databasenya sendiri (`rankProducts`, dipakai bersama laporan satu lapak), lalu digabung di API per nama dan satuan dasar (huruf besar kecil dan spasi tepi diabaikan). Tiap barang membawa `byStall`. Modal gabungan hanya diketahui bila semua lapak mengetahuinya, jika tidak untungnya kosong. Layar Terlaris punya pilihan "Lapak ini saja" atau "Semua lapak Anda" untuk pemilik Juragan.
- **Keputusan saya:** tiap lapak dipotong 500 barang sebelum digabung (total penjualan tetap lengkap); barang bersatuan beda tidak digabung; lapak yang tidur (paket turun) tidak ikut.
- **Tes:** `apps/api/test/stalls-best-sellers.test.ts` (4), tambahan di `apps/web/e2e/terlaris.spec.ts`.

## Barang terlaris: unduh Excel dan tanggal bebas (25 Des 2026, tanpa migrasi)

Branch `feat/terlaris-ekspor-rentang`.
- **Excel:** `GET /reports/best-sellers/export` (izin `kas.lihat_laporan`, fitur `excel_export` jadi Juragan, batas 10 unduhan per 10 menit seperti ekspor kas). Dua lembar: Ringkasan (periode, asal, urutan, total penjualan) dan Barang terlaris (sampai 200 barang: jumlah, penjualan, bagian dalam persen bulat, modal, untung; modal dan untung kosong bila modal belum lengkap). Tombol "Unduh Excel" di halaman Terlaris hanya untuk paket yang boleh; tidak ada untuk tampilan semua lapak.
- **Tanggal bebas:** tab "Pilih tanggal" dengan dua isian tanggal. Tanggal terbalik ditolak di layar sebelum meminta ke server; batas 366 hari tetap ditegakkan API.
- **Keputusan saya:** ekspor hanya satu lapak (belum gabungan semua lapak); bagian dibulatkan ke persen utuh karena penulis xlsx hanya menerima bilangan bulat.
- **Tes:** tambahan di `apps/api/test/best-sellers.test.ts` dan `apps/web/e2e/terlaris.spec.ts`.

## Excel barang terlaris semua lapak (25 Des 2026, tanpa migrasi)

Branch `feat/terlaris-ekspor-semua-lapak`, atas permintaan PO setelah ekspor satu lapak. `GET /stalls/best-sellers/export` (izin `lapak.kelola`, fitur `multi_stall`, 10 unduhan per 10 menit): sama dengan tampilan gabungan, sampai 200 barang, lembar Ringkasan (ditambah jumlah lapak) dan Barang terlaris dengan kolom "Per lapak". Penggabungan dipakai bersama tampilan layar lewat satu fungsi. Tombol di halaman Terlaris berubah menjadi "Unduh Excel semua lapak" saat memilih "Semua lapak Anda". Bagian penjualan tetap persen bulat (disetujui PO).

## UIR-04a: perapian merchant harian di layar 360px (25 Des 2026, disetujui PO, tanpa API dan tanpa migrasi)

Audit ulang dari tangkapan layar e2e hari ini (baseline 8 Des sudah banyak terlewati). Temuan dan perbaikan:
- Kartu statistik: teks petunjuk dan tautan aksi ("Serahkan") bertumpuk di bawah 420px, tidak lagi berebut baris (kartu "Siap diambil" tadinya memecah "Menunggu pembeli" jadi satu kata per baris). `AdminStatCard` menerima `className`.
- Menu bawah: label rapat di 360px (11px), jarak antar label minimal 3px.
- Produk: tiga kartu statistik jadi 2 kolom (yang ketiga selebar penuh) supaya daftar barang naik ke layar pertama; "Segarkan" tinggal ikon di bawah 420px; placeholder cari tidak terpotong.
- `AdminTabs` punya opsi `wrap` (dipakai Kas, dua tab) supaya tab turun ke baris berikutnya, bukan terpotong. Layar dengan banyak tab (Pengaturan, 8 tab) tetap satu baris yang bisa digulir: versi yang membungkus membuat uji ukuran target aksesibilitas gagal di e2e.
- Kasir: pilihan "Tampilkan 12/24/48/Semua" tidak lagi keluar dari kartu; placeholder cari dipendekkan.
- Tes penjaga: `apps/web/e2e/uir-merchant-360.spec.ts`. Catatan jujur: tes kartu "Siap diambil" dan Produk terbukti gagal tanpa perbaikan; tes jarak menu bawah tidak diuji merah-dulu.

## UIR-05: perapian layar admin di 360px (25 Des 2026, disetujui PO, tanpa API dan tanpa migrasi)

- Temuan utama: header halaman admin (`admin-shell.tsx`) memeras judul ke kolom sempit di 360px karena tombol "Segarkan" berebut baris ("Verifi-ka-si Ped-aga-ng", satu huruf per baris). Kolom judul sekarang punya lebar dasar 16rem sehingga tombol turun ke baris sendiri.
- Bingkai halaman admin memakai padding 10px di layar kecil (tadinya kartu bersarang menyisakan lebar sempit).
- Placeholder cari di direktori toko dan antrean verifikasi dipendekkan supaya tidak terpotong.
- Tes penjaga: `apps/web/e2e/uir-admin-360.spec.ts` (judul maksimal dua baris di Ringkasan, Verifikasi, Toko; tidak ada gulir samping). Terbukti gagal di kode lama (3 dari 3).
- Layar koordinator masih halaman placeholder ("belum tersedia"); tidak ada yang dirapikan karena fiturnya belum ada.

## UIR-06 + W-12 + W-13: status memuat/error dan noise console (25 Des 2026, disetujui PO, tanpa API dan tanpa migrasi)

- **Error 500 di 11 layar merchant utama** (Dashboard, Pesanan, Produk, Kas, Kasir, Kulakan, Opname, Laporan stok, Bon, Tim, Pengaturan): semuanya sudah menampilkan "Gagal memuat" berbahasa Indonesia dan tombol "Coba lagi", tanpa gulir samping. Sekarang dijaga tes (`apps/web/e2e/uir-states.spec.ts`), termasuk pemulihan setelah "Coba lagi" dan teks "Memuat" saat server lambat.
- **Perbaikan nyata di Pesanan:** saat daftar belum termuat (memuat atau gagal) papan menulis "Tidak ada pesanan baru" dan kartu menunjukkan 0, seolah memang kosong. Sekarang subtitle "Memuat pesanan…" atau "Daftar pesanan belum termuat" dan kartu menampilkan "–". Tes terbukti gagal di kode lama.
- **Noise console (W-13):** `getSupportContact` diminta 4–5 kali per halaman (footer dan tombol kontak). Klien API kini membagi satu permintaan selama masih berjalan (hanya untuk bacaan publik tanpa input ini; galat tidak diingat). Tes unit di `test/api-client.test.ts`.
- **Sengaja tidak diubah:**
  - Halaman toko yang tidak ada tetap meminta data toko dan daftar barang bersamaan (dua 404 di console). Dibuat berurutan menambah satu kali tunggu di setiap kunjungan toko yang ada.
  - `/me` diminta dua kali di halaman merchant tanpa sesi. Itu bagian bootstrap sesi; aturan 17 mewajibkan perubahan sesi/auth di PR tersendiri dengan review keamanan. Perlu keputusan PO bila ingin dikerjakan.
  - Header merchant: temuan baseline (nama toko membungkus) sudah tidak terjadi; tidak ada yang diubah.
- **UIR-02 dan UIR-03:** dicek ulang dari tangkapan layar 360px (landing, daftar, masuk, katalog toko, keranjang, checkout); tidak ada temuan baru.
- **Belum bisa dikerjakan tanpa perangkat nyata:** halaman `/offline` dan service worker (UX-05), karena Playwright memblokir service worker.

## Perbaikan `/me` diminta dua kali (25 Des 2026, disetujui PO, PR tersendiri, tanpa API dan tanpa migrasi)

- **Penyebab:** halaman merchant punya dua pembaca "siapa yang masuk": `MerchantShell` (header, dibaca ulang tiap pindah halaman) dan `MerchantStoreProvider` (per halaman). Keduanya memanggil `getMe` hampir bersamaan, jadi tiap halaman memanggil `/me` dua kali.
- **Perbaikan** (hanya `apps/web/src/lib/api/client.ts`): `getMe` dan `getSupportContact` dibagi satu permintaan selama masih berjalan. Aturan keamanannya:
  - Permintaan bersama dimulai tanpa signal siapa pun; tiap pemanggil membatalkan dirinya sendiri tanpa membatalkan permintaan atau pemanggil lain.
  - Jawaban tidak disimpan: begitu permintaan selesai (berhasil atau gagal), pemanggil berikutnya meminta lagi.
  - Setiap permintaan non-GET (masuk, keluar, ubah profil, simpan apa pun) membuang entri bersama, jadi jawaban yang diminta sebelum masuk/keluar tidak pernah diberikan sesudahnya.
  - Penanganan 401, `onSessionEnded`, dan autentikasi ulang tidak berubah. Cookie, header, dan isi permintaan sama. Tidak ada perubahan di API, token, atau kebijakan session (aturan 17).
- **Tes:** `apps/web/test/api-client.test.ts` (4 tes baru: satu permintaan, batal sendiri-sendiri, tidak memakai ulang jawaban lama setelah non-GET, galat dibagi tetapi tidak diingat; penjaga non-GET terbukti merah bila dicabut) dan `apps/web/e2e/me-sekali.spec.ts` (5 tes browser, semuanya gagal di klien lama).
- **Review keamanan** (agen auditor terpisah, hanya membaca, 25 Des 2026): tidak ada temuan Kritis/Tinggi. Dua temuan valid, keduanya diperbaiki dengan tes merah-dulu:
  - *Sedang:* entri bersama hanya dibuang saat permintaan non-GET dimulai. Bacaan `getMe` yang dimulai selagi masuk/keluar masih berjalan bisa dipakai bersama oleh pemanggil yang bertanya setelah selesai, sehingga menerima identitas lama. Sekarang entri dibuang lagi saat non-GET selesai.
  - *Rendah:* bila satu-satunya pemanggil sudah membatalkan dirinya dan permintaan bersama kemudian gagal (401 untuk pengunjung anonim), terjadi unhandled rejection. Sekarang ditangani.
  - Dicatat auditor, bukan temuan baru: pemanggil yang sudah bertanya sebelum keluar tetap menerima identitas lama (balapan yang sama tanpa perubahan ini; layar harus mengabaikan hasil basi). Reauth, timeout 20 detik, penanganan 401, dan cookie/header dinyatakan tidak berubah.

## Fitur koordinator dihapus (25 Des 2026, keputusan PO)

- Dihapus: halaman placeholder `/koordinator` (route group `(koordinator)`), tesnya di `navigasi.spec.ts` (diganti tes bahwa `/koordinator` bukan halaman lagi), dua kalimat tentang "koordinator lokasi" di Kebijakan Privasi dan Bantuan, dan baris route di CLAUDE.md/AGENTS.md.
- **Sengaja dibiarkan:** `koordinator` tetap di `RESERVED_SLUGS` (supaya tidak ada toko yang memakai alamat itu). Sisa di database ditangani di bagian berikut.

## Migrasi 0069: kolom koordinator pasar dihapus (25 Des 2026, disetujui PO)

- **Koreksi:** sebelumnya saya menyebut ada peran `koordinator_pasar` di database. Itu keliru: `STORE_ROLES` hanya pemilik, karyawan, pembeli, dan tidak ada nilai enum atau data peran itu. Yang ada hanya kolom `pasar.koordinator_user_id` (kunci asing ke `pengguna` dan izin UPDATE kolomnya) yang tidak pernah diisi oleh kode mana pun.
- **Migrasi `0069_hapus_koordinator_pasar.sql`:** `ALTER TABLE pasar DROP COLUMN koordinator_user_id` (kunci asing dan izin kolom ikut hilang). Pengaman: bila ada pasar yang kolomnya terisi, migrasi berhenti dengan pesan jelas (satu transaksi, tidak ada yang berubah) supaya tidak ada data hilang diam-diam. Pengaman diuji di database sementara: menolak saat ada nilai, menghapus saat kosong.
- Kode: kolom dihapus dari `packages/db/src/schema.ts`; label `koordinator_pasar` dihapus dari catatan audit; `docs/erd.md` dan CLAUDE.md/AGENTS.md disesuaikan. Tes `rls.test.ts` yang memakai "koordinator" kini memakai pengguna biasa tanpa tempat di toko (makna tesnya sama). Tes baru: `packages/db/test/pasar-tanpa-koordinator.test.ts`.
- **Server:** migrasi ini perlu dijalankan lewat `update.sh` (backup otomatis). Sebelum itu, di server dapat dicek `SELECT count(*) FROM pasar WHERE koordinator_user_id IS NOT NULL;` (seharusnya 0).

- **2026-12-25 (BK-FE / Cadangkan Database Polish)**: Menyederhanakan kartu **Pengaturan Jadwal & Batas Simpan** (`apps/web/src/components/admin/backup-settings-card.tsx`) agar awalnya hanya menampilkan toggle *"Aktifkan jadwal cadangan otomatis"*, ringkasan 1 baris, dan tombol **Pengaturan** yang membuka form lengkap di dalam modal `Sheet`; membatasi tombol **Periksa** (`canVerifyBackup` di `backup-format.ts`) hanya untuk cadangan yang belum diperiksa (`verification === null`); dan merapikan kolom `Berkas`, `Verifikasi`, serta `Keterangan` pada tabel riwayat di `backup-panel.tsx` agar tidak meluap/terlalu tinggi di mode tablet maupun mobile.

## Rencana sesi per perangkat (25 Des 2026, hanya dokumen)

- Permintaan PO: satu sesi aktif untuk admin dan karyawan/kasir; pemilik boleh beberapa perangkat dengan daftar perangkat aktif yang bisa diakhiri; pemberitahuan WhatsApp ke pemilik saat ada masuk dari perangkat baru.
- Rencana: `docs/superpowers/plans/2026-12-25-sesi-perangkat.md`. Empat tahap, masing-masing PR sendiri dengan review keamanan: (1) migrasi 0070 + cookie perangkat tanpa perubahan perilaku, (2) satu sesi aktif, (3) daftar dan akhiri perangkat (satu-satunya yang menyentuh kontrak OpenAPI), (4) pemberitahuan WhatsApp (jenis pesan baru `keamanan`). Urutan yang disarankan: 1, 3, 2, 4.
- Belum ada kode yang berubah. PO menyetujui rencana dan jawaban bawaan 7 pertanyaan, termasuk cookie perangkat `__Host-bk_device` dan penyimpanan label perangkat saja tanpa alamat IP. Tahap 1 (migrasi 0070) tetap menunggu persetujuan skema PO sendiri sebelum dikerjakan.

## Sesi per perangkat, Tahap 1 (25 Des 2026, branch `feat/sesi-perangkat-1`)

- Disetujui PO: "mulai Tahap 1 migrasi 0070". Tanpa perubahan perilaku: tidak ada sesi yang dibatasi atau diakhiri.
- Migrasi `0070_sesi_perangkat.sql`: kolom `sesi.perangkat_hash`, `perangkat_label`, `dicabut_alasan` (semua boleh kosong, sesi lama tetap berlaku), CHECK alasan dan panjang label, indeks `(user_id, perangkat_hash)`. Role aplikasi hanya boleh UPDATE `dicabut_alasan`; hash dan label hanya bisa diisi saat INSERT.
- Kode: `apps/api/src/device.ts` (cookie `__Host-bk_device`, 1 tahun, HttpOnly, Secure, SameSite=Lax; hash HMAC dengan `ORDER_SECRET`; label dari daftar kata tetap, tidak pernah menyalin User-Agent), `createSession` menerima perangkat, dipasang di `POST /v1/auth/otp/verify` dan login admin. Alamat IP dan User-Agent mentah tidak disimpan maupun dicatat.
- Teks: kebijakan privasi menyebut dua cookie, cookie perangkat (1 tahun, hanya hash disimpan), dan data perangkat di daftar "Yang tercatat otomatis".
- Tes: `packages/db/test/sesi-perangkat.test.ts`, `apps/api/test/device-cookie.test.ts`, tambahan di `admin-login.test.ts` dan `info-content.test.ts`. Satu tes lama (`session-policy`) disempitkan ke cookie sesi karena respons kini juga membawa cookie perangkat.
- **Server:** migrasi 0070 perlu `update.sh` (backup otomatis), dan menunggu persetujuan PO.

## Sesi per perangkat, Tahap 3 (25 Des 2026, branch `feat/sesi-perangkat-3`)

- Disetujui PO: "lanjut kerjakan Tahap 3". Tahap 1 sudah di main (`3f057fa`). Ini satu-satunya PR yang menyentuh kontrak OpenAPI.
- API: `GET /v1/auth/sessions` (sesi hidup milik pengguna itu, terbaru dulu, paling banyak 20, perangkat yang dipakai selalu ikut; isi hanya `id`, `label`, `createdAt`, `lastActiveAt`, `current`) dan `DELETE /v1/auth/sessions/:sessionId` (204; menandai `dicabut_alasan = 'diakhiri_pengguna'`; sesi yang sedang dipakai juga menghapus cookie; id asing, tidak ada, atau sudah berakhir menjawab 404 `tidak_ditemukan` yang sama; audit `sesi.diakhiri` kategori `akun`, penolakan juga dicatat).
- Isolasi: tidak ada kolom `toko_id`; RLS `sesi` per pengguna membuat id milik orang lain tidak pernah ketemu. Jawaban tidak memuat token, hash token, hash perangkat, alamat IP, atau User-Agent.
- Web: `apps/web/src/components/profile/signed-in-devices.tsx`, tampil di Profil Saya hanya untuk pemilik (tab Data Diri), dengan konfirmasi sebelum mengakhiri dan keluar bila yang diakhiri adalah perangkat ini. Sekalian memperbaiki label "Nomor WhatsApp" yang tidak terhubung ke kolomnya (axe).
- Tes: `apps/api/test/session-list.test.ts` (7), `apps/web/e2e/perangkat-masuk.spec.ts` (5).
- Tidak ada migrasi baru: memakai kolom dari 0070.

## Sesi per perangkat, Tahap 2 (25 Des 2026, branch `feat/sesi-perangkat-2`)

- Disetujui PO: "setuju, lanjut kerjakan Tahap 2". Keputusan yang menyertainya: hash perangkat tetap memakai `ORDER_SECRET` (efek rotasi dicatat di `docs/audit/SESSION-POLICY.md`, bagian 3.5a), dan baris `sesi` yang berakhir dihapus setelah 90 hari lewat PR tersendiri sebelum Tahap 4 (**dikoreksi 25 Des 2026: pembersihan 30 hari sudah ada sejak migrasi 0009, lihat bagian berikutnya**).
- API: `createSession` untuk kebijakan `admin` dan `karyawan` mengambil kunci `pg_advisory_xact_lock(hashtext('sesi:' || userId))`, memanggil `endOtherLiveSessions(..., 'perangkat_baru')`, lalu menyisipkan sesi baru dalam satu transaksi. `findSession`, `markReauthenticated`, `revokeOtherSessions` tidak berubah. Request dengan cookie mati mencari alasan sesi itu (`sessionEndReason`), dan penjaga menjawab `401 sesi_diganti` hanya bila alasannya `perangkat_baru`; selain itu tetap `perlu_masuk`.
- Web: klien membedakan `sesi_diganti`; sheet sesi berakhir memakai judul "Akun Anda masuk di perangkat lain".
- Dampak ke tes lama: tujuh berkas tes API yang membuat dua sesi untuk satu admin kini memakai satu sesi per pengguna, dan "admin tanpa kode" menjadi admin lain. Tidak ada perubahan perilaku produk selain aturan satu sesi.
- Tes: `apps/api/test/session-satu-sesi.test.ts` (10, termasuk 5 login serentak), tambahan di `api-client.test.ts` dan `pedagang-kas.spec.ts`.
- **Uji pilot:** kasir yang masuk di tablet lalu di HP sendiri akan keluar dari tablet. Dua kasir yang berbagi satu tablet tidak terpengaruh. Perlu diuji dengan pedagang pilot (pertanyaan 7 di rencana).

## Pembersihan sesi lama (25 Des 2026, branch `feat/bersih-sesi-lama`)

- Temuan: **pembersihan sudah ada.** `bersihkan_data_kedaluwarsa()` (migrasi 0009, tugas `bersihkan_data` jam 02.30) menghapus baris `sesi` 30 hari setelah kedaluwarsa atau dicabut. Dugaan sebelumnya (review Tahap 1, dan usulan 90 hari yang disetujui PO) keliru. Tidak ada tugas atau migrasi baru; 30 hari tetap berlaku karena lebih ketat dari 90.
- Yang berubah: baris "Catatan sesi yang sudah berakhir" di tabel masa simpan kebijakan privasi (menyebut tanda perangkat dan 30 hari), tes yang mengikat teks itu ke SQL 0009 (`info-content.test.ts`), tes batas 30 hari dengan kolom perangkat (`apps/worker/test/cleanup.test.ts`), dan koreksi di rencana dan `SESSION-POLICY.md`.
- Untuk Tahap 4: perangkat yang tidak dipakai lebih dari sekitar 30 hari setelah sesi terakhirnya berakhir dianggap baru, jadi pemilik dapat satu pemberitahuan ekstra. Arah yang aman.

## Sesi per perangkat, Tahap 4 (25 Des 2026, branch `feat/sesi-perangkat-4`)

- Disetujui PO: "lanjut kerjakan Tahap 4". Tanpa skema dan tanpa kontrak baru.
- Jenis pesan baru `keamanan` (`NOTIFICATION_KINDS`, `NOTIFICATION_POLICY.keamanan = { attempts: 20, ttlSeconds: 900 }`) dan `newDeviceMessage` di `packages/shared/src/messages.ts`. **Penyimpangan dari rencana:** rencana menulis 10 percobaan, tetapi dengan jeda 5, 10, 20, 40 detik lalu semenit, 10 percobaan hanya mencakup sekitar 6 menit dari 15 menit masa berlaku. Dipakai 20 supaya batas waktu, bukan jumlah percobaan, yang menghentikan pesan (aturan yang sama dengan jenis lain; tes di `notification-queue.test.ts`).
- API: `isNewDevice(db, userId, deviceHash)` di `session.ts`; `POST /v1/auth/otp/verify` mengantrekan pesan ke nomor pemilik (tanpa `storeId`, lewat WhatsApp platform) hanya bila kebijakan sesi `pemilik` dan perangkat belum pernah dipakai. Galat antrean tidak mengubah jawaban login dan tidak menulis apa pun tentang pengguna ke log.
- **Keputusan:** "perangkat dikenal" dihitung hanya dari sesi yang punya hash perangkat. Sesi lama (sebelum migrasi 0070) tidak punya hash, jadi tanpa ini setiap pemilik mendapat pesan palsu di login pertama setelah rilis. Akibatnya login pertama setelah rilis tidak memberi tahu siapa pun, dan perangkat baru berikutnya baru diberi tahu.
- Pemilik yang juga karyawan di toko lain (kebijakan `karyawan`), karyawan, admin, dan pembeli tidak diberi tahu. Perangkat yang tidak dipakai lebih dari sekitar 30 hari setelah sesi terakhirnya berakhir dianggap baru (pembersihan malam).
- Review keamanan (read-only): tanpa Kritis/Tinggi/Sedang. L1 diperbaiki (galat database saat memeriksa perangkat tidak lagi menggagalkan login; tes `device-notice-lookup-failure.test.ts`). Diketahui dan diterima: perangkat yang sudah diakhiri pemilik masih dianggap dikenal bila cookie-nya masih ada (L2), dan dua verifikasi bersamaan di perangkat baru bisa mengirim dua pesan (L3). Batas kirim sudah dijaga batas OTP (5 per jam per nomor).
- Web: label "Peringatan akun" untuk jenis `keamanan` di daftar kegagalan pesan admin.
- Tes: `apps/api/test/device-notice.test.ts` (6), tambahan di `messages.test.ts` dan `notification-queue.test.ts`.
- **Belum dilakukan:** uji nyata dengan nomor WhatsApp pilot lewat gateway sungguhan (bagian gerbang Tahap 4 di rencana).

## Review frontend Tahap 3 oleh Antigravity (26 Des 2026, branch `fix/ses-tahap3-fe-review`)

- Laporan: `docs/review/SES-T3-FE.md`. Tanpa temuan Tinggi; 2 Sedang dan 2 Rendah, semuanya di UI `signed-in-devices.tsx` dan `e2e/perangkat-masuk.spec.ts`, diperbaiki dengan tes dulu (lihat bagian "Tindak lanjut" di laporan). Tanpa perubahan API, skema, atau auth.
- Antigravity headless menolak perintah terminal secara otomatis (exit 2); tugas review dikirim ulang dengan instruksi memakai alat baca/cari/tulis saja.

- **2026-12-25 (UMKM Laundry — Branch `feat/umkm-laundry`, Task 1–5)**:
  - **Shared (`packages/shared`)**: menambah `'jasa_laundry'` ke `GOODS_CATEGORIES`, `src/laundry.ts` (`LAUNDRY_DURATION_PRESETS`, `estimateReadyAt`, `formatDurationHours`), unit test `test/laundry.test.ts` (semua 659 tes lulus), serta memperbarui skema API (`serviceDurationHours` pada produk/katalog publik dan `itemPieceCount` pada pesanan/Kasir/open bill).
  - **Database (`packages/db`)**: menyiapkan migrasi `0071_umkm_laundry.sql` + `schema.ts` (enum `'jasa_laundry'`, `produk.estimasi_jam`, `pesanan.jumlah_potong` beserta check constraint; `pnpm --filter @bakulanku/db typecheck` lulus). *Catatan: `pnpm db:migrate`, `pnpm openapi`, dan tes integrasi API belum dijalankan karena PostgreSQL port 5434 belum aktif di lingkungan ini.*
  - **API (`apps/api/src/routes/`)**: memperbarui `catalog.ts`, `public-store.ts`, `buyer-orders.ts`, `merchant-orders.ts`, `pos-sales.ts`, dan `pos-bills.ts` (`apps/api typecheck` lulus).
  - **Web (`apps/web`)**: label `jasa_laundry: 'Jasa laundry'`, input opsional **Durasi layanan** (preset Express/Kilat/Reguler + jam manual) di `product-editor.tsx`, badge estimasi di daftar produk & katalog pembeli, input opsional **Jumlah potong** di `pos-checkout.tsx`, `pos-bill-modals.tsx`, dan `confirm-form.tsx`, serta **Cetak Tag Keranjang** (ESC/POS Bluetooth 58mm/80mm & browser iframe) di `printer.ts`, `thermal-receipt.tsx`, `pos-receipt.tsx`, dan unit test `test/laundry-tag.test.ts`.
  - **Verifikasi Task 6 (`feat/umkm-laundry`)**: `pnpm db:migrate` (`0071_umkm_laundry.sql`, semula bernomor 0070 sebelum rebase ke `main` 26 Des 2026, + `GRANT UPDATE (estimasi_jam)` / `GRANT UPDATE (jumlah_potong)` untuk `bakulanku_app`), `pnpm openapi` (`docs/openapi.json` & `docs/api.md`), dan `apps/api/test/laundry.test.ts` (3/3 tes integrasi) **lulus**.

## Perbaikan DA-BE-001: laporan barang terlaris semua lapak menggantung saat error (26 Des 2026, branch `fix/best-sellers-error`)

- Temuan audit lanjutan (`docs/audit/follow-up-2026-12-26-claude/FINDINGS.md`): di `combined` (`apps/api/src/routes/best-sellers.ts`), `catch` mengembalikan `null` untuk semua error, sehingga `throw error` tidak pernah tercapai. Pemanggil mengubah `null` menjadi `reply` yang belum dikirim, jadi request menggantung tanpa 5xx. Efeknya terbukti oleh tes merah (`hung`), bukan respons 200 kosong.
- Perbaikan: hanya `Refused` yang dijawab di sana (lalu `return null`); error lain dilempar ke error handler Fastify. Tanpa perubahan skema, kontrak, atau auth.
- Tes baru `apps/api/test/stalls-best-sellers-error.test.ts`: gagal pada satu lapak memberi 500 untuk laporan dan ekspornya, periode terbalik tetap 400, dan sesudahnya laporan normal 200.
- DA-BE-002 (estimasi selesai laundry) dikerjakan terpisah, lihat bagian berikutnya.

## Perbaikan DA-BE-002: estimasi selesai laundry mengikuti isi pesanan (26 Des 2026, branch `fix/laundry-pickup-auto`, migrasi 0072)

- Temuan audit lanjutan (`docs/audit/follow-up-2026-12-26-claude/FINDINGS.md`): `pickupAt` laundry dihitung sekali saat dibuat, lalu basi setelah isi bill atau jawaban konfirmasi berubah; tidak ada penanda antara waktu dari pembeli dan waktu hitungan aplikasi. Opsi kolom penanda dipilih PO (26 Des 2026).
- Skema (`0072_waktu_ambil_otomatis.sql`, disetujui PO): `pesanan.waktu_ambil_otomatis boolean NOT NULL DEFAULT false`, constraint `pesanan_waktu_ambil_otomatis_ada` (otomatis hanya bila `waktu_ambil` terisi), `GRANT UPDATE (waktu_ambil_otomatis)`. Baris lama = diminta pembeli (tidak dihitung ulang). **Belum dijalankan di server.**
- Aturan: `nextReadyAt` (`packages/shared/src/laundry.ts`): waktu dari pembeli tidak pernah disentuh; waktu hitungan aplikasi dihitung ulang dari durasi terpanjang baris yang masih berlaku, atau dihapus bila tidak ada layanan berdurasi.
- API: pesanan online, Kasir, dan bill menandai waktu hitungan sebagai otomatis saat dibuat. Bill menghitung ulang di `recomputeBillTotal` (tambah, batal, bayar), dihitung dari waktu bill dibuat. Konfirmasi harga pesanan online menghitung ulang dari jawaban pedagang (tersedia dan diganti, bukan habis), dihitung dari waktu konfirmasi.
- Batas yang diketahui: durasi dibaca dari produk saat ini (bukan salinan di baris pesanan), dan barang pengganti yang masih menunggu persetujuan pembeli ikut dihitung.
- Tes baru: `apps/api/test/laundry-ready-at.test.ts` (5, merah dulu lalu hijau) dan `nextReadyAt` di `packages/shared/test/laundry.test.ts`. Checklist deploy diganti nama menjadi `docs/deploy-migrasi-0069-0072.md`.

## Istilah di tampilan: "layanan" untuk laundry (26 Des 2026, branch `feat/istilah-layanan`)

- Keputusan PO: tidak memakai kata "outlet". "Lapak" tetap untuk usaha/tempatnya, "toko" hanya untuk halaman dan tautan publik. "Barang" menjadi "layanan" hanya untuk toko laundry (`goodsCategory === 'jasa_laundry'`); halaman pemasaran tetap menulis "barang atau layanan".
- Kontrak (tambahan opsional, klien lama tetap jalan): `goodsCategory` di `GET /v1/me` (`stores[]`) dan di `publicStore`. `docs/openapi.json` ditulis ulang.
- Web: `apps/web/src/lib/terms.ts` (`wordsFor`, `isServiceStore`) mengganti kata utuh "barang"→"layanan" dan "Produk"→"Layanan"; hook `useSay()` di `merchant-store.tsx`. Dipakai di menu, daftar/detail/editor produk, Kasir, pesanan pedagang, katalog dan keranjang pembeli. Toko lain tidak berubah. Ini bukan penggantian global 302 teks "barang".
- Teks pemasaran (syarat, bantuan, privasi, langkah daftar, kolom cari) sudah memakai "barang atau layanan" lewat PR terpisah `feat/istilah-pemasaran` (`6ee56ce`). Beranda sengaja tidak diubah di PR itu karena berkasnya sama dengan PR landing.
- Tes: `apps/web/test/terms.test.ts`, `apps/web/e2e/istilah-layanan.spec.ts` (360px; laundry, toko lain, halaman publik), `apps/api/test/goods-category.test.ts`.

## Ringkasan pekerjaan 26 Des 2026 (landing, istilah, aturan 16, tampilan ala Moka, pembersihan)

Semua PR di bawah sudah digabung ke `main` dan di-push setelah persetujuan PO, masing-masing dengan gerbang lokal 4/4 yang tercatat di `docs/audit/ci/local-runs/`. `origin/main` terakhir di `c44acb1` sebelum bagian ini.

### Landing, istilah, dan aturan 16
- **Landing fitur baru** (`417aa14`): 15 kartu dalam 4 grup (pesanan online, kasir dan uang, stok dan modal, tim dan banyak lapak) dan satu FAQ baru. Gerbang `417aa1490e2e`.
- **Istilah "layanan"** (`e81d1e9`, `5679c2d`): toko laundry (`goodsCategory === 'jasa_laundry'`) memakai "layanan" lewat field opsional `goodsCategory` di `GET /v1/me` dan `publicStore`. Keputusan PO: tanpa kata "outlet"; "lapak" untuk usaha, "toko" hanya untuk halaman dan tautan publik. Satu tes lama (`public-catalog`) diperbarui karena jawaban halaman toko bertambah satu field. Gerbang `5679c2dc784e`.
- **Teks pemasaran** (`6ee56ce`): lihat bagian istilah di atas. Gerbang `6ee56ce22ef8`.
- **Aturan 16** (`d3a0e3a`, instruksi PO): toko jasa laundry (layanan dengan durasi, jumlah potong, estimasi selesai) masuk daftar fitur yang sudah jadi di `CLAUDE.md`; `AGENTS.md` disinkronkan. Landing boleh menyebut laundry.
- **Server**: PO menyatakan rilis sudah diperbarui (migrasi 0069 sampai 0072). Agen tidak punya akses ke server, jadi ini belum diverifikasi; `deploy/check.sh` di server masih perlu dijalankan.

### Tampilan ala mokapos.com dengan warna tetap
- Arah PO: pola tata letak seperti Moka, token warna tetap. Pola dibaca dari mokapos.com (hero besar dua tombol, blok teks-gambar berselang-seling, kartu fitur berikon, angka besar, FAQ terbuka); tidak ada teks atau gambar yang disalin.
- Empat PR, dikerjakan Antigravity (BK-FE) di empat worktree terpisah dan direview Claude: landing (`c73653d`), produk (`3d116d5`), kasir (`c4a6659`), pemesanan (`445ee4e`). Ringkasan pelaksana di `docs/review/UI-MOKA-*.md`. Review pertama menemukan tombol Bayar kasir membungkus 3 baris dan badge kode pesanan terputus di 360px; diperbaiki Antigravity. Saya memperbaiki sendiri satu regresi aksesibilitas (`aria-label` tombol Bayar tidak memuat teks yang terlihat).
- **Review independen** oleh Antigravity (sesi baru, read-only): `docs/review/UI-MOKA-REVIEW-INDEPENDEN.md`. Catatan: Antigravity yang mengerjakan tampilan itu, jadi ini bukan review dari pihak ketiga; aturan kerja menyebut frontend direview Claude.
- **Perbaikan review** (`0c42c10`): 9 dari 12 temuan terbukti dan diperbaiki (label input cari, tombol hapus pencarian dan tombol Harga hari ini 48px, nama tombol Grid/Daftar, tombol keranjang desktop, tombol cetak struk di 360px, grup satuan, klik ganda baris pesanan, kelas mati). Tes baru di `harga-harian.spec.ts` (merah dulu). Gerbang `0c42c10ec67b`.
- Gerbang gabungan di `main` (`7b7a6883af02`): percobaan pertama gagal di satu tes full-stack (`journey.spec.ts` "substitute", menunggu kolom "Kode ambil" sampai 90 detik). Tidak bisa direproduksi: lulus pada ulangan, pada gerbang kedua, dan pada 6 jalan penuh berturut-turut. Penyebab tidak ditemukan. Bila muncul lagi, mulai dari `pickup-screen.tsx`. Menjalankan tes itu sendirian (`-g substitute`) selalu gagal karena bergantung pada tes sebelumnya di berkas yang sama; itu bukan bukti.

### Pembersihan kode (tanpa perubahan perilaku)
- `IconTip` dan parser jumlah potong (`parsePieceCount` di `apps/web/src/lib/laundry.ts`, batas dari `ITEM_PIECE_COUNT_MAX`) disatukan (`d942b3e`).
- Inisial produk disatukan di `apps/web/src/lib/products/initials.ts` (`88afd7f`). Perubahan tampilan kecil: Kasir kini menampilkan dua huruf untuk nama satu kata ("KA" untuk Kangkung), sama seperti daftar produk.
- `pos-screen.tsx` dipecah dari 1.219 ke 418 baris (`1b77d4f`): toolbar katalog, baris dan kartu produk, paginasi, panel keranjang, pemilih bill dan bilah keranjang HP, tab, dan jam toko.
- `order-detail.tsx` dipecah dari 874 ke 285 baris (`14c8634`): progres dan histori, daftar barang, kartu samping, kartu pembayaran, laci struk, dan bilah aksi HP.
- `product-editor.tsx` dipecah dari 798 ke 233 baris (`611b1a0`, gerbang `611b1a034170`) atas permintaan PO. Berkas baru di `merchant/products/`: `product-form-parts` (pilihan jenis dan satuan dasar, tipe `SetProductForm`), `product-info-section` (nama, barcode, foto, satuan), `product-price-stock-section`, `product-unit-fields` (grosir dan satuan lain), `service-duration-field` (durasi laundry) dan `product-editor-aside` (panduan, kategori dan status, pratinjau, tombol simpan, bilah simpan HP). State, `executeSubmit`, validasi, dan alur foto tetap di `product-editor.tsx`. Tanpa perubahan perilaku.
- `product-list-screen.tsx` dipecah dari 537 ke 253 baris (`7ed88a8`, gerbang `7ed88a88352c`) atas permintaan PO. Berkas baru di `merchant/products/`: `product-card` (kartu produk dan `STOCK_BADGES`), `product-stat-cards` (kartu ringkasan dan tipe `StockFilter`), `product-list-filters` (cari, kategori, jenis) dan `product-preview-drawer` (panel pratinjau). State, `toggleActive`, banner resep, daftar, paginasi, dan dialog konfirmasi tetap di `product-list-screen.tsx`. Tanpa perubahan perilaku.
- `pos-checkout.tsx` dipecah dari 251 ke 178 baris (`2a7b577`, gerbang `2a7b577a9d1d`) atas permintaan PO. Berkas baru di `merchant/pos/`: `pos-checkout-summary` (total tagihan dan peringatan rokok), `pos-piece-count-field` (jumlah potong laundry) dan `pos-checkout-lines` (daftar barang dengan tombol kurang, tambah, hapus; logika langkah jumlah ikut pindah). Pembayaran, penyimpanan penjualan, struk, dan pembatalan tetap di `pos-checkout.tsx`. Tanpa perubahan perilaku.
- `pos-bill-detail.tsx` dipecah dari 500 ke 304 baris (`18bbc5d`, gerbang `18bbc5d8dded`) atas permintaan PO. Berkas baru di `merchant/pos/`: `pos-bill-item-row` (satu baris barang dengan batal dua langkah), `pos-bill-items` (langkah rincian: total sementara, error, daftar), `pos-bill-footers` (footer rincian, bayar, struk) dan `pos-bill-steps` (isi langkah bayar dan struk, tipe `PosBillReceipt`). State, panggilan API, kunci idempotensi, dan lembar pembatalan bill tetap di `pos-bill-detail.tsx`. Tanpa perubahan perilaku.
- `pos-bill-modals.tsx` (598 baris, dua lembar) dipecah per lembar (`e52f678`, gerbang `e52f6789bf82`) atas permintaan PO. Berkasnya tidak ada lagi; `pos-screen.tsx` mengimpor dari berkas baru di `merchant/pos/`: `pos-save-to-bill-sheet` (166 baris, simpan keranjang ke bill) dan `pos-bill-catalog-sheet` (242 baris, buka bill atau tambah barang). Bagiannya: `pos-bill-target-picker`, `pos-bill-new-fields`, `pos-bill-catalog-search`, `pos-bill-catalog-row`, dan `pos-bill-submit-error` (blok error yang sama di kedua lembar kini satu komponen). State, panggilan API, dan kunci idempotensi tetap di tiap lembar. Tanpa perubahan perilaku.
- `pos-history.tsx` dipecah dari 497 ke 191 baris (`87ad6c2`, gerbang `87ad6c289ecd`) atas permintaan PO. Berkas baru di `merchant/pos/`: `pos-history-shared` (tipe, format jam, ringkasan barang, aturan batas batal 10 menit), `pos-history-stats` (tiga kartu yang juga filter), `pos-history-toolbar` (cari, tanggal, tab status), `pos-history-list` (tabel tablet/desktop dan kartu HP), `pos-history-pagination`, `pos-sale-actions` (tombol cetak dan batalkan) dan `pos-sale-preview-drawer` (panel struk). `SaleActions` sebelumnya didefinisikan di dalam komponen induk (dibuat ulang tiap render); kini komponen tersendiri. State, pemuatan data, dan lembar alasan pembatalan tetap di `pos-history.tsx`. Tampilan dan perilaku tidak berubah.
- Dua belas layar besar dipecah dalam satu cabang atas permintaan PO (`97075c9`, gerbang `59f2551d6705`; satu commit per berkas). Ukuran sebelum ke sesudah: `order-board` 796 ke 230, `stock-take-screen` 834 ke 183, `cash-screen` 641 ke 372, `order-status-view` 839 ke 373, `cart-sheet` 701 ke 313, `cari/search-stores` 636 ke 290, `store-front` 550 ke 302, `admin/backup-panel` 727 ke 305, `admin/admin-shell` 635 ke 268, `admin/plan-request-queue` 585 ke 250, `admin/summary` 583 ke 144, dan `admin/directory` 1300 yang kini tidak ada lagi (diganti `directory-shared`, `store-directory`, `user-directory`, `store-detail`, `store-reviews-panel`, `user-detail`; `admin-screen.tsx` dan `audit-log.tsx` mengimpor dari berkas baru). `admin-shell.tsx` tetap mengekspor ulang `useAdminRefresh` dan tipenya, sehingga pengimpor lain tidak berubah. Berkas baru ada di folder yang sama dengan induknya (`merchant/orders`, `merchant/stock-take`, `merchant/cash`, `buyer`, `components/cari`, `components/admin`). State dan logika tetap di komponen induk; potongan JSX dipindah apa adanya. Tampilan dan perilaku tidak berubah. Satu tes sempat gagal sekali pada run pertama setelah build (`cari-lapak.spec.ts:15`), lulus saat diulang dan di gerbang; dianggap flaky.
- Sebelas layar web lagi dipecah dalam satu cabang atas permintaan PO (`7022e5a`, gerbang `6d90b47a6794`; satu commit per berkas). Ukuran sebelum ke sesudah: `admin/wa-gateways` 507 ke 88 (`wa-gateway-picker`, `wa-gateway-detail`, `wa-gateway-form`, `wa-gateways-shared`), `merchant-profile-screen` 499 ke 300 (`profile-mobile-tabs`, `profile-store-inactive-notice`, `profile-store-info-section`, `profile-store-location-section`), `backup-settings-card` 479 ke 285 (`backup-settings-sheet`, `backup-schedule-times`, `backup-retention-fields`), `merchant-shell` 475 ke 258 (`merchant-sidebar`, `merchant-notification-menu`, `merchant-profile-menu`), `registration-sheet` 472 ke 247 (`registration-hero`, `-details`, `-photo-card`, `-photo-dialog`, `-reason-form`, `-sheet-footer`; dua form alasan yang hampir kembar dijadikan satu), `admin/billing-settings` 459 ke 53 (`plan-prices-form`, `plan-price-summary`, `platform-account-form`, `platform-account-summary`), `settings/staff` 457 ke 146 (`staff-add-drawer`, `staff-edit-drawer`, `staff-switches`, `staff-list`), `settings/billing` 451 ke 165 (`billing-plan-status`, `billing-invoice-list`, `billing-invoice-drawer`, `billing-transfer-to`, `billing-shared`), `orders/pickup-screen` 424 ke 140 (`pickup-code-form`, `pickup-result-card`, `pickup-opened-order`, `pickup-queue`, `pickup-shared`), `pos/pos-screen` 419 ke 388 (`pos-product-list`, `pos-added-toast`; sisanya state kasir yang memang satu tempat), dan `settings/wa-settings` 418 ke 197 (`wa-settings-editor`, `-status-details`, `-test-result`, `-shared`). State dan logika tetap di komponen induk; potongan JSX dipindah apa adanya. Satu perubahan kecil: `showManualCoords` (koordinat manual di profil lapak) kini state milik `profile-store-location-section`, umurnya sama dengan sebelumnya. Tampilan dan perilaku tidak berubah. Berkas besar yang tersisa di luar layar UI: `packages/shared/src/api.ts`, `packages/db/src/schema.ts`, `routes/contract.ts`, `lib/api/endpoints.ts` (kontrak dan skema, perlu persetujuan PO), `lib/merchant/printer.ts`, dan route API (`buyer-orders`, `merchant-orders`, `catalog`, `payroll`).
- Route API pesanan dipecah atas permintaan PO (`5251913`, gerbang `7ebf7f993180`; satu commit per berkas). `buyer-orders.ts` 547 ke 22 baris: `buyer-order-support` (tipe, konstanta, `canAddTo`, `viewOrder`, `priceItems`, konteks pembeli), `buyer-order-create`, `buyer-order-lookup`, `buyer-order-changes`, `buyer-order-confirmation`. `merchant-orders.ts` 546 ke sekitar 25 baris: `merchant-order-support` (deps, tipe, penolakan, kunci pesanan), `merchant-order-views` (`view`, `views`), `merchant-order-pricing` (pindah status, penyelesaian item, konfirmasi harga, kode ambil), `merchant-order-flow` (tautan, pesan pembeli, `judgePayment`, `change`), `merchant-order-list`, `merchant-order-payment`, `merchant-order-status`. Isi handler disalin apa adanya: transaksi, `audit_log`, dan notifikasi setelah commit tidak berubah. `merchant-orders.ts` tetap mengekspor ulang `view`, `views`, `PICKUP_REPEAT_MS`, dan `MerchantOrderDeps`, sehingga `app.ts`, `pickups.ts`, `pos-bills.ts`, dan `pos-sales.ts` tidak berubah. Tanpa perubahan perilaku. Berkas route yang masih besar: `catalog.ts` dan `payroll.ts`.
- Empat route API dipecah atas permintaan PO (`904bba9`, gerbang `0b79c58007a9`; satu commit per berkas). `catalog.ts` 371 ke 18 baris: `catalog-support` (tipe body, pemeriksaan produk, resep, harga harian), `catalog-query` (daftar produk dengan filter), `catalog-categories`, `catalog-products`, `catalog-recipes`, `catalog-daily-prices`. `payroll.ts` 365 ke 16: `payroll-support` (tipe, penolakan, cek periode, hitung dan tampilan slip), `payroll-kit` (`audit`, `refusalOf`, `rulesOf`, `cancelSlip`, kini fungsi tingkat modul), `payroll-rules`, `payroll-slips`, `payroll-advances`, `payroll-recap`; route `GET .../payslips/me` pindah ke kelompok slip. `plan-requests.ts` 353 ke 12: `plan-request-support`, `plan-request-merchant` (sisi pemilik), `plan-request-admin` (sisi admin platform). `pos-sales.ts` 301 ke 97: `pos-sale-pricing`, `pos-sale-payment`, `pos-sale-void`; `pos-sales.ts` tetap mengekspor ulang `assertMayUseBon`, `checkShelf`, `priceLines`, `recordSalePayment` untuk `pos-bills.ts`. Isi handler disalin apa adanya: transaksi, `audit_log`, dan notifikasi tidak berubah. Tanpa perubahan perilaku. Yang tersisa di atas 300 baris: `routes/contract.ts` (kontrak OpenAPI, perlu persetujuan PO) dan `app.ts` (perakitan aplikasi).
- `routes/contract.ts` dan `app.ts` dipecah atas permintaan PO (`c6c3bda`, gerbang `5e2f0c8e2ce6`; satu commit per berkas). Ini perubahan struktur pada berkas kontrak, bukan isi kontrak: `docs/openapi.json` dan `docs/api.md` tidak berubah setelah `pnpm openapi`. `contract.ts` 553 ke 22 baris: `contract-base` (tipe `RouteContract`, helper `ok`/`created`/`accepted`/`noContent`, batas OTP, `M`, `XLSX_TYPE`), `contract-auth`, `contract-admin`, `contract-orders`, `contract-catalog`, `contract-money`, `contract-more`; `contract.ts` menyusun ulang dengan urutan yang sama dan tetap mengekspor `contract`, `RouteContract`, `XLSX_TYPE`. `app.ts` 300 ke 80 baris: `app-options` (`AppOptions`), `app-hooks` (penangan error, cek asal permintaan, pencarian sesi), `app-health`, `app-routes` (memasang kontrak: guard, schema, handler), `app-handlers` (peta semua handler dari `services`). Urutan pemasangan di `buildApp` tidak berubah (error handler, helmet, rate limit, swagger, cek asal, dekorasi dan sesi, handler, health, route); logika auth dan sesi tidak diubah. Tanpa perubahan perilaku. Tidak ada lagi berkas route atau aplikasi API di atas 300 baris; yang besar tersisa hanya `packages/shared/src/api.ts`, `packages/db/src/schema.ts`, `lib/api/endpoints.ts`, dan `lib/merchant/printer.ts`.
- Sepuluh layar web lagi dipecah dalam satu cabang atas permintaan PO (`693b977`, gerbang `068c60521cd0`; satu commit per berkas). Ukuran sebelum ke sesudah: `merchant/dashboard/dashboard-screen` 396 ke 139 (`dashboard-kpi-cards`, `order-status-chart`, `quick-panel-card`, `recent-orders-card`, `dashboard-shared`), `stock-report-screen` 385 ke 207 (`stock-report-card`, `-table`, `-summary`, `-toolbar`, `-shared`), `products/daily-prices-screen` 377 ke 145 (`price-stats`, `price-toolbar`, `price-table`, `price-mobile-row`, `daily-price-shared`), `cash/cash-report-charts` 377 ke 3 baris ekspor ulang (`daily-cash-flow-chart`, `profit-composition-chart`, `top-products-profit-chart`, `cash-chart-format`), `app/page.tsx` landing 373 ke 42 (`landing-hero`, `-problems`, `-steps`, `-features`, `-pricing`, `-signup`, `-content`, `section-band` di `components/landing`), `settings/settings-form` 371 ke 207 (`settings-order-acceptance`, `settings-delivery`, `settings-opening-hours`), `settings/plan-requests` 367 ke 144 (`plan-request-active-header`, `plan-transfer-instructions`, `plan-request-proofs`, `plan-choices`, `plan-request-history`, `plan-proof-preview`, `plan-request-shared`), `purchasing/purchasing-screen` 364 ke 197 (`purchase-stat-cards`, `-toolbar`, `-table`, `-mobile-list`, `-detail`, `-status-filter`), `purchasing/new-purchase-screen` 357 ke 166 (`new-purchase-header`, `purchase-line-fields`, `purchase-info-card`, `purchase-summary-card`, `purchase-mobile-bar`), dan admin `registration-queue` 351 ke 200 (`registration-stat-cards`, `-filters`, `-mobile-list`, `-list-status`, `-queue-shared`). State dan logika tetap di komponen induk; potongan JSX dipindah apa adanya, dan pemanggil yang dulu mengubah state sekaligus kembali ke halaman 1 kini lewat satu fungsi dari induk. `cash-report-charts.tsx` tetap ada sebagai ekspor ulang agar `cash-report-screen` dan `profit-screen` tidak berubah. Tampilan dan perilaku tidak berubah. Berkas besar yang tersisa: `packages/shared/src/api.ts`, `packages/db/src/schema.ts`, `lib/api/endpoints.ts`, dan `lib/merchant/printer.ts`.
- Dua tes e2e di `produk.spec.ts` yang sempat `test.fixme` (tombol `PhotoField` gagal axe `label-content-name-mismatch`) sudah diaktifkan lagi dan lulus; lihat bagian foto di bawah.
- Gerbang pertama untuk pemecahan ini gagal di `langganan.spec.ts` "copies the account number and says so" (baca clipboard); tidak terkait, lulus 40 dari 40 bila dijalankan sendiri dan gerbang ulang lulus 4/4. Diduga tidak stabil saat mesin sibuk, belum terbukti.

### Masih terbuka (menunggu PO)
- Uji tampilan baru (Kasir dan Pemesanan) di HP Android sungguhan; semua pemeriksaan visual sejauh ini lewat tangkapan layar e2e 360px.
- Verifikasi server setelah migrasi 0069 sampai 0072 (`deploy/check.sh`).
- Uji pemberitahuan perangkat baru lewat gateway WhatsApp, dan uji satu sesi di tablet kasir (dari bagian sesi per perangkat).
- Opsional: beri tahu pemilik saat sesinya diakhiri dari perangkat lain.

### Tombol foto dan kompresi foto (26 Des 2026, branch `fix/photo-field-axe-compress`)
- **Tombol `PhotoField`** (`cebd4b9`): `aria-label` dihapus. Tanpa foto, teks yang terlihat "Pilih foto barang" menjadi namanya; dengan foto, namanya dari `alt` gambar ditambah teks `sr-only` "Ganti foto barang". Dua tes `test.fixme` di `produk.spec.ts` aktif lagi.
- **Kompresi di perangkat** (`apps/web/src/lib/products/photo.ts`, fungsi `encodeSmall`): WebP lebih dulu, JPEG bila browser tidak bisa membuat WebP. Sisi terpanjang tetap 800 px. Kualitas turun dari 0,85 sampai 0,45 hanya sampai file di bawah target 150 KB (`PHOTO_TARGET_BYTES`, sebelumnya ±380 KB). Bila target tidak tercapai, file terkecil yang masih di bawah batas 380 KB (`PHOTO_LIMIT_BYTES`) diterima; di atas itu ditolak dengan kata-kata. `photoBody` memberi tahu server jenis yang sebenarnya.
- **Server dan kontrak tidak berubah:** `productPhotoBody` dan `photo-storage` sudah menerima `image/webp` dan mencocokkan jenis yang dinyatakan dengan isi file. Foto yang sudah tersimpan tidak diubah.
- **Tes:** 7 tes unit baru (`product-photo.test.ts`); tes e2e foto kini memeriksa WebP, ≤150 KB, dan lebar 800 px. Gerbang `cebd4b98ea4c` lulus 4/4.
- **Belum diuji:** WebP di browser HP Android sungguhan dan kualitas visual foto nyata (barang di bawah lampu pasar). Teks "Foto dikecilkan otomatis" di formulir tidak menyebut format; tidak perlu diubah.

### Review lintas agen `feat/ui-polish-tahap1` (27 Des 2026)
- Branch `feat/ui-polish-tahap1` (Antigravity, `BK-FE`; commit `801c03f`, `e188550`, `2fcf9f0`; hanya `apps/web` dan satu dokumen) direview Claude Code secara read-only. Catatan lengkap: `docs/review/UI-POLISH-TAHAP1-3-REVIEW.md`.
- **Verdict: belum boleh digabung.** Dua temuan penting: stepper progres pesanan pembeli menaruh `menunggu_bayar` dan `bayar_saat_ambil` di tahap "Disiapkan" padahal pedagang belum mulai menyiapkan (aturan 16), dan label jam absen "WIB" tertulis tetap padahal zona waktu mengikuti lapak.
- Branch berangkat dari `60fb567`, tertinggal dari `main`. Simulasi merge menunjukkan 3 konflik karena berkas sudah dipecah: `app/page.tsx` (hero pindah ke `components/landing/landing-hero.tsx`), `dashboard-screen.tsx`, dan `stock-report-screen.tsx` (tombol hapus pencarian pindah ke `stock-report-toolbar.tsx`).
- Yang diperiksa hanya diff dan simulasi merge; tes, build, dan e2e tidak dijalankan ulang, dan gerbang lokal belum dijalankan untuk branch ini.
- **Langkah berikutnya:** pembuat branch memperbaiki temuan, rebase ke `main`, gerbang lokal lulus dan tercatat, review ulang oleh Claude Code, lalu gabung atas persetujuan PO. Branch belum diubah, digabung, atau di-push oleh reviewer.

### `feat/ui-polish-tahap1` digabung ke `main` (27 Des 2026)
- Pembaruan atas entri review di atas: kedua temuan penting sudah diperbaiki Antigravity (`BK-FE`) di commit `8bd5c75`, lalu direview ulang Claude Code (read-only) dan dinyatakan siap.
  - Stepper pesanan pembeli kini lewat `buyerOrderStage` (`lib/buyer/order-status.ts`): `baru`, `konfirmasi_harga`, `menunggu_bayar`, dan `bayar_saat_ambil` tetap di tahap "Pesanan Masuk" dengan keterangan menunggu; tahap "Disiapkan" hanya untuk status `disiapkan`. Ada tes `buyer-order-stage.test.ts`, `aria-current="step"`, dan komponen `BuyerOrderProgress`.
  - Jam absen memakai `timeZoneName: 'short'`, jadi singkatan zona mengikuti lapak (label "WIB" tetap dihapus).
  - Tiga konflik merge diselesaikan ke berkas hasil pecahan: `landing-hero.tsx`, `dashboard-quick-actions.tsx` (baru, tombol dibatasi izin `kasir.transaksi`, `pesanan.lihat`, `produk.ubah`, `pesanan.proses`), dan `stock-report-toolbar.tsx`.
- Gerbang lokal `8bd5c75666ad` lulus 4/4 (`pnpm-check`, `pnpm-audit`, `e2e-360px`, `e2e-penuh`), dijalankan reviewer atas permintaan PO; catatan di `docs/audit/ci/local-runs/8bd5c75666ad.md`. Digabung fast-forward ke `main` (`b783d88`), branch dan worktree dihapus.
- Sisa catatan kecil (tidak menghalangi): rail kategori produk kini hanya tampil di layar `sm` ke atas, sedangkan dropdown kategori tetap tampil di semua ukuran, jadi di tablet dan desktop kategori punya dua kontrol. Uji tampilan di HP Android sungguhan belum dilakukan.
- Proses: pengiriman tugas gerbang ke Antigravity lewat `agy-task` dengan izin terminal luas ditolak auto mode, jadi gerbang dijalankan reviewer atas persetujuan PO. Untuk tugas berikutnya yang butuh terminal, gunakan daftar izin sempit atau sesi Antigravity yang terbuka.

### `api.ts` bersama, daftar rute web, dan form produk dipecah (27 Des 2026)
- `packages/shared/src/api.ts` dipecah atas permintaan PO (`20e7af5`, gerbang `20e7af59ed0c`). Ini perubahan struktur berkas kontrak, bukan isinya: `docs/openapi.json` dan `docs/api.md` tidak berubah setelah `pnpm openapi`. `api.ts` 1.572 ke 16 baris: kini hanya ekspor ulang eksplisit dari tepat 268 nama yang dulu publik, sehingga `apiSchema.X` di API dan web tidak berubah. Berkas baru di `packages/shared/src/`: `api-base` (pembantu zod kecil seperti `id`, `date`, `page`; tidak diekspor ulang), `api-auth`, `api-admin`, `api-admin-ops`, `api-storefront`, `api-orders`, `api-catalog`, `api-inventory`, `api-store`, `api-stalls`, `api-billing`, `api-money`, `api-payroll`. Pemecahan mengikuti urutan deklarasi asli, jadi tiap berkas hanya mengimpor dari berkas sebelumnya. Yang terbesar 231 baris. Tanpa perubahan perilaku.
- `apps/web/src/lib/api/endpoints.ts` 397 ke 24 baris (`29829ef`) dan `lib/products/form.ts` 326 ke 5 baris (`f7005c3`, gerbang `f7005c3d2eb8`).
  - Daftar rute kini lima kelompok: `endpoints-auth`, `-admin`, `-orders`, `-catalog`, `-money`, ditambah `endpoint-types` (tipe `Endpoint` dan `MERCHANT_BASE`); `endpoints.ts` menyusunnya dengan spread dan tetap mengekspor `Endpoint`, `endpoints`, `Endpoints`, `EndpointName`. Jumlah rute sama; tes `api-endpoints.test.ts` (selaras dengan kontrak API) lulus.
  - Form produk dipecah ke `form-types`, `form-defaults`, `form-validation`, `form-request`; `form.ts` tetap mengekspor ulang semua nama lama, jadi pengimpor tidak berubah.
- Berkas besar yang tersisa di atas 300 baris: `packages/db/src/schema.ts` (1.304; file skema Drizzle, perlu persetujuan PO sebelum disentuh; buktinya tanpa perubahan skema adalah `pnpm db:generate` tidak menghasilkan migrasi), `lib/merchant/printer.ts` (589; menunggu uji cetak di printer fisik), dan sekitar 15 layar web 300 sampai 442 baris (`order-status-view`, `pos-screen`, `cash-screen`, `store-directory`, admin `settings-form`, `qris`, `cart-sheet`, `summary-charts`, dan lainnya).

### `schema.ts` dan tiga belas layar web dipecah (27 Des 2026)
- `packages/db/src/schema.ts` dipecah atas permintaan PO (`84061ca`). Ini perubahan struktur berkas, bukan skema database: tidak ada migrasi baru dan tidak ada berkas migrasi yang berubah. `schema.ts` 1.304 ke 14 baris, berisi ekspor ulang eksplisit dari tepat 87 nama yang dulu publik. Berkas baru di `packages/db/src/`: `schema-base` (pembantu kolom), `-enums`, `-accounts`, `-catalog`, `-orders`, `-billing`, `-money`, `-stock`, `-platform`, `-workforce`; yang terbesar 213 baris. Pemecahan dibagi per domain dan mengikuti ketergantungan antar tabel (tidak ada impor melingkar; `stock` dan `workforce` bergantung pada `money`, `money` pada `billing` dan `orders`). `drizzle.config.ts` tetap menunjuk `./src/schema.ts`.
  - **Bukti tanpa perubahan skema:** definisi semua tabel dan enum diambil dari `schema.ts` lama di `main` dan dari yang baru (kolom, tipe, nullability, default, indeks, foreign key, constraint check, unique, primary key), lalu dibandingkan: identik byte per byte untuk 87 ekspor. `pnpm db:generate` **bukan** bukti yang sah di repo ini: snapshot Drizzle di `migrations/meta` sudah lama tidak diperbarui dibanding migrasi SQL tulisan tangan, jadi perintah itu menghasilkan migrasi 428 baris yang tidak terkait pemecahan. Jangan jalankan `db:generate` untuk memeriksa pemecahan; bila ia sempat dijalankan, buang berkas yang dihasilkannya.
- Tiga belas layar web dipecah dalam satu cabang atas permintaan PO (`4bc35b6`; satu commit per berkas). Ukuran sebelum ke sesudah: `buyer/order-status-view` 442 ke 292 (`order-progress`, `order-status-nav`, `-header`, `-aside`), `merchant/pos/pos-screen` 391 ke 295 (`use-pos-sale`, `use-bill-draft-save`, `pos-bill-sheets`, `pos-header-action`, dan fungsi murni `viewSaleCatalog` di `lib/pos/catalog-view.ts`, dengan tes baru `pos-catalog-view.test.ts`), `cash/cash-screen` 372 ke 263 (`use-cash-day`), `admin/store-directory` 352 ke 226 (`store-preview-drawer`), admin `settings-form` 341 ke 104 (`settings-profile-form`), `settings/qris` 316 ke 143 (`qris-editor-drawer`), `buyer/cart-sheet` 313 ke 253 (`cart-sheet-footer`), `admin/summary-charts` 310 ke 113 (`plan-distribution-chart`, `daily-series-chart`; `summary-charts` tetap mengekspor ulang keduanya), `pos/pos-cart-panel` 305 ke 273 (`pos-cart-bill-header`), `admin/backup-panel` 305 ke 255 (`use-backup-polling`), `pos/pos-bill-detail` 304 ke 284 (`pos-bill-cancel-sheet`, `pos-bill-errors`), `admin/user-directory` 303 ke 173 (`user-preview-drawer`), dan `buyer/store-front` 302 ke 238 (`use-store-cart`). State dan logika dipindah apa adanya; tampilan dan perilaku tidak berubah.
- Satu gerbang lokal untuk kedua pekerjaan (atas permintaan PO: gerbang di akhir saja): `f8acbf3c8bcc` lulus 4/4. Gerbang terpisah untuk `schema.ts` sempat dibatalkan karena satu tes e2e `signup.spec.ts` (urutan langkah di 360px) gagal sekali saat mesin sedang menjalankan typecheck dan lint di worktree lain; langkah lain lulus. Pelajaran: jangan menjalankan pekerjaan berat lain selama gerbang berjalan.
- Berkas non-uji di atas 300 baris yang tersisa: `lib/merchant/printer.ts` (589, menunggu uji cetak di printer fisik) dan `content/privacy.tsx` (366, teks hukum, bukan logika). Tidak ada lagi berkas kode di atas 300 baris selain keduanya.

### `printer.ts` dan `privacy.tsx` dipecah (27 Des 2026)
- `apps/web/src/lib/merchant/printer.ts` dipecah atas permintaan PO (`4d4a18d`, gerbang `216c3321fdd6`). `printer.ts` 589 ke 6 baris: hanya ekspor ulang eksplisit dari tepat 19 nama yang dulu publik, sehingga 12 pengimpor (struk, kasir, riwayat, pengaturan printer) tidak berubah. Berkas baru di `lib/merchant/`: `printer-settings` (pengaturan per toko di peramban), `printer-receipt` (teks struk, pemotong baris, salinan WhatsApp), `printer-bluetooth` (pairing, perangkat yang diingat, kirim struk dan halaman uji), `printer-browser` (jendela cetak peramban) dan `printer-laundry` (teks label, byte ESC/POS, cetak peramban dan titik masuk `printLaundryTag`). Perangkat yang diingat (`remembered`) tetap di satu modul bersama fungsi pairing, forget, dan kirim. Tanpa perubahan perilaku; `printer.test.ts` dan `laundry-tag.test.ts` lulus.
  - **Belum diuji:** cetak di printer thermal Bluetooth sungguhan dan di peramban HP Android. Pemecahan hanya memindahkan kode dan tes otomatis tidak menyentuh perangkat fisik; uji cetak tetap perlu dilakukan PO atau pengguna uji.
- `apps/web/src/content/privacy.tsx` dipecah (`216c332`). 366 ke 19 baris: `privacy-sections-about` (siapa kami sampai tempat penyimpanan), `privacy-sections-access` (siapa yang melihat, cookie, masa simpan), `privacy-sections-rights` (hak Anda sampai kontak), dan `privacy-shared.ts` (pembantu lama sesi dan OTP). Isi kebijakan tidak berubah: seluruh halaman (intro, 13 bagian, judul, deskripsi, tanggal pembaruan, urutan id) dirender sebelum dan sesudah, lalu dibandingkan, hasilnya identik byte per byte; berkas uji sementara untuk itu sudah dihapus.
- Dengan ini tidak ada lagi berkas kode non-uji di atas 300 baris di `apps` dan `packages`. Yang tersisa hanya berkas uji dan data.

### Dua belas berkas mendekati 300 baris dipecah (27 Des 2026)
- Atas permintaan PO, dua belas berkas web yang tadinya 284 sampai 300 baris dipecah dalam satu cabang (`9649566`, gerbang `96495669e766`, catatan `a1fefe5`). Ukuran sebelum ke sesudah: `merchant/profile/merchant-profile-screen` 300 ke 181 (hook `use-store-profile-form`: state form, simpan, cari lokasi, aktifkan ulang), `signup/sign-up-flow` 299 ke 217 (`sign-up-session`, `sign-up-results`), `merchant/pos/pos-screen` 295 ke 279 (`pos-catalog-column`), `merchant/cash/profit-screen` 293 ke 113 (`profit-report-body`, `profit-products-section`), `buyer/order-status-view` 292 ke 180 (hook `use-buyer-order`, `order-status-states`), `admin/subscription-panel` 292 ke 173 (`subscription-change-form`, `subscription-invoice-list`), `app/cari/search-stores` 290 ke 239 (`cari/stores-list-view`), `admin/store-detail` 289 ke 177 (`store-status-dialog`, `store-info-tab`), `content/terms` 285 ke 19 (`terms-sections-service`, `-payment`, `-rules`), `merchant/orders/order-detail` 285 ke 232 (`order-detail-header`), `admin/backup-settings-card` 285 ke 160 (hook `use-backup-settings-form`), dan `merchant/pos/pos-bill-detail` 284 ke 259 (`pos-bill-drawer-footer`).
- Tanpa perubahan perilaku: komponen publik dan propsnya tetap, state dan logika dipindah ke hook atau tetap di induk. Bukti: lint, typecheck, 525 tes unit web lulus, dan teks syarat layanan yang dirender dibandingkan sebelum dan sesudah (identik byte per byte; berkas uji sementaranya sudah dihapus).
- Berkas non-uji terbesar sekarang 279 baris (`pos-screen`), lalu `stock-section` 277, `pos-cart-panel` 273, dan `api/src/routes/purchases.ts` 270. Tidak ada lagi yang di atas 280.

### OTP tidak terkirim di produksi: kunci idempoten bentrok (27 Des 2026)
- Gejala (laporan PO): di server produksi OTP tidak sampai, sedangkan uji kirim di Pengaturan WhatsApp berhasil, dan Wazap tidak mencatat antrean untuk OTP. Log worker menunjukkan `WazapError: WAZAP refused the message (422 IDEMPOTENCY_CONFLICT)` pada job 21, 22, dan 23 antrean `notifications`.
- Penyebab: worker mengirim header `idempotency-key: bakulanku-notif-<nomor job>`. Nomor job BullMQ restart dari kecil (Redis yang direset, atau instalasi lain pada akun Wazap yang sama), sehingga kunci yang sama pernah dipakai dengan isi berbeda dan Wazap menolaknya. Uji kirim tidak membawa kunci, jadi lolos. Wazap menolak sebelum membuat pesan, maka tidak ada log antrean di sisi Wazap. Sebab dasar mengapa kunci lama ada belum terbukti; ini perlu dicek PO di server (apakah ada instalasi lain di akun Wazap yang sama).
- Perbaikan (`ccb1b93`, gerbang `ccb1b93fd05f`, digabung `9d7ab0f`): `apps/worker/src/jobs/notification.ts` memakai kunci `bakulanku-notif-<nomor job>-<waktu job dibuat>`. Kunci tetap sama di setiap percobaan ulang satu pesan (Wazap tidak mengirim ganda), tetapi job baru tidak bisa bertemu kunci lama. Tes `makes a key that a Redis with a fresh job counter cannot repeat` di `apps/worker/test/notification-queue.test.ts` gagal sebelum perbaikan dan lulus sesudahnya. Tidak ada perubahan auth, sesi, skema, atau kontrak API.
- Cakupan: semua pesan lewat antrean `notifications` (OTP, pesanan, status, peringatan keamanan) memakai kunci yang sama sebelumnya, jadi semuanya terkena. Pengingat tagihan di `jobs/scheduled.ts` memakai kunci sendiri (`tagihan-<id>-<jenis>`) dan tidak diubah.
- **Belum dipasang di server:** PO menjalankan `sudo /var/www/bakulanku/src/deploy/update.sh`. Sesudahnya minta OTP sekali, dan pastikan log `bakulanku-worker` tidak lagi memuat `IDEMPOTENCY_CONFLICT`. Tiga job yang sudah gagal tidak dikirim ulang; pengguna perlu meminta kode baru.
- Catatan operasional: Redis aplikasi di server memakai database nomor 3 (`REDIS_URL=redis://127.0.0.1:6379/3`), jadi `redis-cli` untuk memeriksa antrean harus memakai `-n 3`, dan unit worker bernama `bakulanku-worker`.

### Riwayat pesanan pembeli di "Cari pesanan saya" (27 Des 2026)
- Keputusan PO (pilihan 1): pembeli yang membuktikan nomornya dengan kode WhatsApp di `/lacak` ("Lupa kode pesanan?") kini melihat pesanan berjalan **dan** pesanan selesai atau dibatalkan dalam 30 hari terakhir. Sebelumnya hanya yang berjalan, maksimal 10. Lama 30 hari adalah pilihan agen (PO belum menyebut angka); mengubahnya cukup lewat migrasi dan teks layar. `/pesanan`, `/beranda`, dan `/akun` untuk pembeli masih halaman kosong; pilihan 2 (daftar untuk pembeli yang login) belum dikerjakan.
- Dibuat di `9037ced`, gerbang `9037ced0e6ff`, digabung `5f5a25b`. **Migrasi `0073_riwayat_pesanan_pembeli` (belum dijalankan di server)** mengganti fungsi `cari_pesanan_nomor`: menambah `slug_toko`, jendela 30 hari untuk status selesai dan dibatalkan, urutan pesanan berjalan lebih dulu lalu yang terbaru, batas 30 baris. Tanpa tabel atau kolom baru; hak akses tetap hanya `bakulanku_app`. Tambahan pesanan dan penjualan Kasir tetap tidak tampil.
- Kontrak: `POST /v1/orders/find/verify` (`verifyFindOrders`) mendapat `storeSlug` per pesanan dan batas daftar 30; `docs/openapi.json` dan `docs/api.md` sudah dibuat ulang. Nomor yang hanya punya pesanan selesai kini juga dikirimi kode; nomor tanpa pesanan sama sekali tetap tidak dikirimi apa pun dan jawabannya tetap sama. Tidak ada perubahan kode OTP, sesi, atau auth; layanan OTP dengan tujuan `cari_pesanan` dipakai apa adanya.
- Web: `apps/web/src/app/lacak/found-order-list.tsx` (baru) menampilkan dua kelompok, "Sedang berjalan" dan "Riwayat 30 hari terakhir" (dengan tanggal), tiap baris punya **Buka** dan, untuk riwayat, **Pesan lagi** ke halaman toko (`/<storeSlug>`). Pengelompokan ada di `lib/buyer/found-orders.ts` (`splitFoundOrders`). `find-orders.tsx` turun ke 160 baris.
- Tes: `apps/api/test/order-find.test.ts` (riwayat 30 hari dan urutan, pesanan 31 hari tidak tampil, tambahan dan Kasir tetap tidak tampil, kode untuk nomor yang hanya punya pesanan selesai; semua gagal dulu sebelum perubahan), `apps/web/test/found-orders.test.ts`, dan `e2e/lacak.spec.ts` (kelompok, tanggal, tautan Pesan lagi).
- **Belum dipasang di server:** PO menjalankan `sudo /var/www/bakulanku/src/deploy/update.sh` (migrasi `0073` ikut otomatis), lalu mencoba di `/lacak` dengan nomor yang punya pesanan selesai.
- Catatan gerbang: gerbang pertama untuk commit hasil rebase gagal di langkah `pnpm-check`, tetapi `pnpm check` terpisah lulus 17 dari 17 dan gerbang ulang lulus 4 dari 4. **Penyebab sudah terbukti (dikoreksi 27 Des 2026):** tes `apps/api/test/admin-audit.test.ts` yang kadang gagal sendiri karena UUID acak kebetulan memuat `1234`; lihat bagian berikutnya. `scripts/check-local.sh` sebenarnya menyimpan keluaran langkah yang gagal: baris `GAGAL (log: /tmp/tmp.XXXX/<langkah>.log)` mencetak alamatnya.
- Sebelum merge, `main` sempat maju tiga commit gaya tampilan dari sesi lain (lebar kontainer, `c29ffb2`). Cabang di-rebase dan gerbang diulang pada hasil gabungan, sehingga catatan gerbang yang tersimpan sesuai dengan commit yang masuk.

### Tes admin-audit yang kadang gagal sendiri (27 Des 2026)
- Gejala: gerbang gagal di `pnpm-check` tanpa kaitan dengan perubahan. Tes `never shows the detail or a phone number, anywhere` memeriksa bahwa jawaban API tidak memuat `1234` (potongan nomor HP), tetapi jawaban itu berisi UUID acak, dan sesekali satu UUID kebetulan memuat `1234`.
- Perbaikan (`b110d43`, gerbang `b110d435f8f5`, digabung ke `main`): tes membuang UUID dari jawaban sebelum mencari angka. Kebocoran nomor sungguhan (contoh `telp 0812 1234`) tetap tertangkap. Hanya berkas tes yang berubah.

### "Pesanan saya" untuk pembeli yang masuk (27 Des 2026)
- Keputusan PO: pembeli **tidak wajib** punya akun; memesan dan melacak tetap tanpa akun. Tidak ada form daftar khusus pelanggan: akun dibuat otomatis saat OTP masuk (`/masuk`) pertama berhasil. Akun hanya pelengkap: daftar pesanan tanpa kode OTP kedua.
- Dibuat di `ed57d76`, `3cb3cfd`, dan `39eaad3`; gerbang `39eaad368bcb` lulus 4 dari 4 (gerbang pertama gagal di `e2e-360px` karena tes lama `navigasi.spec.ts` masih menganggap `/pesanan` halaman kosong; tes itu diperbarui). Tanpa migrasi database: fungsi `cari_pesanan_nomor` dari `0073` dipakai ulang.
- API: `GET /v1/me/orders` (`apps/api/src/routes/buyer-order-lookup.ts`), perlu sesi. Isinya sama dengan hasil "Cari pesanan saya" (berjalan dan 30 hari terakhir, maksimal 30, dengan link tiap pesanan). Nomor **hanya** diambil dari sesi (`request.session.user.phone`), tidak pernah dari query, header, atau body. Batas 60 permintaan per menit. Jawaban membawa `Cache-Control: private, no-store` karena memuat link pesanan. Pemetaan baris ke daftar dipakai bersama dengan `find/verify` (`ordersOfNumber`).
- Web: `/pesanan` (`(pembeli)/pesanan/my-orders.tsx`) menampilkan daftar yang sama dengan `/lacak` (`FoundOrderList`, kini dengan `headingLevel`). Tanpa sesi: tombol "Masuk dengan WhatsApp" (`/masuk?next=/pesanan`) dan "Lacak tanpa masuk". Di `/lacak`, sesudah daftar muncul tawaran "Masuk agar tidak perlu kode lagi". `/beranda`, `/bon`, dan `/akun` pembeli masih halaman kosong; menu bawah pembeli tetap kosong.
- Tes: `apps/api/test/my-orders.test.ts` (6: nomor sendiri saja, nomor lain tidak terbaca, jendela 30 hari dan urutan, daftar kosong, ditolak tanpa sesi, nomor di query diabaikan, `no-store`); `e2e/pesanan-saya.spec.ts` (3) dan `e2e/lacak.spec.ts`. Tes `no-store` terbukti gagal sebelum perbaikan.
- Review keamanan (agen terpisah, hanya membaca): tidak ada temuan Critical, High, atau Medium. L1 (tanpa `Cache-Control`) sudah diperbaiki. **L2, keputusan PO "biarkan dulu":** nomor yang didaur ulang operator; pemegang lama yang masih punya sesi pembeli (sampai 30 hari) dapat melihat daftar dan link pesanan pemilik baru nomor itu. Risiko serupa sudah ada di alur OTP "Cari pesanan saya". Tinjau ulang bersama kebijakan sesi pembeli (aturan 17), misalnya OTP baru khusus untuk membuka daftar, atau masa sesi pembeli lebih pendek.
- Catatan: nomor admin dimasukkan operator lewat `admin:create` dan tidak diverifikasi OTP; sesi admin hanya melihat pesanan atas nomor itu sendiri, jadi tidak ada kebocoran.
- **Belum dipasang di server:** PO menjalankan `sudo /var/www/bakulanku/src/deploy/update.sh`, lalu menguji `/pesanan` tanpa masuk, setelah masuk, dan tawaran masuk di `/lacak`.

### Petunjuk nomor karyawan, menu karyawan, dan WhatsApp lapak (27 sampai 28 Des 2026)
- **Teks petunjuk nomor karyawan** (`b9d89be`, gerbang `b9d89beead3b`): di `staff-add-drawer.tsx` kini tertulis bahwa karyawan masuk dengan kode yang dikirim lewat WhatsApp dan bahwa yang dikirim ke nomornya adalah pesan undangan. Perilakunya tidak berubah: undangan tidak memuat OTP; OTP dikirim saat karyawan masuk di `/masuk`.
- **Menu karyawan disaring menurut izin** (`9cdb65d`, `2a77e9e`, gerbang `2a77e9e8ec90`): aturan di `apps/web/src/lib/merchant/nav-access.ts`, dipakai bilah bawah dan sidebar. Pesanan butuh `pesanan.lihat`; Kasir `kasir.transaksi`; Produk `produk.lihat`; Kas `kas.lihat_laporan` atau `pengeluaran.catat`; pintasan sidebar mengikuti izin masing-masing (Harga hari ini `produk.lihat`, Ambil pesanan `pesanan.proses`, Bon `bon.lihat`, Kulakan `kulakan.catat`, Stok opname `stok.opname`, Laporan stok `stok.lihat`). Dashboard, Profil Saya, Lainnya, dan Panduan mulai selalu tampil. Hanya tampilan: API tetap yang menegakkan izin. Sebelum data akun termuat semua tab tampil dulu (karyawan bisa melihat tab Kas sekejap). Tes: `apps/web/test/merchant-nav.test.ts` (7) dan `e2e/menu-karyawan.spec.ts` (3).
- **Keputusan PO (28 Des 2026): sesi WhatsApp sendiri terbuka untuk toko di paket apa pun**, dan Juragan boleh memasang satu sesi per lapak miliknya (pengaturan tersimpan per toko). Lapak tambahan tetap tidur bila paket Juragan tidak aktif (aturan multi-lapak yang lama). Sempat dikerjakan salah sebagai "hanya Juragan" (`7b42bc1`, `fbe6eaf`, `df60df0`, termasuk migrasi 0074) lalu dibatalkan seluruhnya di `fcd301c` (gerbang `fcd301c194f6`) sebelum ada deploy; berkas migrasi 0074 dihapus sehingga tidak ada yang tertinggal di server. Tes baru di `apps/api/test/wa-settings.test.ts` memastikan toko Pemula, Pedagang, dan Juragan sama-sama bisa memasang, menguji, dan melepas sesinya.
- **Cetak struk diuji PO** (28 Des 2026): printer thermal Bluetooth dan peramban HP Android berfungsi. Ini menutup catatan "belum diuji" di bagian pemecahan `printer.ts`.
- **Sudah dipasang di server** (PO, 28 Des 2026): teks petunjuk dan menu karyawan. Tanpa migrasi baru.
- **Masih terbuka (sisi PO):** memeriksa apakah ada instalasi BakulanKu lain yang memakai akun Wazap yang sama; sebab dasar tabrakan kunci pengiriman yang lama belum terbukti (lihat bagian OTP tidak terkirim).

### Akun Wazap dipakai bersama aplikasi lain (28 Des 2026, risiko terbuka)
- Laporan PO: kunci API Wazap yang dipakai BakulanKu untuk mengirim pesan juga dipakai oleh dua aplikasi lain, bimbel dan distriva.
- **Sebab tabrakan kunci belum terbukti.** Kunci pengiriman BakulanKu berawalan `bakulanku-notif-`; aplikasi lain hanya bisa bertabrakan bila memakai awalan yang sama persis. Dugaan yang paling mungkin tetap Redis BakulanKu yang pernah direset sehingga nomor job mulai dari awal lagi. Cara membuktikan: cari `idempotency-key` dan `bakulanku-notif` di kode kedua aplikasi itu. Perbaikan yang sudah ada (waktu pembuatan job ikut dalam kunci, lihat bagian OTP tidak terkirim) menutup tabrakan dari sebab apa pun.
- **Risiko berbagi satu akun atau kunci:** satu nomor WhatsApp dan satu reputasi (kiriman massal atau laporan spam di satu aplikasi bisa membatasi nomor yang sama, termasuk OTP dan notifikasi pesanan BakulanKu); batas kecepatan dan kuota dipakai bersama; log pesan tiga produk terlihat dari satu kunci (bertentangan dengan semangat aturan 10, data pelanggan tidak boleh bocor antar sistem); kunci yang bocor di satu aplikasi membuka ketiganya.
- **Saran:** sesi dan kunci Wazap terpisah untuk tiap aplikasi, idealnya nomor WhatsApp berbeda untuk BakulanKu. Bila belum bisa, minimal awalan kunci pengiriman yang berbeda di tiap aplikasi (BakulanKu sudah punya). Keputusan dan pelaksanaannya di sisi PO (akun Wazap dan server); tidak ada perubahan kode yang diperlukan di BakulanKu.

