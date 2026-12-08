# BakulanKu — Model Operasi Tim AI Agent

Versi 1.1 · 8 Desember 2026 (ditambah keputusan PO pasca-audit, bagian 9)

## 1. Rekomendasi pembagian peran

Gunakan **Claude Code sebagai orchestrator utama dan pemilik integrasi**, sedangkan **Google Antigravity sebagai spesialis frontend, visual QA, dan reviewer independen untuk backend**. Pembagian ini sesuai dengan kondisi repo: aturan utama sudah berada di `CLAUDE.md`, backend membutuhkan disiplin kontrak/test/migrasi, dan Antigravity memiliki alur browser serta bukti visual yang berguna untuk memperbaiki UI.

| Peran | Agent/platform | Tanggung jawab | Batas kewenangan |
|---|---|---|---|
| Product Owner | **Manusia** | Menetapkan prioritas, menyetujui perubahan produk/arsitektur, menerima UI, menyetujui perubahan sensitif dan rilis | Keputusan akhir selalu pada product owner |
| Orchestrator / Tech Lead | **Claude Code — BK-ORCH** | Membaca seluruh dokumen, memeriksa status Git, membagi task, menetapkan acceptance criteria, memonitor dependensi, menyelesaikan konflik, menjaga handoff | Tidak boleh memberi dua agent tugas yang menyentuh file sama; tidak meng-merge/deploy tanpa persetujuan |
| Backend Engineer | **Claude Code — BK-BE** (sesi/subagent terpisah) | Fastify API, PostgreSQL/Drizzle, migrasi, RLS, worker, domain rules, payment/WA adapters, OpenAPI, backend tests | Tidak mengerjakan UI; perubahan schema/auth/payment/kas tetap memerlukan persetujuan |
| Frontend Engineer | **Antigravity — BK-FE** | Web UI/UX, responsive layouts, design system implementation, buyer/merchant/admin screens, Android client setelah strategi disetujui | Tidak mengubah schema/API contract; gunakan OpenAPI dan fixture yang disetujui |
| Integrator | **Claude Code — BK-INT** (peran pada sesi orchestrator) | Menjaga kecocokan OpenAPI–typed client–UI, integrasi branch, konflik, release candidate, regression check | Integrasi dilakukan setelah implementer selesai dan reviewer memberi keputusan |
| QA & Visual Verifier | **Antigravity — BK-QA** + Playwright/CI | Menjalankan browser flow, mengambil screenshot, memeriksa viewport, console/network, accessibility, dan regresi UI | Read-only pada fase verifikasi; tidak mengubah source ketika sedang memberi verdict |
| Code Auditor | **Cross-review**: Antigravity audit backend; Claude Code audit frontend | Review diff dengan daftar temuan wajib/saran/kecil, cek business rules, permission, data isolation, readability, maintainability | Reviewer tidak memperbaiki kodenya sendiri; hasil review ditulis di `docs/review/<ID>.md` |
| Security Auditor | **Antigravity — BK-SEC** untuk backend/auth/RLS; **Claude Code — BK-SEC-FE** untuk web/mobile client | Threat review, abuse cases, tenant isolation, auth/session, webhook, secrets, CSP/XSS, token handling, OWASP/ASVS checklist | Read-only dan tidak menggantikan pentest manusia independen |

**Catatan:** nama BK-ORCH, BK-BE, dan seterusnya adalah label kerja dalam prompt/dokumen, bukan nama produk agent yang harus dibuat di aplikasi.

## 2. Mengapa pembagian ini

- Claude Code dapat membaca dan mengubah codebase, menjalankan terminal/test, bekerja dengan Git/worktree, dan mendelegasikan subagent. Karena itu cocok menjadi lead yang menjaga konsistensi kontrak dan integrasi.
- Antigravity menyediakan subagent paralel dengan worktree terisolasi dan browser agent untuk memeriksa halaman, menjalankan interaksi, melihat console/network, dan mengambil screenshot; ini cocok untuk pekerjaan visual dan QA frontend.
- Cross-review mengurangi risiko agent menyetujui hasil pekerjaannya sendiri. Untuk perubahan backend yang dibuat Claude, Antigravity menjadi reviewer pertama. Untuk UI yang dibuat Antigravity, Claude Code menjadi reviewer pertama.

Tetap gunakan satu orchestrator. Jangan menjalankan dua lead yang sama-sama mengubah rencana, status task, dan file integrasi tanpa koordinasi.

## 3. Pembagian area kode

