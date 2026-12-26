# Rencana implementasi Fase 1 (MVP)

Tujuan fase: uji coba di **1 pasar**. Isinya: landing + daftar pedagang, verifikasi admin, halaman toko publik, pesanan lewat link WA, status & notifikasi, bayar saat ambil dengan kode ambil, harga harian, pengeluaran & buku kas.

Di luar fase ini: QRIS, bon pelanggan (fase 2); kasir, laporan laba rugi, karyawan & izin, Android (fase 3).

**Status terkini dan pembagian tugas antar-agen:** lihat `handoff.md`.

**Cara kerja:** satu tugas = satu branch = satu PR, bisa direview < 30 menit. Tes ditulis dulu. Selesai berarti memenuhi kriteria di bawah **dan** Definition of Done di `CLAUDE.md`.

🔒 = menyentuh skema DB, auth, pembayaran/kas, atau deploy → **butuh persetujuanmu sebelum dikerjakan**.

## A. Dasar

| ID | Tugas | Butuh | Kriteria selesai |
|---|---|---|---|
| T01 | Commit fondasi, push ke GitHub, aktifkan CI dan proteksi `main` | - | CI hijau di GitHub; `docker compose up` + `pnpm db:migrate` + `pnpm dev` jalan di mesin bersih |
| T02 🔒 | Layanan OTP: simpan hash di Redis, kedaluwarsa 5 menit, maksimal 5 percobaan, jeda kirim ulang 45 detik, 5 per jam per nomor; rate limit API pindah ke Redis | T01 | Tes: kode salah, kedaluwarsa, terlalu sering; respons sama untuk nomor terdaftar dan tidak; OTP tidak muncul di log |
| T03 🔒 | Sesi: `otp/request`, `otp/verify`, `logout`, `me`; cookie httpOnly; cek `Origin` untuk request yang mengubah data | T02 | Tes login-logout, sesi dicabut/kedaluwarsa ditolak, request lintas origin ditolak |
| T04 🔒 | Penjaga akses dari kontrak (`auth`, `permission`, `feature`) + helper audit, termasuk percobaan ditolak | T03 | Tes menelusuri **semua** route: tanpa sesi 401, toko orang lain 404, tanpa izin 403; penjaga aktif sebelum handler mana pun ditulis |
| T05 | Antrean notifikasi + `WazapAdapter` (layanan wazap.bolinggo.org; token di `.env`, bukan repo), template pesan Bahasa Indonesia | T01 | OTP sampai ke nomor uji lewat WAZAP; job gagal diulang; log tanpa nomor/isi pesan; job selesai dihapus dari Redis. Dev tanpa WA: pesan ditulis ke outbox lokal yang di-gitignore |
| T06 | Komponen dasar UI (input, kartu, sheet, tombol +/−, angka rupiah besar), klien API bertipe, penanganan galat dan sinyal putus; **Playwright** untuk tes dan tangkapan layar di browser (360px), ikut di CI | T01 | Dicek di layar 360px lewat Playwright; tombol ≥ 48px; cek aksesibilitas otomatis (axe) lulus |

## B. Pedagang bergabung

| ID | Tugas | Butuh | Kriteria selesai |
|---|---|---|---|
| T07 | API pendaftaran: daftar pasar, daftar, kirim ulang OTP, verifikasi, status | T04, T05 | Tes alur penuh; nomor yang sudah punya pendaftaran aktif ditolak dengan pesan ramah |
| T08 | Web: landing page (urutan sesuai PRD §6) + form daftar 3 langkah | T06, T07 | 5 isian + referral opsional; LCP < 2,5 dtk pada profil 3G cepat |
| T09 | API admin: antrean, setujui, tolak; kirim link onboarding via WA; skrip CLI membuat admin | T07 | Tes: non-admin ditolak, persetujuan membuat toko + pemilik + uji coba 30 hari + audit |
| T10 | Web admin: verifikasi pedagang dan halaman masuk | T06, T09 | Setujui/tolak dari browser; keputusan terlihat di audit log |
| T11 | Halaman kebijakan privasi, syarat layanan, bantuan | T06 | Teks disetujui product owner (idealnya ditinjau soal UU PDP) |

## C. Produk dan toko

