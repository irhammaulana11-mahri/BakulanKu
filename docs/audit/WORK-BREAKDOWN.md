# Rincian kerja (v2, mengikuti keputusan Product Owner pasca-audit)

Tanggal: 8 Desember 2026 · Dasar: `docs/PRODUCT OWNER DECISION — BAKULANKU.md` dan laporan di `docs/audit/`.
Status: **perencanaan. Tidak ada implementasi dimulai; menunggu persetujuan implementasi dari Product Owner.**
🔒 = menyentuh skema DB, auth/session, pembayaran/kas, konfigurasi, atau deploy: wajib persetujuan PO per PR, dan PR tersendiri (tidak dicampur UI).

Catatan nama berkas: keputusan PO menyebut `docs/WORK-BREAKDOWN.md`; satu-satunya berkas rincian kerja adalah ini (`docs/audit/WORK-BREAKDOWN.md`), supaya tidak ada dua salinan.

## 1. Ringkasan keputusan yang berlaku

| Area | Keputusan |
|---|---|
| Android | Opsi C: **PWA online-first** untuk pilot. Next.js 16, Fastify, PostgreSQL, cookie auth dipertahankan. Tidak ada static export, tidak ada `apps/mobile`. TWA/Bubblewrap hanya bila Play Store diperlukan. Native (React Native/Capacitor) fase berikutnya. |
| Offline | Jangan mengklaim transaksi offline. Stok, kas, dan status pesanan tidak boleh lewat antrean offline sebelum ada sinkronisasi + idempotensi teruji. |
| Landing | Fitur belum ada **tidak boleh** tampil sebagai fitur aktif; taruh di "Dalam Pengembangan", tanpa tanggal rilis tanpa persetujuan PO. |
| Placeholder | Sembunyikan dari navigasi utama; deep link yang sudah berfungsi tidak boleh rusak. Koordinator ditunda. |
| Desain | Warna bumi BakulanKu, teks sekunder `#5A4632`, sidebar + tabel di desktop admin; mockup Artifact tetap referensi; design system tidak diganti tanpa dokumen + persetujuan. |
| Session | Admin idle 15 mnt/maks 8 jam; Pemilik 30 mnt/7 hari; Karyawan/kasir 15 mnt/12 jam; Pembeli maks 30 hari (perangkat tepercaya); aksi sensitif butuh autentikasi ulang; rotasi refresh token hanya saat token native dibangun. Perubahan session/auth = PR tersendiri + review keamanan. |
| Gerbang pilot | T29 tidak selesai hanya karena berkas ada. Wajib: staging terpasang, `deploy/check.sh` lulus, `restore-test.sh` berhasil + terdokumentasi, CI + Semgrep terverifikasi, pentest independen, temuan kritis/tinggi selesai, persetujuan PO. |
| Git | Tidak ada hapus branch/worktree otomatis. Dokumentasi baru lewat PR kecil terpisah. Jangan commit `.env`, ZIP, artefak tak perlu. |
| Roadmap | W-08 (QRIS) dan W-09 (Koordinator) **tidak dikerjakan sekarang, tidak dihapus**; dependensi dan syarat keamanan tetap (§7). |

## 2. Prioritas final

| Prioritas | Task |
|---|---|
| P0 | W-01, W-02, W-03 |
| P1 | W-04, W-05, W-06, W-07, W-10, W-11a, W-16, W-17, W-19 |
| P2 / ditunda | W-11b, W-12, W-13, W-14, W-15, W-18 |
| Ditahan di roadmap (bukan prioritas) | W-08, W-09 |

## 3. Task: dependensi, pemilik, berkas, kriteria selesai

Pemilik: **ORCH** = Claude Code orchestrator/integrator · **BE** = Claude Code backend · **FE** = Antigravity frontend · **QA** = Antigravity browser QA · **SEC** = security auditor (read-only) · **PO** = Product Owner (manusia).
Reviewer: backend/security direview Antigravity; frontend direview Claude Code.

### P0

