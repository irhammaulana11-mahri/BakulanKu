# Previous Findings Register

Status di bawah adalah hasil rekonsiliasi terhadap `f4ced913a11db22e646de605c0aa720c7d4ad747`, bukan terhadap `origin/main`.

| ID | Ringkasan | Status | Bukti saat ini | Tindak lanjut / relasi |
|---|---|---|---|---|
| BL-01 | `pnpm check` pernah tidak deterministik karena typegen/build web | UNVERIFIABLE | `turbo.json`; run kini terhenti oleh `EPERM`, bukan race yang terisolasi | Jalankan gate pada host yang dapat membuka localhost |
| BL-02 | Timeout test CLI admin saat paralel | NOT_RECHECKED | Tidak mencapai hasil lengkap | Re-run di host normal |
| BL-03 | Fitur/placeholder belum lengkap | PARTIALLY_RESOLVED | Route operasional baru ada; `/koordinator` dan sebagian route pembeli masih perlu recheck | Relasi UX-02/UX-03 |
| BL-04 | Dokumentasi tertinggal dari Git | PARTIALLY_RESOLVED | Handoff masih snapshot historis; `origin/main` lebih maju dari local `main` | BK-ORCH sinkronkan setelah PO menentukan commit acuan |
| BL-05 | Branch/worktree menumpuk | STILL_OPEN | `git worktree list` menunjukkan worktree `BakulanKu-bayar`; branch lama masih ada | PO memutuskan pembersihan |
| BL-06 | CI/Semgrep tidak menjadi gate | SUPERSEDED | Keputusan PO memakai gate lokal | Jangan jadikan defect tanpa keputusan baru |
| BL-07 | Konflik dokumen Android/token | PARTIALLY_RESOLVED | Keputusan PWA online-first sudah ada; cek konsistensi dokumen lanjutan | BK-ORCH |
| BL-08 | Perbedaan port dev | UNVERIFIABLE | `.env` lokal tidak dikutip; instruksi menyebut fallback port berbeda | Dokumentasikan konfigurasi lokal tanpa secret |
| UX-01 | Layout desktop sempit | PARTIALLY_RESOLVED | Perubahan admin ada di histori, screenshot delta belum diambil | UIR-06 / QA visual |
| UX-02 | Placeholder di navigasi | PARTIALLY_RESOLVED | Beberapa halaman aktif baru ada; `/koordinator` masih placeholder menurut source inventory | Recheck seluruh nav |
| UX-03 | Klaim fitur belum tersedia | PARTIALLY_RESOLVED | Konten telah banyak berubah, tetapi keselarasan semua klaim vs `canUse()` belum dibuktikan | BK-FE/BK-ORCH |
| UX-04 | Landing desktop | PARTIALLY_RESOLVED | Perubahan responsive ada di histori; tidak diuji screenshot pada audit ini | QA visual |
| UX-05 | Offline/PWA | PARTIALLY_RESOLVED | Bukti HP nyata/emulator ada; HP 2–3 GB dan alur pembeli belum lengkap | PO/QA, jangan klaim transaksi offline |
| UX-06 | Noise console | NOT_RECHECKED | Tidak menjalankan browser | QA browser |
| UX-07 | Hierarki/kepadatan | NOT_RECHECKED | Tidak menjalankan screenshot delta | QA visual |
| UX-08 | Loading/error/empty | NOT_RECHECKED | Static review saja | QA e2e |
| UX-09 | Token warna | STILL_OPEN | `apps/web/src/components/cari/stores-map.tsx:30–60` masih memuat hex inline pada HEAD | FE-01 |
| SEC-01 | Staging dan pentest independen | STILL_OPEN | `docs/audit/staging/CHECKLIST.md` masih kosong pada hasil aktual; tidak ada hasil pentest | PO wajib menjalankan W-02/W-03 |
| SEC-02 | Webhook pembayaran belum tersambung | SUPERSEDED | QRIS statis pedagang di luar webhook otomatis | Tinjau lagi hanya bila scope berubah |
| SEC-03 | Koordinator belum aktif | SUPERSEDED | Fitur ditahan; tidak boleh membuka akses | Tes penolakan saat fitur dibangun |
| SEC-04 | Session idle/maks/re-auth | RESOLVED_VERIFIED (kode/tes) | `apps/api/src/session.ts`, `guard.ts`, migrasi 0010/0013; server belum diverifikasi | Sisa cabut sesi sesuai handoff |
| SEC-05 | CI/Semgrep | SUPERSEDED | Keputusan PO mengganti dengan gate lokal | Catat hasil gate lokal |
| SEC-06 | Rate limit publik | PARTIALLY_RESOLVED | Kontrak memuat limit route sensitif; tidak semua perilaku runtime diuji | BK-SEC/QA |
| SEC-07 | Privasi/UU PDP | PARTIALLY_RESOLVED | Halaman privasi diperbarui, tetapi server pihak ketiga belum diverifikasi | PO/legal review |
| SEC-08 | Hygiene repo | STILL_OPEN | `docs/audit.zip` dan prompt audit untracked; tidak ada indikasi secret dari static scan ini | Jangan commit artefak arsip tanpa keputusan |
| AND-00 | Feasibility Android | RESOLVED_VERIFIED | `docs/audit/ANDROID-FEASIBILITY.md`; PO memilih PWA online-first | Native ditunda |
| A-20 | Install/cold start/RAM | PARTIALLY_RESOLVED | HP nyata 7,5 GB, bukan sasaran 2–3 GB | PO/QA perangkat murah |
| A-21 | Offline fallback | RESOLVED_VERIFIED (yang diuji) | Bukti emulator/HP nyata; pemulihan perlu tindakan pengguna | Jangan klaim offline transaksi |
| A-22 | Paket dan fitur perangkat | PARTIALLY_RESOLVED | UI paket diuji sebagian; API/batas lain belum menyeluruh | QA/API |
| BE-04 | nginx 1 MB vs upload 5 MB | STILL_OPEN | `deploy/nginx/bakulanku.conf:7`; kontrak upload dan handler menerima 5 MB | Relasi audit internal 15 Des; jangan duplikasi |
| MAP-01 | Tile Google tidak resmi dan privacy | STILL_OPEN | `apps/web/src/components/cari/stores-map.tsx:119–123` | Relasi audit internal 15 Des; origin/main punya perubahan sesudah HEAD |
| BE-01 | Blokir nomor bukan sensitive/re-auth | STILL_OPEN | `permissions.ts:26–38`, `blocked-numbers.ts:17–47` | PR security terpisah |
| BE-02 | Penolakan bisnis tertentu tidak diaudit | STILL_OPEN | `merchant-orders.ts`, `stock.ts` sebagaimana audit internal | BK-BE |
| BE-03 | WAZAP platform tidak memakai guarded fetch | STILL_OPEN | `apps/worker/src/platform-sender.ts:95–96` | PR security; pertimbangkan allowlist endpoint |
| DB-01 | `webhook_event` tanpa RLS | STILL_OPEN / ditahan | `0000_schema.sql:310–315`, `0001_security.sql:45–49,66`; belum dipakai route | Perbaiki bersama W-08, PO approval |
| DB-02 | RLS tidak FORCE | STILL_OPEN / defense-in-depth | Migrasi memakai ENABLE; runtime role bukan owner | PO approval, bukan blocker pilot sendiri |
| DB-03 | FK tanpa indeks | NOT_RECHECKED | Audit historis; tidak dihitung ulang | Tinjau skala pasca-pilot |