| ID | Tugas | Butuh | Kriteria selesai |
|---|---|---|---|
| T12 | API produk dan harga harian | T04 | Tes izin `produk.ubah`; harga terakhir ≤ hari ini dipakai; "hari ini" mengikuti zona waktu toko |
| T13 | Web: daftar/tambah produk dan layar "Harga hari ini" (±1rb) | T06, T12 | Update 5 harga tanpa mengetik; penanda sudah dicek |
| T14 | Kontrak + API + web: pengaturan toko (jam buka, terima pesanan, link) dan onboarding terpandu | T13 | Endpoint baru masuk kontrak; bagikan link ke WA berfungsi |
| T15 | API toko publik dan katalog | T12 | Toko nonaktif 404; tidak ada kolom sensitif di respons |
| T16 | Web `/[slugToko]`: katalog, keranjang (¼ ½ 1 kg), checkout tanpa login | T06, T15 | Bisa dipakai di 360px; keranjang bertahan bila halaman dimuat ulang |

## D. Pesanan

| ID | Tugas | Butuh | Kriteria selesai |
|---|---|---|---|
| T17 🔒 | Migrasi: fungsi DB untuk membaca paket toko dan jumlah pesanan bulan berjalan dari konteks publik | T04 | Hanya mengembalikan boleh/tidak; tes bahwa data langganan tidak bocor |
| T18 | API buat pesanan, lihat, batalkan (pembeli); idempoten; batas 100/bulan lewat `canUse`/`limitsFor`; rate limit per nomor | T15, T17 | Harga dihitung server; kirim ulang tidak membuat pesanan ganda; tes pesanan ke-101 |
| T19 | Web: kirim pesanan dan halaman status dari link rahasia | T16, T18 | Token tidak terkirim ke server lain atau log; timeline sesuai riwayat |
| T20 | API papan pesanan, detail, konfirmasi harga (barang habis/diganti), ubah status, batalkan | T04, T05, T18 | Semua perubahan lewat state machine; total memakai `lineTotal`; batal hanya pemilik + audit; notifikasi WA per status; kode ambil unik |
| T21 | Web pedagang: papan pesanan dan layar konfirmasi harga | T06, T20 | Sesuai mockup; total berubah saat berat diubah |
| T22 🔒 | Selesaikan dengan kode ambil: pembayaran + baris kas dalam satu transaksi; kunci setelah 5 kode salah | T20 | Tes: ganda tidak membuat kas ganda; gagal di tengah tidak meninggalkan data separuh |
| T23 | Web: input kode ambil di lapak | T21, T22 | Pilih tunai/QRIS di lapak; pesan jelas bila kode salah |

## E. Uang

| ID | Tugas | Butuh | Kriteria selesai |
|---|---|---|---|
| T24 🔒 | API pengeluaran (catat, daftar, batalkan lewat pembalik) | T04 | Pengeluaran + kas atomik; idempoten; izin dan audit diuji |
| T25 🔒 | API buku kas, ringkasan harian, koreksi | T22, T24 | Karyawan tanpa `kas.lihat_laporan` 403; koreksi hanya pemilik + audit |
| T26 | Web pedagang: layar Kas dan catat pengeluaran | T06, T25 | Kategori sesuai mockup; foto nota **belum** (butuh keputusan penyimpanan file) |

## F. Siap uji coba

| ID | Tugas | Butuh | Kriteria selesai |
|---|---|---|---|
| T27 | Tes end-to-end Playwright: daftar → setujui → isi harga → pesan → konfirmasi → ambil → kas | T10, T19, T23, T26 | Jalan di CI pada viewport 360px |
| T28 🔒 | Pengerasan: TOTP admin, Semgrep di CI, CSP web, tinjau checklist OWASP | T27 | Tidak ada temuan tinggi terbuka |
| T29 🔒 | Deploy: VPS Indonesia + Cloudflare, secret, backup harian terpisah, uji pulihkan, pemantauan | T28 | Dikerjakan/dijalankan olehmu; agen hanya menyiapkan skrip dan dokumen |
| T30 | Pentest independen (login, kas, isolasi toko) | T29 | Temuan kritis dan tinggi ditutup sebelum pedagang sungguhan memakai |

## Urutan dan paralel

Jalur utama: T01 → T02 → T03 → T04 → T12 → T15 → T17 → T18 → T20 → T22 → T25 → T27.
T05 dan T06 bisa dikerjakan paralel sejak awal; tugas web menyusul API pasangannya.

## Risiko

| Risiko | Penanganan |
|---|---|
| Nomor WA diblokir (Baileys tidak resmi) — OTP ikut mati | Nomor khusus untuk uji coba; ajukan WhatsApp Business API sejak awal fase 1 karena verifikasinya lama |
| Pedagang tidak sempat konfirmasi harga saat ramai | Uji alur di lapak (fase 0) sebelum T21 |
| Sinyal pasar buruk | Idempotensi sejak awal; offline penuh menyusul fase 3 |
| Isolasi data bocor lewat tabel baru | Tes CI menolak tabel ber-`toko_id` tanpa RLS; setiap tabel baru wajib punya tes isolasi |