| ID | Pekerjaan | Pemilik / reviewer | Berkas yang boleh disentuh | Bergantung | Kriteria selesai |
|---|---|---|---|---|---|
| W-01 | Koreksi klaim landing, bantuan, syarat | FE / Claude | `apps/web/src/content/{plans,help,terms}.tsx`; komponen baru `components/info/in-development.tsx`; `app/page.tsx` **hanya** bila bagian "Dalam Pengembangan" harus dipasang di sana; spec `e2e/landing.spec.ts`, `e2e/info-pages.spec.ts` | keputusan nasib `feature/ui-styling-polish` (lihat §6) | (1) QRIS, laporan laba rugi, bon, kulakan/HPP, stok opname, ekspor Excel, multi-lapak **tidak** muncul di daftar fitur paket aktif; (2) muncul hanya di bagian "Dalam Pengembangan" tanpa tanggal; (3) teks QRIS di `help.tsx`/`terms.tsx` dinyatakan "belum tersedia" dan disetujui PO (T11 masih draf); (4) tes yang memeriksa daftar fitur paket terhadap daftar fitur yang ada; (5) screenshot sebelum/sesudah 360 dan 1365; (6) lint, typecheck, test, build, e2e relevan lulus |
| W-02 | Pasang `deploy/` di server staging dan periksa | PO menjalankan; ORCH menyiapkan daftar periksa dan menyimpan bukti; 🔒 deploy | tidak ada kode; bukti di `docs/audit/staging/` | — | `deploy/check.sh` lulus; `restore-test.sh` berhasil; keluaran + tanggal + versi commit terdokumentasi; T29 baru boleh ditandai selesai setelah ini |
| W-03 | Pentest independen | PO menunjuk penguji; SEC menyusun lingkup | tidak ada kode | W-02, W-16 | lingkup: login/OTP/TOTP, sesi, kas, isolasi toko (RLS), token pesanan; laporan diterima; temuan kritis + tinggi selesai dan diuji ulang; persetujuan PO sebelum pilot |

### P1

