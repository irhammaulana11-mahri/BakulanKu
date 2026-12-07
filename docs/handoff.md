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

T01 (CI ada, `main` lokal 6 commit di depan `origin/main`), T02, T03, T04, T05, T06, T07, T09, T11 (teks masih draf, perlu persetujuan), T12/T13 (lewat C09, C16), T15 + C11, T17, T18 + C12, T20 + C13, T22 + C15, T24, C01–C10, C14, C16.

### Menunggu review

| ID | Branch | Pembuat | Reviewer | Status |
|---|---|---|---|---|
| T08 + T10 | `feature/t10-t08-web` | Claude | Antigravity | menunggu review |

### Belum dikerjakan (fase 1)

| ID | Tugas | Butuh (sudah?) | Usulan pengerja | Status |
|---|---|---|---|---|
| T16 + C17 | Web `/[slugToko]`: katalog, keranjang, checkout, satuan, izin ganti | T15 ✓, C12 ✓, C14 ✓ | **Antigravity** | siap |
| T19 + C17 | Web: kirim pesanan, halaman status dari link rahasia, jawab pengganti | T16, T18 ✓ | **Antigravity** | setelah T16 |
| T21 + C18 | Web pedagang: papan pesanan, Terima, konfirmasi harga + pengganti | T20 ✓, C13 ✓ | **Claude** | siap |
| T23 | Web: input kode ambil di lapak | T21, T22 ✓ | **Claude** | setelah T21 |
| T14 | Kontrak + API + web: pengaturan toko, terima otomatis, onboarding | T13 ✓ | **Claude** | siap |
| T25 🔒 | API buku kas, ringkasan harian, koreksi | T22 ✓, T24 ✓ | Claude | **perlu persetujuan** |
| T26 | Web pedagang: layar Kas dan catat pengeluaran | T25 | Antigravity | setelah T25 |
| T27 | Tes end-to-end Playwright (termasuk alur kemasan & pengganti) | T10, T19, T23, T26 | dibagi dua | terakhir |
| T28 🔒, T29 🔒, T30 | Pengerasan, deploy, pentest | T27 | product owner | belum |

Pembagian di atas menjaga kedua agen di folder berbeda: Antigravity di sisi pembeli (`apps/web/src/app/[slugToko]`, `(pembeli)`), Claude di sisi pedagang (`(pedagang)/pedagang`) dan API.

## 4. Saling review

- Pembuat menulis ringkasan di `docs/review/<ID>.md` di branch-nya: apa yang berubah, cara mengetes, hasil `pnpm check`, hal yang ingin dicek reviewer.
- Reviewer membaca `git diff main...<branch>`, lalu **menambahkan** bagian `## Review oleh <agen>` di file yang sama (commit `review(<ID>): ...`). Reviewer tidak mengubah kode.
- Setiap temuan diberi tingkat: **wajib** (bug, aturan CLAUDE.md dilanggar, keamanan), **saran**, **kecil**.
- Yang dicek reviewer, minimal: aturan data & keamanan di `CLAUDE.md` (izin, RLS/`withContext`, uang BIGINT, tembakau, data pribadi di log), tes untuk aturan bisnis dan batas izin, teks Bahasa Indonesia, tombol ≥ 48px, tampilan 360px, tidak ada hex di komponen.
- Pembuat menanggapi tiap temuan wajib (diperbaiki / alasan tidak) di bawahnya.

Perintah review:

```bash
# Claude meminta Antigravity mereview (dijalankan dari repo utama):
agy -p "Baca docs/handoff.md bagian 4, lalu review branch <branch> terhadap main sesuai AGENTS.md. Tulis temuan saja." --mode plan

# Antigravity meminta Claude mereview:
claude -p "Baca docs/handoff.md bagian 4, lalu review branch <branch> terhadap main sesuai CLAUDE.md. Tulis temuan saja." --permission-mode plan
```

## 5. Catatan perubahan file bersama dan keputusan

| Tanggal | Agen | Catatan |
|---|---|---|
| 2026-12-07 | Claude | File ini dibuat. Pembagian tugas di bagian 3 masih usulan; product owner dapat mengubahnya. |

## 6. Pertanyaan terbuka untuk product owner

- T25 🔒 (buku kas): boleh mulai dikerjakan?
- T11: teks kebijakan privasi/syarat masih draf, perlu disetujui.
- `main` belum di-push (6 commit). Push kapan?