## CR-01: barang kelontong / toserba

Dasar dan keputusan terbuka: [cr-01-dampak.md](cr-01-dampak.md). Urutan dan default di bawah mengikuti bagian 0 dokumen itu.

**Dampak ke tugas lama:** T12, T13 digantikan C09–C10 dan C16. T15, T16, T18, T19, T20, T21, T22 tetap ada, tetapi dikerjakan **bersama** tambahan di C11–C18 dalam bentuk barunya (jangan bangun versi lama dulu). T14 mendapat pengaturan "terima otomatis". T23–T26 tidak berubah.

### Fase 1 (MVP)

| ID | Label | Tugas | Butuh | Kriteria selesai |
|---|---|---|---|---|
| C01 | CR-01 | `shared`: konversi satuan, harga grosir, `lineTotal` berbasis "ditimbang" | - | Tes renceng/dus/sak, batas grosir, pecahan tidak sah |
| C02 | CR-01 | `shared`: jenis produk, fitur paket & batas 100 produk, izin `stok.*` | - | Tes tabel fitur PRD v0.3 lengkap |
| C03 | CR-01 | `shared`: transisi baru + `canAcceptDirectly` | C01 | Semua transisi sah/tidak sah; stok cukup vs kurang |
| C04 | CR-01 🔒 | Migrasi: `kategori`, kolom `produk`, `produk_satuan`, satuan ke teks, backfill; `setujui_pendaftaran` membuat kategori | C02 | Tes migrasi dari data lama; tes isolasi tabel baru |
| C05 | CR-01 🔒 | Migrasi: `produk_stok`, `stok_mutasi` append-only + trigger saldo | C04 | UPDATE/DELETE ditolak; saldo selalu = jumlah mutasi; publik tidak bisa membaca stok |
| C06 | CR-01 🔒 | Migrasi: kolom `item_pesanan`, `item_pesanan_modal`, `jawab_pengganti`, `terima_otomatis` | C05 | Disetujui/ditolak diuji di DB; pembeli tidak bisa membaca HPP |
| C07 | CR-01 🔒 | Migrasi: penegakan tembakau (flag, policy, trigger, satuan diizinkan, `produk_id` wajib untuk pembeli) | C06 | Tembakau tak terlihat publik; sisipan non-kasir ditolak |
| C08 | CR-01 | Kontrak API fase 1 + `openapi.json`, `api.md` | C03 | Review kontrak olehmu; tes cakupan & izin |
| C09 | CR-01 | API kategori & produk (jenis, satuan, batas paket) + harga harian | C07, C08, T04 | Multi-satuan ditolak untuk Pemula; produk ke-101 ditolak |
| C10 | CR-01 | API stok awal, koreksi satu produk, riwayat mutasi | C09 | Koreksi = mutasi baru + audit; karyawan tanpa izin 403 |
| C11 | CR-01 | API katalog publik (dengan T15) | C09 | Tanpa tembakau, tanpa angka stok/modal |
| C12 | CR-01 | API buat pesanan dengan satuan, grosir, izin ganti, terima otomatis (dengan T18) | C11, T17 | Harga dihitung server; **rokok ditolak** di endpoint online |
| C13 | CR-01 | API Terima & konfirmasi dengan stok dan pengganti (dengan T20) | C10, C12 | Dua Terima bersamaan tidak melampaui stok |
| C14 | CR-01 | API jawaban pengganti + notifikasi WA | C13 | Setuju/tolak; hanya pemilik pesanan |
| C15 | CR-01 🔒 | Selesaikan pesanan: pembayaran, kas, stok, HPP, status dalam satu transaksi (dengan T22) | C13 | Tes galat di tengah: tidak ada sisa; kirim ulang tidak memotong dua kali |
| C16 | CR-01 | Web pedagang: produk & stok, harga harian, onboarding | C09, C10, T06 | 360px; tambah barang kemasan tanpa mengetik berlebihan |
| C17 | CR-01 | Web pembeli: satuan, izin ganti, jawab pengganti (dengan T16, T19) | C12, C14, T06 | Alur pengganti bisa selesai dari link |
| C18 | CR-01 | Web pedagang: Terima dan konfirmasi dengan pengganti (dengan T21) | C13, T06 | Satu ketukan untuk pesanan kemasan |

T27 (tes end-to-end) bertambah satu alur kemasan (Terima) dan satu alur pengganti.

### Fase 3