| ID | Pekerjaan | Pemilik / reviewer | Berkas | Bergantung | Kriteria selesai |
|---|---|---|---|---|---|
| W-04 🔒 | `pnpm check` deterministik | BE / Antigravity | `turbo.json` (dan, bila perlu, skrip `typecheck` di `apps/web/package.json`) | persetujuan konfigurasi | 3 kali `pnpm check` berturut-turut lulus di mesin bersih; tidak ada tes dilewati |
| W-05 | Sembunyikan menu belum berfungsi | FE / Claude | `components/bottom-nav.tsx`, `app/(pembeli)/layout.tsx`, `app/(pedagang)/pedagang/layout.tsx`, `components/placeholder.tsx`; spec e2e navigasi | W-01 merge (berkas web dikerjakan berurutan oleh satu agent) | (1) nav pedagang tanpa "Kasir" (dan item lain yang placeholder); nav pembeli tidak menampilkan tab ke halaman kosong (bila tidak ada tab berfungsi, bar disembunyikan); (2) `/beranda`, `/pesanan`, `/bon`, `/akun`, `/pedagang/kasir`, `/koordinator` tetap dapat dibuka langsung dan menampilkan penjelasan + tautan kembali; (3) `/pesanan/[orderId]`, `/[slugToko]`, `/pedagang/*` yang berfungsi tidak berubah (tes deep link); (4) tidak ada perubahan API |
| UIR-01 | Tinjau design system, rekomendasi layout | FE (dokumen saja) / Claude | `docs/audit/UIR-01.md` | W-01 | peta token + komponen; keputusan nasib `feature/ui-styling-polish`; tidak ada redesign massal; PO menerima |
| W-06 | Responsive + sidebar/tabel Admin | FE / Claude | `app/(admin)/**`, komponen baru `components/admin/**`; **tidak** `components/ui/**` atau `globals.css` (bila perlu → PR tersendiri) | W-05, UIR-01 | (1) ≥1024: sidebar + tabel seperti mockup, ruang layar terpakai; (2) mobile tetap kolom/kartu; (3) teks sekunder `#5A4632`, tanpa hex di komponen; (4) 0 overflow, target ≥48px, axe 0 di 360/390/768/1024/1365; (5) fungsi verifikasi dan pengaturan tidak berubah (e2e admin lulus); (6) screenshot sebelum/sesudah 5 viewport |
| W-07a | Admin: pengelolaan toko dan pengguna | BE → FE | **kontrak dulu:** `packages/shared/src/api.ts`, `apps/api/src/routes/contract.ts`, `docs/openapi.json`, `docs/api.md`; lalu `apps/api/src/routes/admin-stores.ts` (baru); lalu web `app/(admin)/admin/toko/**` | W-06 (FE), kontrak beku | daftar + cari + detail toko/pengguna; tanpa data keuangan toko (keuangan hanya lewat `akses_support`, aturan #5); tes izin (non-admin 403, TOTP wajib); aksi apa pun tercatat `audit_log` |
| W-07b | Admin: audit log | BE → FE | kontrak lalu `routes/admin-audit.ts` (baru), web `admin/audit/**` | W-07a kontrak selesai (kontrak satu per satu) | baca-saja, filter kategori/tanggal, paginasi; tabel append-only tidak disentuh; tes izin; tanpa PII berlebih (nomor HP disamarkan) |
| W-07c | Admin: dashboard | BE → FE | kontrak lalu `routes/admin-dashboard.ts`, web `admin/page` | W-07b | hanya agregat (toko aktif, antrean, pesanan hari ini); tidak ada angka keuangan toko; zona waktu jelas |
| W-07e | Admin: akses bantuan ke satu toko dan jumlah pesanan hari ini per status | BE → FE | kontrak lalu `routes/admin-support.ts` (baru), web `components/admin/support-access.tsx` di detail toko | W-07c; keputusan PO 9 Des 2026 | pesanan hanya terbaca lewat `akses_support` (aturan #5): tiket dan alasan wajib, maksimal 8 jam, kode authenticator segar; hanya jumlah per status; pembukaan dan tiap pembacaan di `audit_log`, penolakan juga; tanpa perubahan skema. Menggantikan "pesanan hari ini" platform-wide pada W-07c (RLS tidak mengizinkan admin membaca pesanan tanpa akses bantuan) |
| W-07d 🔒 | Admin: pengaturan paket dan tagihan | BE → FE | kontrak, migrasi bila perlu, route baru, web | W-07c, persetujuan skema | rancangan dan skema disetujui PO sebelum coding; `canUse()` tetap satu-satunya penentu fitur; tes penurunan paket; audit |
| W-10 | Sinkronisasi dokumentasi dan Git | ORCH | hanya `docs/**`, `CLAUDE.md`, `AGENTS.md` | — | PR kecil terpisah (§5); `handoff.md` = keadaan Git; tidak ada `.env`/ZIP/artefak di commit; `pnpm check:agents` lulus |
| W-11a | Uji offline fallback dan koneksi PWA di perangkat nyata | QA + PO (perangkat) | tidak ada kode; bukti `docs/audit/pwa/` | W-02 (staging), W-19 | `/offline` buatan aplikasi tampil saat reload offline; banner koneksi benar; tidak ada klaim transaksi offline; hasil tertulis |
| W-16 | Verifikasi CI GitHub dan Semgrep | PO + ORCH | tidak ada kode | akses status CI (PO memberi tangkapan/ekspor, atau `gh` dipasang atas izin) | run terakhir `main` hijau termasuk Semgrep; keluaran dicatat di handoff; keputusan 4 PR dependabot |
| W-17a | Rancangan kebijakan session | BE (dokumen) / SEC + Antigravity | `docs/audit/SESSION-POLICY.md` (baru) | — | memetakan tabel kebijakan PO ke implementasi: umur absolut per peran, idle timeout (butuh kolom `last_seen_at` → skema 🔒), penentuan peran saat login untuk pengguna berperan ganda, daftar aksi sensitif yang butuh autentikasi ulang, perilaku logout-all; PO menyetujui rancangan |
| W-17b 🔒 | Migrasi skema session | BE | `packages/db/**` saja | W-17a disetujui | migrasi + tes isolasi; tidak ada perubahan perilaku |
| W-17c 🔒 | Penegakan idle/maks di API | BE | `apps/api/src/{session,guard}.ts`, rute auth | W-17b | tes per peran: idle, maks, kedaluwarsa, cabut; review keamanan Antigravity |
| W-17d 🔒 | Autentikasi ulang aksi sensitif | BE → FE | rute aksi sensitif, komponen prompt web | W-17c | pembatalan/koreksi, ubah rekening (OTP), kelola karyawan menolak tanpa autentikasi ulang segar; ditolak tercatat audit |
| W-17e | UX sesi berakhir | FE / Claude | `lib/api/**`, komponen toast/redirect | W-17c | pesan Bahasa Indonesia jelas, tidak ada kehilangan input diam-diam |
| W-19 | Uji PWA di Android murah | QA + PO (perangkat) | bukti `docs/audit/pwa/` | W-02 | cold start, RAM, instal ke layar utama, alur pesanan pembeli dan papan pesanan pedagang, jaringan lemah; catatan Play/TWA hanya bila PO meminta |

### P2 / ditunda

| ID | Pekerjaan | Catatan |
|---|---|---|
| W-11b | Transaksi offline + antrean sinkronisasi | Ditunda. Prasyarat sebelum boleh dimulai: mekanisme sinkronisasi + idempotensi **teruji** untuk stok, kas, status pesanan. Jangan diklaim tersedia. |
| W-12 | Tes tambahan loading/error | skenario `mock-api.ts` per layar |
| W-13 | Penyempurnaan visual minor | console 404/401, header pedagang |
| W-14 | Timeout tes CLI admin | **Selesai** (lihat `docs/handoff.md` 2026-12-08): `apps/api/test/admin-cli.test.ts` memakai batas waktu 90 detik pada dua tes yang memulai proses `tsx` sungguhan, sebelumnya gagal acak saat gerbang lokal berjalan paralel. |
| W-15 | Pembersihan branch/worktree | **Selesai 15 Des 2026** atas persetujuan PO: 18 branch lokal yang sudah sepenuhnya masuk `origin/main` dihapus (tanpa kehilangan komit). Worktree lama dari inventaris 8 Des sudah tidak ada di disk (dibersihkan di luar sesi ini). `backup/audit-codec-8d0fb16` (milik PO) tidak disentuh. |
| W-18 | Tinjau rate limit rute publik | **Selesai 15 Des 2026.** `GET /v1/stores/:slug` dan `/v1/stores/:slug/products` hanya mengandalkan batas global (300/menit); slug toko mudah ditebak (nama toko), jadi bisa dipakai mengikis seluruh katalog. Diberi batas 60/menit, sama seperti `/v1/search/stores`. Rute lain yang hanya pakai batas global (`markets`, `support-contact`, `plan-prices`, status pendaftaran, foto produk) dinilai aman: data statis tanpa nilai pencarian, atau kunci berupa UUID yang tidak bisa ditebak. |

## 4. Matriks konflik berkas (dua agent tidak boleh mengubah berkas yang sama)

| Berkas / area | Pemilik tunggal | Aturan |
|---|---|---|
| `packages/shared/src/api.ts`, `apps/api/src/routes/contract.ts`, `docs/openapi.json`, `docs/api.md`, `RESERVED_SLUGS` | BE | **Satu PR kontrak terbuka pada satu waktu.** W-07a→b→c→d berurutan; kontrak dibekukan sebelum FE mulai |
| `apps/web/src/components/ui/**`, `app/globals.css`, token | FE | Hanya lewat PR desain tersendiri, setelah UIR-01 |
| `components/bottom-nav*.tsx`, layout `(pembeli)`/`(pedagang)` | FE (W-05) | W-06 tidak menyentuhnya |
| `app/(admin)/**`, `components/admin/**` | FE (W-06 lalu W-07 FE) | berurutan |
| `apps/web/src/content/**`, `app/page.tsx` | FE (W-01) | selesai/merge sebelum W-05 dan sebelum keputusan `ui-styling-polish` diterapkan |
| `apps/api/src/{session,guard}.ts`, rute auth, `packages/db/**` migrasi | BE (W-17b–d) | PR tersendiri; tidak boleh paralel dengan W-07 yang menyentuh `guard.ts`; W-07 tidak mengubah `guard.ts` |
| `turbo.json`, `package.json` akar | BE (W-04) | PR tersendiri |
| `docs/plan.md`, `docs/handoff.md` | ORCH saja | agent lain menulis di `docs/review/<ID>.md` |
| `CLAUDE.md`/`AGENTS.md` | ORCH, PR dokumen | selalu `pnpm sync:agents` |
| `deploy/**` | BE hanya atas permintaan PO 🔒 | W-02 tidak mengubah berkas ini; temuan menjadi task baru |

## 5. Daftar PR dan urutan

Satu task = satu branch = satu worktree = satu implementer. Semua dari `main` terbaru. PR kecil (<30 menit review). Tidak ada PR yang mencampur UI, skema DB, dan auth.

**Gelombang 0 — dokumen (ORCH, tanpa kode, PR terpisah):**
- PR-D1 `docs/ops-rules`: `CLAUDE.md`, `AGENTS.md`, `AI-TEAM-OPERATING-MODEL.md`, `ANDROID-DELIVERY-STRATEGY.md`, `README-AGENT.md`, `AGENT-PROMPTS.md`, `UI-UX-REMEDIATION-PLAN.md`
- PR-D2 `docs/plan-handoff`: `plan.md`, `handoff.md`, dokumen sumber `BakulanKu-Rencana-Project.md` (perubahan yang sudah ada), `BakulanKu-Prompt-Awal-Agent.md`
- PR-D3 `docs/audit`: laporan di `docs/audit/*.md` + `metrics.json`. Screenshot PNG (±21 MB, 265 berkas) **tidak ikut** sampai PO memutuskan (artefak besar); alternatifnya arsip di luar Git.

**Gelombang 1 (paralel, berkas berbeda):**
- PR-01 W-01 (FE) · PR-02 W-04 (BE) · PR-03 W-17a (dokumen) · W-02/W-16 (PO) · UIR-01 dimulai setelah PR-01 merge.

**Gelombang 2:**
- PR-04 W-05 (FE) · PR-05 kontrak W-07a (BE) · UIR-01 selesai → keputusan `ui-styling-polish`.

**Gelombang 3:**
- PR-06 W-06 (FE admin) ∥ PR-07 API W-07a (BE) ∥ PR-08 W-17b (migrasi session, 🔒) — berkas tidak beririsan.

**Gelombang 4:**
- PR-09 FE W-07a · PR-10 W-17c 🔒 · PR-11 kontrak W-07b.

**Gelombang 5 dan seterusnya:** W-07b API+FE, W-17d/e, W-07c, W-07d 🔒; paralel dengan W-03 (pentest) bila staging siap. W-11a/W-19 jalan setelah staging.

Perubahan baru tidak boleh melewati W-02/W-03 menuju pilot.

## 6. Pemeriksaan konflik dengan cabang yang ada

| Cabang | Menyentuh | Konflik dengan | Rekomendasi (menunggu PO) |
|---|---|---|---|
| `feature/ui-styling-polish` (2 commit) | `app/page.tsx`, `bottom-nav*.tsx`, `ui/card.tsx`, `buyer/{order-status-view,product-card,store-front}.tsx`, `merchant/orders/order-board.tsx` | W-01 (`page.tsx`), W-05 (`bottom-nav`), W-06/UIR-01 (`card.tsx`) | Jangan merge sekarang. Tinjau di UIR-01; ambil per bagian lewat PR sendiri atau arsipkan. W-01 dan W-05 mulai dari `main` |
| `feature/t27-e2e-pembeli` (4 commit) | `e2e/alur-pembeli.spec.ts`, `docs/review/T27-pembeli.md`, `docs/handoff.md` | W-01/W-05 menyentuh `e2e/landing`/navigasi: tidak beririsan; `handoff.md` hanya ORCH | Kandidat PR tes tersendiri setelah ditinjau |
| `review/cabang-antigravity` | gabungan dua cabang di atas + 2 commit "tmp" | semua di atas | Cabang review sementara; jangan jadi dasar PR |
| `.claude/worktrees/*`, `BakulanKu-agy-*` | cabang yang hampir semuanya sudah ter-merge | tidak ada | tidak dihapus; lihat `GIT-INVENTORY.md` |

## 7. W-08 dan W-09: tidak dikerjakan sekarang, tetap di roadmap

| ID | Pekerjaan | Dependensi dan syarat yang dipertahankan |
|---|---|---|
| W-08 🔒 | QRIS / webhook pembayaran | Persetujuan PO sebelum mulai. Webhook berbasis database (klaim event + kas dalam **satu** transaksi), verifikasi tanda tangan, idempoten; tes duplikat, tanda tangan salah, urutan terbalik, gagal di tengah (SEC-02, aturan #7, #12). Setelah W-02/W-03 dan kebijakan session. Landing tidak boleh mengklaim sampai selesai (W-01). |
| W-09 | Koordinator pasar | Tes penolakan dulu: koordinator tidak boleh melihat `kas`, `piutang`, laporan toko (aturan #3, SEC-03); API sebelum UI; setelah W-07 (pola admin). |

## 8. Gerbang menuju pilot pedagang nyata

Semua harus terpenuhi dan dicatat di `handoff.md` dengan bukti: W-01 merge · W-02 (staging terpasang, `check.sh` lulus, `restore-test.sh` berhasil) · W-16 · W-03 selesai dengan temuan kritis/tinggi ditutup · W-05 · W-17 minimal c (penegakan idle/maks) · persetujuan eksplisit PO.