| Area | Pemilik implementasi utama | Reviewer utama |
|---|---|---|
| `apps/api/**` | BK-BE / Claude Code | BK-SEC Antigravity, lalu review teknis Antigravity |
| `packages/db/**` dan migrasi | BK-BE / Claude Code | BK-SEC Antigravity + persetujuan product owner |
| `apps/worker/**`, `packages/wa/**`, `packages/payments/**` | BK-BE / Claude Code | Antigravity read-only; manusia untuk konfigurasi provider produksi |
| `apps/web/**` | BK-FE / Antigravity | Claude Code read-only |
| `apps/mobile/**` (jika dibuat setelah keputusan Android) | BK-FE / Antigravity | Claude Code read-only + pengujian perangkat |
| `packages/shared/**` | BK-BE sebagai pemilik domain; perubahan berdampak UI harus dikoordinasikan dengan BK-FE | Orchestrator + lintas review |
| `docs/openapi.json` | Backend sebagai sumber schema; dibuat ulang lewat `pnpm openapi` | Orchestrator memastikan generated diff benar |
| `docs/plan.md`, `docs/handoff.md` | BK-ORCH | Product owner |
| `apps/web/src/app/globals.css` / design tokens | BK-FE | Claude Code visual/code review |

Jangan biarkan dua agent mengedit file yang sama dalam worktree/branch berbeda lalu berharap konflik selesai otomatis. Untuk file bersama, tetapkan satu pemilik dan lakukan perubahan melalui task tersendiri.

## 4. Pola kerja paralel yang aman

### Tahap A — Audit bersama (belum ada coding)

- BK-ORCH membaca seluruh dokumen dan memeriksa repo/Git yang sebenarnya.
- BK-BE menjalankan audit read-only backend, migrasi, OpenAPI, dan isolasi tenant.
- BK-FE + BK-QA memeriksa seluruh layar di browser dan membandingkannya dengan mockup.
- BK-SEC memeriksa kontrol keamanan serta pekerjaan T30 yang masih terbuka.
- Setiap agen menyimpan laporan; BK-ORCH menggabungkan temuan menjadi backlog berprioritas.

### Tahap B — Kunci spesifikasi

- Product owner menyetujui temuan, prioritas, dan keputusan arsitektur Android.
- Backend menetapkan atau memperbarui kontrak OpenAPI lebih dahulu untuk fitur yang memerlukan endpoint baru.
- Orchestrator membekukan kontrak untuk satu task dan memberi salinannya kepada frontend.
- Frontend boleh membangun memakai mock API/fixture yang bentuknya persis dengan kontrak tersebut.

### Tahap C — Implementasi paralel

- BK-BE bekerja di branch/worktree backend.
- BK-FE bekerja di branch/worktree frontend.
- Keduanya tidak boleh mengubah kontrak beku secara sepihak.
- Bila kontrak perlu berubah, BK-BE membuat perubahan kontrak sebagai task terpisah, menjelaskan breaking/non-breaking impact, lalu BK-ORCH menyetujui dan memberi tahu BK-FE.

### Tahap D — Review lintas agen

- Backend selesai → Antigravity melakukan code/security review read-only.
- Frontend selesai → Claude Code melakukan code review read-only.
- Antigravity menjalankan visual verification di browser; Claude/CI menjalankan unit, integration, typecheck, lint, build, dan Playwright.
- Temuan `wajib` harus ditutup sebelum merge. Temuan `saran`/`kecil` harus diberi keputusan eksplisit.

### Tahap E — Integrasi dan persetujuan

- BK-INT menggabungkan hasil melalui PR kecil atau merge queue yang disetujui.
- Jalankan kembali tes gabungan di atas `main` terbaru.
- Product owner memeriksa ringkasan, screenshot before/after, risiko terbuka, dan memberi persetujuan merge.
- Hanya product owner/operator manusia yang menjalankan deploy produksi.

## 5. Ketentuan Git dan folder kerja

1. Satu task = satu branch = satu worktree = satu agen implementer.
2. Branch selalu dibuat dari `main` terbaru setelah memeriksa working tree bersih.
3. Jangan mengerjakan task paralel di folder utama yang sama.
4. Claude Code menggunakan worktree Claude; Antigravity menggunakan worktree terpisah seperti pola lama di `docs/handoff.md`.
5. Jangan rebase/force-push/menghapus branch milik agen lain tanpa instruksi product owner.
6. Sebelum review, implementer mengisi `docs/review/<ID>.md` dengan scope, file berubah, command test, output aktual, screenshot bila UI, dan known limitations.
7. Reviewer menyimpan temuan berlokasi file:baris. Reviewer tidak mengedit source saat verdict read-only.
8. Setiap task yang di-merge memperbarui `docs/plan.md` dan `docs/handoff.md`.

## 6. Gerbang persetujuan manusia

Wajib berhenti dan meminta persetujuan product owner sebelum:

- migrasi atau perubahan schema/data produksi;
- login, session, OTP, TOTP, token, permission/RLS;
- pembayaran, rekening, buku kas, piutang, stok dan HPP;
- perubahan kontrak API yang memengaruhi banyak klien;
- penyimpanan/pengiriman PII ke vendor eksternal;
- penggunaan WhatsApp/payment provider produksi;
- deploy, restore database, backup policy, DNS, Cloudflare, atau server produksi;
- perubahan keputusan legal terkait rokok/tembakau, UU PDP, atau kebijakan layanan.

Agent tidak boleh menerima atau meminta secret produksi. Gunakan fixture dan sandbox.

## 7. Kapan dua agen boleh jalan bersamaan?

Pekerjaan paralel yang disarankan:

| Workstream A | Workstream B | Syarat |
|---|---|---|
| Backend endpoint + tests | UI halaman yang memakai endpoint tersebut | OpenAPI/payload dan error states telah dibekukan |
| Audit security backend | Audit visual frontend | Keduanya read-only |
| Implementasi halaman buyer | Implementasi dashboard merchant | File dan komponen yang disentuh berbeda, design token sudah disepakati |
| Playwright flow API | Screenshot visual browser | Environment test bersama tidak boleh saling mengubah data; gunakan akun/fixture terpisah |

Jangan paralelkan dua perubahan schema yang saling bergantung, perubahan auth dengan pembayaran, atau refactor global UI dengan task yang juga mengubah komponen dasar.

## 8. Format laporan selesai

Setiap implementer wajib memberi format:

```text
TASK: <ID>
AGENT: <BK-BE/BK-FE>
BRANCH: <nama branch>
SCOPE: <apa yang dikerjakan>
FILES: <daftar file utama>
API/DB IMPACT: <tidak ada / rinci>
TESTS: <command dan hasil aktual>
VISUAL EVIDENCE: <path screenshot/rekaman atau N/A>
SECURITY NOTES: <temuan dan mitigasi>
OPEN ITEMS: <yang belum selesai>
READY FOR REVIEW: YES/NO
```

Dilarang menulis “semua lulus” tanpa mencantumkan perintah dan hasil yang benar-benar dijalankan.

## 9. Aturan tambahan dari keputusan Product Owner (8 Desember 2026)

### Peran
- **Claude Code:** orchestrator, backend engineer, integrator, reviewer frontend.
- **Antigravity:** frontend engineer, browser QA, visual auditor, reviewer backend.
- **Security auditor:** read-only pada audit awal; menyusun temuan dan rekomendasi; tidak mengubah auth, database, atau konfigurasi keamanan tanpa persetujuan PO.
- Semua pekerjaan paralel memakai branch/worktree berbeda. OpenAPI adalah kontrak integrasi.

### Pencegahan konflik antar-task
1. Setiap task di `docs/audit/WORK-BREAKDOWN.md` mencantumkan **berkas yang boleh disentuh**; keluar dari daftar = berhenti dan minta ORCH.
2. Berkas bersama punya pemilik tunggal (matriks di WORK-BREAKDOWN §4). Hanya **satu PR kontrak** (`api.ts`, `contract.ts`, `openapi.json`) terbuka pada satu waktu.
3. Satu agent frontend mengerjakan berkas `apps/web` secara **berurutan** di area yang beririsan (urutan: W-01 → W-05 → UIR-01 → W-06 → bagian FE W-07). Paralel hanya bila berkas benar-benar terpisah (mis. FE admin ∥ BE API admin ∥ migrasi session).
4. Perubahan `session.ts`, `guard.ts`, rute auth, dan migrasi session: PR tersendiri, tidak paralel dengan task lain yang menyentuh `guard.ts`, dengan review keamanan Antigravity.
5. `docs/plan.md` dan `docs/handoff.md` hanya diubah ORCH; agent lain menulis di `docs/review/<ID>.md`.
6. Cabang `feature/ui-styling-polish` (menyentuh `page.tsx`, `bottom-nav*.tsx`, `ui/card.tsx`) tidak boleh dijadikan dasar task baru; W-01 dan W-05 mulai dari `main`.

### Larangan
- Tidak ada penghapusan branch/worktree otomatis (W-15 hanya atas persetujuan PO).
- Tidak ada commit `.env`, ZIP, atau artefak besar tak perlu; screenshot audit (±21 MB) tidak masuk Git tanpa keputusan PO.
- Status task lama tidak diubah tanpa bukti (perintah, keluaran, tautan).
- Tidak ada yang menyatakan T29 selesai atau aplikasi siap pilot sebelum gerbang di WORK-BREAKDOWN §8 terpenuhi.

### Format PR
Judul `<ID>: <ringkas>`; isi: scope, berkas, dampak API/DB, hasil `pnpm check` (perintah + keluaran), screenshot sebelum/sesudah untuk UI (5 viewport), catatan keamanan, item terbuka. Tanpa atribusi AI. Menunggu persetujuan PO sebelum merge.