| ID | Label | Tugas | Butuh | Kriteria selesai |
|---|---|---|---|---|
| C19 | CR-01 🔒 | Katalog induk + barcode (migrasi, API, admin) | C09 | Tambah produk dari scan/cari; sumber data awal sudah diputuskan |
| C20 | CR-01 🔒 | Pemasok & kulakan: stok, pengeluaran, kas, HPP dalam satu transaksi | C15 | Tes rata-rata tertimbang; gagal di tengah tidak ada sisa; paket Pemula ditolak |
| C21 | CR-01 🔒 | Stok opname & peringatan stok menipis | C10 | Opname banyak produk diaudit; paket Pemula ditolak |
| C22 | CR-01 🔒 | API kasir: satuan, grosir, tembakau tatap muka, pengingat umur | C15 | Satu transaksi DB; idempoten untuk antrean offline |
| C23 | CR-01 | Web kasir + scan barcode | C19, C22 | Berjalan di HP murah |
| C24 | CR-01 | Web kulakan, pemasok, opname, riwayat mutasi | C20, C21 | Sesuai mockup baru |
| C25 | CR-01 | Laporan untung per produk & nilai stok | C20 | Rumus disetujui; kulakan tidak terhitung dua kali |


---

## G. Audit kualitas UI/UX dan delivery Android (rencana lanjutan)

Bagian ini ditambahkan setelah review dokumen snapshot 8 Desember 2026. Semua task baru berstatus menunggu audit baseline. Jangan mulai redesign atau membuat aplikasi Android native sebelum UIR-00 dan AND-00 selesai serta disetujui product owner.

