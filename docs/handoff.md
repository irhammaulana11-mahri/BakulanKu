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

## 3. Status tugas (per 7 Desember 2026)

### Sudah selesai dan di-merge ke `main`

T01 (CI ada, `main` lokal belum di-push), T02, T03, T04, T05, T06, T07, T08, T09, T10, T11 (teks masih draf, perlu persetujuan), T12/T13 (lewat C09, C16), T14, T15 + C11, T16 + C17, T17, T18 + C12, T19 + C17, T20 + C13, T21 + C18, T22 + C15, T23, T24, T25, T26, T27, T28, T31, C01–C10, C14, C16, C17, C18.

### Menunggu review

| ID | Branch | Pembuat | Reviewer | Status |
|---|---|---|---|---|
| – | – | – | – | tidak ada |

### Belum dikerjakan (fase 1)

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
| 2026-12-08 | Product owner | Perbaikan temuan OWASP disetujui dan di-merge (migrasi `0009`, cookie `__Host-`, worker butuh `DATABASE_URL`). Deploy tanpa Docker di server sendiri, `bakulanku.zuhd.dev`, backup dan foto di `/srv/data`. |
| 2026-12-08 | Product owner | Berkas deploy T29 (`deploy/`) disetujui dan di-merge. Pemasangan dan pemeriksaan di server belum dilakukan. |

## 6. Pertanyaan terbuka untuk product owner

- T11: teks kebijakan privasi/syarat masih draf, perlu disetujui.
- `main` belum di-push. Push kapan?
- Landing menyebut QRIS, bon, dan laporan laba rugi yang belum ada di fase 1: ditandai "segera"?
- Web memakai "Anda", pesan WhatsApp memakai "kamu": diseragamkan ke yang mana?