| ID | Task | Agen utama | Dependensi | Kriteria selesai | Status |
|---|---|---|---|---|---|
| UIR-00 | Audit read-only seluruh UI yang ada, screenshot before, mockup comparison, temuan per route dan viewport | Claude Code + Antigravity | Repo aktual tersedia; akses mockup atau export | `docs/audit/UI-UX-BASELINE.md` berisi severity, reproduksi, screenshot 360/390/768/1024/1365px dan daftar prioritas | **Laporan selesai 8 Des 2026** (`docs/audit/UI-UX-BASELINE.md`, metrik `docs/audit/ui/UIR-00/metrics.json`; screenshot diarsipkan di luar Git); temuan diterima PO |
| UIR-01 | Review design tokens, layout primitives, navigasi, typography, component inventory | Antigravity | UIR-00 | Rekomendasi tertulis dan design-system acceptance oleh product owner; belum ada redesign massal | **Selesai** (PR #16, `docs/audit/UIR-01.md`); integrasi `ui-styling-polish` tahap 1–4 sudah di `main` (Card dengan token `surface` dan `shadow-card`) |
| UIR-02 | Penyempurnaan landing page, pendaftaran, OTP, dan onboarding pedagang | Antigravity | UIR-01; API contract tetap | Visual QA, E2E, accessibility, screenshot before/after, tanpa API change tersembunyi | Dicek ulang 25 Des 2026: tidak ada temuan baru di 360px |
| UIR-03 | Penyempurnaan buyer storefront, cart, checkout, order status, substitution | Antigravity | UIR-01; OpenAPI dibekukan | Skenario buyer lulus; semua status dan error state benar; screenshot before/after | Dicek ulang 25 Des 2026: tidak ada temuan baru di 360px |
| UIR-04 | Penyempurnaan merchant pesanan, produk/stok, harga harian, kas | Antigravity | UIR-01; OpenAPI dibekukan | Alur harian singkat, 360px dan desktop lulus, regression test lulus | Selesai 25 Des 2026 (UIR-04a: layar harian di 360px; lihat handoff) |
| UIR-05 | Penyempurnaan admin platform (koordinator dihapus 25 Des 2026) | Antigravity | UIR-01 | Tabel/filter/form responsif, izin dan data keuangan tidak bocor, QA lulus | Admin selesai 25 Des 2026 (header, bingkai, placeholder; lihat handoff). Halaman koordinator dihapus atas keputusan PO 25 Des 2026 |
| UIR-06 | Final UI regression, accessibility, responsive, weak-network states | Antigravity QA + Claude Code | UIR-02 s.d. UIR-05 | Tidak ada blocker, screenshot, console, axe, Playwright, pnpm check lulus | Selesai 25 Des 2026 kecuali uji offline/service worker di perangkat nyata (UX-05); lihat handoff |
| AND-00 | Audit Next.js, session/cookie, route dinamis, server features, dan feasibility Capacitor | Claude Code + Antigravity | Source repo aktual | Laporan opsi A/B/C, POC kecil, risiko auth/CORS/deeplink/offline/native, dan rekomendasi berhenti untuk persetujuan | **Inventaris + laporan selesai 8 Des 2026** (`docs/audit/ANDROID-FEASIBILITY.md`); POC tidak dibuat; PO memilih opsi C |
| AND-01 | Keputusan arsitektur Android dan setup aplikasi mobile sesuai hasil AND-00 | Product owner + BK-ORCH | AND-00 | Keputusan tertulis dan boundary apps/web vs apps/mobile disetujui | **Diputuskan PO 8 Des 2026: opsi C (PWA online-first); tidak ada `apps/mobile`** |
| AND-02 | Android vertical slice: login/sesi, buyer storefront, order status, merchant order board | Antigravity | AND-01; API contract dibekukan | Build debug di perangkat/emulator, deep links, secure session, network failure states, test lulus | **Ditunda** (native fase berikutnya, perlu persetujuan PO dan rancangan token auth) |
| AND-03 | Native capabilities: FCM, camera/barcode, offline queue dan printer bila diprioritaskan | Antigravity + BK-BE | AND-02; API/idempotency tersedia | Permission review, security review, duplicate/offline tests dan uji perangkat rendah | **Ditunda** (lihat W-11b; offline transaksional tidak boleh diklaim) |
| SEC-00 | Audit ulang gap OWASP/T28, RLS CR-01, privacy retention, server config dan T30 readiness | Antigravity Security + Claude Code | Repo & server status aktual | Security baseline diperbarui, temuan P0/P1 ditutup, pentest independen dijadwalkan | **Laporan selesai 8 Des 2026** (`docs/audit/SECURITY-BASELINE.md`, tahap baca kode); temuan ditutup lewat W-02, W-03, W-16, W-17 |

### Aturan pembagian kerja untuk task baru

- Claude Code: orchestrator, backend, API contract, integrasi, dan review kode frontend.
- Antigravity: frontend, Android setelah keputusan, visual QA, dan review backend/security read-only.
- UIR-00 dan AND-00 adalah audit read-only. Implementasi baru boleh dimulai setelah product owner menyetujui laporan.
- Untuk satu fitur yang memerlukan backend dan frontend, kunci OpenAPI/payload/error model terlebih dahulu. Backend dan frontend boleh berjalan paralel sesudah kontrak dibekukan.
- Satu PR tidak boleh mencampur redesign UI, migrasi DB, dan perubahan auth/payment sekaligus.
- Kriteria terperinci terdapat di `docs/UI-UX-REMEDIATION-PLAN.md`, `docs/ANDROID-DELIVERY-STRATEGY.md`, dan `docs/AI-TEAM-OPERATING-MODEL.md`.

## H. Rencana pasca-audit (keputusan Product Owner, 8 Desember 2026)

Dasar: `docs/PRODUCT OWNER DECISION — BAKULANKU.md`. Rincian lengkap (berkas yang disentuh, dependensi, kriteria selesai, matriks konflik, daftar PR): [audit/WORK-BREAKDOWN.md](audit/WORK-BREAKDOWN.md). **Status per 9 Desember 2026:** Gelombang 0, 1, dan 2 sudah dikerjakan dan di-merge (lihat kolom Status dan [handoff.md](handoff.md) §10–§11). 🔒 = persetujuan per PR.

| ID | Prioritas | Tugas | Pemilik | Bergantung | Status |
|---|---|---|---|---|---|
| W-01 | P0 | Koreksi klaim landing/bantuan/syarat; fitur belum ada ke "Dalam Pengembangan", tanpa tanggal | FE | keputusan nasib `ui-styling-polish` | selesai, PR #8 |
| W-02 🔒 | P0 | Pasang `deploy/` di staging; `check.sh` + `restore-test.sh`; bukti tertulis | PO + ORCH | – | selesai 15 Des 2026 di `bakulanku.bolinggo.org` (PostgreSQL 18); bukti `docs/audit/staging/HASIL-2026-12-15.md` |
| W-03 | P0 | Pentest independen sebelum pilot | PO + SEC | W-02, W-16 | belum |
| W-04 🔒 | P1 | `pnpm check` deterministik (`turbo.json`) | BE | – | selesai, PR #9 |
| W-05 | P1 | Sembunyikan menu placeholder dari navigasi; deep link tetap hidup | FE | W-01 | selesai, PR #15 |
| UIR-01 | P1 | Tinjau design system + putuskan `ui-styling-polish` | FE (dokumen) | W-01 | selesai, PR #16; integrasi `ui-styling-polish` tahap 1–3 di-merge (#26, #27, #28), `card.tsx` menunggu PR desain dan persetujuan PO |
| W-06 | P1 | Responsive + sidebar/tabel Admin (`#5A4632`, mockup) | FE | W-05, UIR-01 | selesai, PR #22 (sidebar dari 1024px, tabel antrean, tes 5 lebar layar) |
| W-07a–e | P1 | Admin lanjutan: (a) toko & pengguna, (b) audit log, (c) dashboard, (d) 🔒 paket & tagihan, (e) akses bantuan dan pesanan toko hari ini; kontrak dulu | BE → FE | W-06; kontrak berurutan | (a) selesai: kontrak #17 dan #20, handler #21, UI #23; (b) selesai: kontrak #32, handler #33, UI #34; (c) selesai: kontrak #35, handler #36, UI #37 (`/admin/ringkasan`, hanya agregat, tanpa pesanan); (e) selesai: kontrak #38, handler #39, UI #40 (keputusan PO 9 Des 2026: jumlah per status saja, kode authenticator segar, lewat `akses_support`, tanpa perubahan skema); (d) selesai: rancangan dan migrasi disetujui PO 9–10 Des 2026, kontrak+handler+migrasi 0011/0012 #55–#56, UI #57 (`billing-sheets.tsx`, `subscription-panel.tsx`), ganti rekening platform wajib kode authenticator baru (keputusan PO 10 Des 2026) |
| W-10 | P1 | Sinkronisasi dokumentasi dan Git; PR dokumen kecil terpisah | ORCH | – | berjalan; dokumen status diperbarui lewat PR kecil terpisah |
| W-11a | P1 | Uji offline fallback dan koneksi PWA di perangkat nyata | QA + PO | W-02, W-19 | menunggu |
| W-16 | P1 | Verifikasi CI GitHub + Semgrep | PO + ORCH | akses status CI | diganti: CI GitHub dihapus atas keputusan PO (PR #19); gerbang lokal `scripts/check-local.sh`, hasil dicatat di `docs/audit/ci/local-runs/`; Semgrep dilepas dari gerbang pilot |
| W-17a | P1 | Rancangan kebijakan session (idle/maks per peran, autentikasi ulang aksi sensitif) | BE (dok) + SEC | – | dokumen di `main`, PR #10 (`docs/audit/SESSION-POLICY.md`); implementasi lewat W-17b |
| W-17b–e 🔒 | P1 | Migrasi session, penegakan idle/maks, autentikasi ulang, UX; PR tersendiri + review keamanan | BE → FE | W-17a disetujui | **Selesai.** #43 (migrasi), #44 (idle/maks), #45 (teks privasi per peran), #46–#48 (autentikasi ulang: kontrak, handler, dialog), #49 (UX sesi berakhir); `PUT .../bank-account` memakai izin sensitif `rekening.ubah` (autentikasi ulang), mencabut semua sesi lain, dan mencatat audit (sudah ada sebelum catatan "sisa" ini ditulis — catatan itu usang). Keputusan PO soal `stock-adjustments` dan koordinator sudah diambil 9 Des 2026 (lihat `handoff.md`). Ganti nomor HP login bukan utang W-17: belum ada fitur atau permintaan untuk itu sama sekali (tidak ada di PRD, tidak ada rute); kalau kelak dibuat, syaratnya (izin sensitif + cabut semua sesi) tetap tertulis di `handoff.md`. |
| W-19 | P1 | Uji PWA di Android murah | QA + PO | W-02 | menunggu |
| SES-01..04 🔒 | P2 | Sesi per perangkat: satu sesi aktif untuk admin dan karyawan/kasir, daftar perangkat aktif untuk pemilik, pemberitahuan WhatsApp saat ada masuk dari perangkat baru; empat PR terpisah + review keamanan | BE → FE | rencana disetujui PO + persetujuan skema (migrasi 0070) | **Rencana ditulis 25 Des 2026** (`docs/superpowers/plans/2026-12-25-sesi-perangkat.md`); rencana dan jawaban 7 pertanyaan disetujui PO 25 Des 2026; **Tahap 1 dikerjakan 25 Des 2026** (migrasi 0070 + cookie `__Host-bk_device` + teks privasi, tanpa perubahan perilaku; menunggu review dan gabung); Tahap 3, 2, 4 masing-masing menunggu persetujuan PO; migrasi 0070 di server menunggu persetujuan PO; **Tahap 1 digabung ke main 25 Des 2026**; **Tahap 3 dikerjakan 25 Des 2026** (daftar dan akhiri perangkat: `GET /v1/auth/sessions`, `DELETE /v1/auth/sessions/:sessionId`, layar di Profil pemilik; digabung ke main 25 Des 2026); **Tahap 2 dikerjakan 25 Des 2026** (satu sesi aktif untuk admin dan karyawan/kasir, `401 sesi_diganti`, sheet "masuk di perangkat lain"; menunggu review dan gabung); pembersihan baris sesi lama ternyata sudah ada (30 hari, migrasi 0009), hanya teks privasi dan tes yang ditambah; **Tahap 4 dikerjakan 25 Des 2026** (pemberitahuan WhatsApp perangkat baru ke pemilik, jenis pesan `keamanan`; menunggu review, gerbang, dan uji nyata dengan gateway) |
| W-11b | P2/ditunda | Transaksi offline + antrean sinkronisasi | – | idempotensi + sinkronisasi teruji | ditunda |
| W-12, W-13 | P2 | Tes loading/error; visual minor | lihat WORK-BREAKDOWN | – | menunggu |
| W-14 | P2 | Timeout tes CLI admin | lihat WORK-BREAKDOWN | – | selesai (`docs/handoff.md` 2026-12-08): batas waktu 90 detik pada tes CLI admin yang memulai proses tsx |
| W-18 | P2 | Rate limit rute publik | lihat WORK-BREAKDOWN | – | selesai 15 Des 2026 |
| W-15 | P2 | Pembersihan branch/worktree — hanya atas persetujuan PO, **setelah** hasil merge W-21 terverifikasi; inventaris di [audit/GIT-INVENTORY.md](audit/GIT-INVENTORY.md) | PO | W-21 | selesai 15 Des 2026: 18 branch lokal yang sudah masuk `origin/main` dihapus |
| W-20 | P1 | Standarisasi sapaan "Anda" di web, landing, pembeli, pedagang, admin, pesan WhatsApp, notifikasi sistem (keputusan PO 8 Des 2026) | FE (web) + BE (templat WA/error API) | W-01 | selesai, PR #11 |
| W-21 | P1 | Integrasi tiga cabang lama lewat PR terpisah: `feature/t27-e2e-pembeli`, `review/cabang-antigravity` (sisa commit), lalu `feature/ui-styling-polish` setelah W-01, W-05, UIR-01; audit diff, tes, konflik manual, tanpa force merge | ORCH (audit/integrasi), Antigravity (tinjau FE) | W-01, W-05, UIR-01 (khusus `ui-styling-polish`) | selesai: `t27-e2e-pembeli` #12; `review/cabang-antigravity` tidak perlu di-merge; `ui-styling-polish` terintegrasi bertahap (#26, #27, #28), kecuali `card.tsx` |
| W-08 🔒 | tidak diprioritaskan | QRIS/webhook — tetap di roadmap | BE | W-02/W-03, kebijakan session; persyaratan keamanan di WORK-BREAKDOWN §7 | ditahan |
| W-09 | tidak diprioritaskan | Koordinator pasar — tetap di roadmap | BE | W-07; tes penolakan keuangan dulu | ditahan |

**Gerbang pilot pedagang nyata:** W-01 (selesai), W-02, gerbang lokal tercatat (pengganti W-16), W-03 (temuan kritis/tinggi selesai), W-05, W-17c dan persetujuan eksplisit PO. T29 baru ditandai selesai setelah W-02.

**Aturan konflik:** satu PR kontrak OpenAPI pada satu waktu; FE web berurutan W-01 → W-05 → UIR-01 → W-06; PR session/auth dan migrasi tersendiri; `plan.md`/`handoff.md` hanya ORCH. Lihat WORK-BREAKDOWN §4–§6.


**Open bill Kasir (16 Des 2026):** backend dan UI selesai, review akhir seluruh branch lulus (migrasi 0054 dijalankan di DB dev; server menyusul lewat pull setelah push). Sudah di `main`; perbaikan statistik admin lewat migrasi 0055. Rincian di `handoff.md`.

## I. Tim dan absensi (24 Des 2026, disetujui PO)

| ID | Tugas | Status |
|---|---|---|
| TIM-1 | Pekerja dan absensi (pemilik atau absen mandiri), paket Pedagang ke atas, batas 5 dan 15 pekerja | Selesai, digabung ke main (24 Des 2026) |
| TIM-1b | Tugas "kasir" mengatur izin Kasir (tinjauan keamanan) | Selesai dan sudah di `main` (24 Des 2026, tanpa migrasi, commit `d658ee7`) |
| TIM-2 | Penggajian fleksibel (harian, mingguan, bulanan, bagi hasil dari omzet kotor, potongan, kasbon) | Selesai, digabung ke main (24 Des 2026, migrasi 0063) |
| TIM-3 | Kategori pengeluaran operasional dan rekap tim | Selesai, digabung ke main (24 Des 2026, migrasi 0064) |

## J. Produk komposit dan resep untuk F&B (24 Des 2026, rancangan Antigravity, menunggu persetujuan PO)

Rancangan: `docs/superpowers/specs/2026-12-24-produk-komposit-resep-design.md` (draf; perlu review builder dan persetujuan PO sebelum migrasi).

| ID | Tugas | Status |
|---|---|---|
| RSP-1 | Bahan baku dan resep 1 tingkat; penjualan memotong stok bahan dan menghitung HPP menu dalam satu transaksi; void mengembalikan stok. Migrasi: kolom `produk.bahan_baku`, tabel `resep_item`, ubah indeks `mutasi_sekali_per_item` | Selesai dan sudah di `main` (24 Des 2026, migrasi 0065) |
| RSP-2 | Transfer dan ringkasan stok antar cabang | Selesai dan sudah di `main` (25 Des 2026, migrasi 0068, fungsi SECURITY DEFINER) |
| RSP-3A | Barang terlaris (laporan per periode, widget dashboard) | Selesai dan sudah di `main` (24 Des 2026, tanpa migrasi) |
| RSP-3B | Stok menipis: banner dashboard dan ringkasan WA harian | Selesai dan sudah di `main`: banner dashboard, ringkasan WA harian (25 Des 2026, migrasi 0066) |
| RSP-3C | Tutup shift kasir dan kanal pengeluaran | Selesai dan sudah di `main` (25 Des 2026, migrasi 0067) |

Urutan usulan: TIM-1 digabung dulu, lalu RSP-1 dan TIM-2 (keduanya sentuh pengeluaran dan HPP, jangan paralel pada berkas yang sama), kemudian TIM-3 dan RSP-2/3.

## K. UMKM laundry (25-26 Des 2026, arah Opsi A disetujui PO)

Rancangan: `docs/superpowers/specs/2026-12-25-umkm-laundry-design.md`. Rencana kerja: `docs/superpowers/plans/2026-12-25-umkm-laundry.md`.

| ID | Tugas | Status |
|---|---|---|
| LDR-1 | Jenis usaha `jasa_laundry`, durasi layanan per produk (`produk.estimasi_jam`, 1 sampai 720 jam), jumlah potong per pesanan (`pesanan.jumlah_potong`, 1 sampai 9999), estimasi selesai otomatis dari durasi terpanjang, dan cetak label keranjang. Migrasi `0071_umkm_laundry` | Selesai dan sudah di `main` (26 Des 2026, direbase dari cabang `feat/umkm-laundry`; gerbang lokal 4 dari 4 pada `a7d6429`, catatan `docs/audit/ci/local-runs/a7d642973e67.md`). Migrasi **belum dijalankan di server** |
| LDR-2 | Estimasi selesai mengikuti isi pesanan: bill Kasir dihitung ulang saat barang ditambah, dibatalkan, atau dibayar; pesanan online dihitung ulang dari jawaban pedagang. Waktu yang diminta pembeli tidak pernah ditimpa. Migrasi `0072_waktu_ambil_otomatis` (temuan DA-BE-002) | Selesai dan sudah di `main` (26 Des 2026, commit `0f5a823`; gerbang lokal 4 dari 4 pada `1688bc5`). Migrasi **belum dijalankan di server** |
| AUD-1 | Perbaikan temuan audit lanjutan DA-BE-001: error laporan barang terlaris semua lapak menjadi 5xx, bukan request menggantung. Tanpa migrasi | Selesai dan sudah di `main` (26 Des 2026, commit `369847c`; gerbang lokal 4 dari 4) |
| AUD-2 | Laporan audit lanjutan 26 Des 2026 (Antigravity dan audit bandingan) dengan catatan koreksi: `docs/audit/follow-up-2026-12-26/` dan `docs/audit/follow-up-2026-12-26-claude/` | Selesai dan sudah di `main` (commit `7fd9704`) |
| DEP-1 🔒 | Deploy migrasi 0069 (hapus koordinator), 0070 (sesi perangkat), 0071 (laundry), 0072 (waktu ambil otomatis) ke server. Langkah di `docs/deploy-migrasi-0069-0072.md` | **Menunggu persetujuan PO.** Pra-periksa 0069: `SELECT count(*) FROM pasar WHERE koordinator_user_id IS NOT NULL` harus 0 |

Terbuka untuk PO: laundry belum ada di daftar fitur yang boleh tampil pada aturan 16 `CLAUDE.md` (perubahan hanya atas arahan PO, lalu `pnpm sync:agents`); uji pemberitahuan perangkat baru dengan gateway WhatsApp sungguhan dan uji satu sesi di tablet kasir (pilot).
