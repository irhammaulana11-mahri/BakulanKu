# BakulanKu — aturan tetap project

Digitalisasi lapak pasar (UMKM): pembeli pesan lewat link toko/WhatsApp, pedagang mengonfirmasi harga final, bayar saat ambil atau QRIS, pembukuan otomatis.

- Sumber kebenaran produk: `docs/BakulanKu-Rencana-Project.md` (PRD)
- Asumsi yang berlaku: `docs/pertanyaan.md` · Rencana tugas: `docs/plan.md` · Status & kerja bersama agen: `docs/handoff.md`
- CR-01 (barang kelontong): `docs/cr-01-dampak.md`
- Peta agent dan aturan kerja paralel: `docs/README-AGENT.md`, `docs/AI-TEAM-OPERATING-MODEL.md`, `docs/AGENT-PROMPTS.md`
- Perbaikan UI/UX: `docs/UI-UX-REMEDIATION-PLAN.md`
- Delivery Android: `docs/ANDROID-DELIVERY-STRATEGY.md` (keputusan PO 8 Des 2026: pilot = PWA online-first)
- Keputusan PO pasca-audit dan rencana kerja: `docs/PRODUCT OWNER DECISION — BAKULANKU.md`, `docs/audit/WORK-BREAKDOWN.md`, laporan di `docs/audit/`
- Skema: `docs/erd.md` · API: `docs/api.md`, `docs/openapi.json`

> `AGENTS.md` adalah salinan file ini. Ubah `CLAUDE.md`, lalu `pnpm sync:agents`. `pnpm check` menolak bila keduanya berbeda.

## Stack dan struktur

pnpm workspaces + Turborepo, TypeScript strict di semua paket, Node 22.

```
apps/api        Fastify 5 + zod; OpenAPI dibuat dari schema
apps/web        Next.js App Router (PWA), Tailwind 4 + shadcn/ui, Lucide, Plus Jakarta Sans
apps/worker     BullMQ: notifikasi WA dan tugas terjadwal
packages/db     Drizzle ORM, migrasi SQL PostgreSQL 16, konteks RLS
packages/shared schema zod, tipe, util uang/berat, status, izin, paket
packages/wa     WhatsAppSender: BaileysAdapter (dev/uji coba), CloudApiAdapter (produksi, stub)
packages/payments  PaymentGateway: adapter Xendit sandbox, webhook idempoten
```

Route web: `(pembeli)`, `(pedagang)/pedagang`, `(admin)/admin`, toko publik `/[slugToko]`. Setiap path tingkat atas yang baru **wajib** ditambahkan ke `RESERVED_SLUGS` di `packages/shared`. Halaman koordinator dihapus (keputusan PO 25 Des 2026); `koordinator` tetap dicadangkan di `RESERVED_SLUGS`.

Target produk mencakup Web dan Android. **Keputusan PO (8 Des 2026): pilot Android = PWA online-first (opsi C).** Pertahankan Next.js 16 App Router, backend Fastify + PostgreSQL, dan autentikasi cookie yang sekarang. Jangan memaksakan Next.js static export, jangan membangun `apps/mobile` (React/Vite/Capacitor) sekarang, dan jangan membuat Android native. **Keputusan PO (11 Des 2026): TWA/Bubblewrap dikerjakan sebagai APK yang diunduh dari tautan di web, tidak diunggah ke Play Store** (paket Android yang membuka PWA yang sama, ID `dev.zuhd.bakulanku`, di `tools/twa/`, bukan `apps/mobile`), setelah uji PWA di perangkat nyata lulus; rencana di `docs/ANDROID-APK-PLAN.md`. Keystore tanda tangan tidak pernah masuk repo. React Native atau Capacitor native dipertimbangkan di fase berikutnya dengan persetujuan PO. **Jangan mengklaim transaksi offline tersedia.** Pengurangan stok, pencatatan kas, dan perubahan status pesanan tidak boleh lewat antrean offline sebelum ada sinkronisasi dan idempotensi yang teruji.

## Konvensi

- Nama variabel, fungsi, tipe, file kode, dan komentar: **bahasa Inggris**.
- Semua teks yang dilihat pengguna (UI, pesan WA, pesan error API): **Bahasa Indonesia sehari-hari** ("Uang masuk", bukan "Pemasukan kas"). Sapaan di **semua kanal** (web, landing, pembeli, pedagang, admin, pesan WhatsApp, notifikasi sistem) adalah **"Anda"**, bukan "kamu" (keputusan PO 8 Des 2026). WhatsApp boleh lebih santai dan natural, tetap dengan "Anda".
- Kosakata domain tetap Indonesia karena itu kontraknya: nama tabel dan kolom DB (`toko`, `toko_id`), nilai status (`siap_diambil`), kunci izin (`kas.lihat_laporan`). Properti Drizzle/TypeScript memakai bahasa Inggris (`orders.storeId` → `pesanan.toko_id`).
- Path dan field JSON API: bahasa Inggris.
- Waktu disimpan `timestamptz` (UTC); "hari ini" dan "bulan ini" dihitung di zona waktu toko.

| Domain | Kode |
|---|---|
| toko / pengguna / anggota_toko | store / user / membership |
| pesanan / item_pesanan | order / orderItem |
| harga_harian / produk | dailyPrice / product |
| kas / pengeluaran / piutang | cashEntry / expense / receivable |
| langganan / tagihan | subscription / invoice |

## Aturan data dan keamanan (WAJIB)

1. Uang: `BIGINT` rupiah, tidak pernah float. Berat: `DECIMAL(10,3)` kg (stok: lihat aturan 11). Hitung lewat `packages/shared` (`money`, `quantity`), jangan `price * weight` langsung.
2. Buku kas (`kas`) dan `audit_log` **append-only**: tidak ada UPDATE/DELETE (dijaga trigger). Koreksi kas = transaksi pembalik.
3. Otorisasi berbasis **izin** (`hasPermission(membership, 'kas.lihat_laporan')`), bukan nama peran. Peran per toko: pemilik, karyawan (izin diatur pemilik), pembeli; plus admin_platform. Peran koordinator pasar dihapus (keputusan PO 25 Des 2026); bila kelak ada peran baru di luar toko, ia tidak boleh melihat data keuangan toko.
4. Aksi sensitif hanya pemilik **dan wajib `audit_log`**: pembatalan/koreksi transaksi, ubah rekening (wajib OTP), kelola karyawan. Percobaan yang ditolak juga dicatat.
5. Admin membuka keuangan toko hanya lewat `akses_support` (alasan + nomor tiket, berbatas waktu, otomatis tercatat).
6. Semua input divalidasi zod. OTP dan login di-rate-limit.
7. Semua webhook (pembayaran, WA) diverifikasi tanda tangan/token-nya dan diproses idempoten.
8. Tidak ada secret di repo; hanya `.env.example`. Agen tidak punya akses ke server atau secret produksi.
9. Fitur per paket hanya diputuskan oleh `canUse(feature, store)` dari `packages/shared`, dipakai di API **dan** UI. UI hanya menyembunyikan; API yang menegakkan.
10. Data pelanggan disimpan di server Indonesia (UU PDP). Jangan kirim data pribadi ke pihak ketiga di luar yang tercantum di PRD. Jangan menulis nomor HP, OTP, atau token ke log.
11. Stok: `DECIMAL(12,3)` dalam **satuan dasar**. `stok_mutasi` append-only; koreksi lewat stok opname.
12. Pengurangan stok, pencatatan kas, dan perubahan status pesanan dilakukan dalam **satu** transaksi database.
13. HPP = rata-rata tertimbang dari kulakan. Harga jual dan HPP disimpan di item transaksi saat transaksi terjadi.
14. Batas paket lewat `canUse()` (keputusan PO 12 dan 13 Des 2026): Pemula memiliki semua fitur Pedagang kecuali laporan stok masuk-keluar (`stock_report`, mulai Pedagang). Yang membedakan Pemula: 100 transaksi per bulan (pesanan online dan Kasir dihitung bersama) dan 100 produk aktif. Juragan menambah ekspor Excel, 3 lapak, 5 karyawan, dan dukungan prioritas.
15. Rokok/produk tembakau hanya dijual lewat Kasir (tatap muka): tidak tampil di katalog publik atau pesanan online, dan tidak ada satuan "batang". Ditegakkan di API (dan database), bukan hanya UI.
16. Klaim produk jujur: fitur yang belum tersedia (per 12 Des 2026: QRIS di muka lewat BakulanKu dengan konfirmasi otomatis atau lewat penyedia pembayaran (tidak ada; yang ada hanya bayar di muka ke QRIS/rekening pedagang dengan bukti bayar), transaksi offline; bon dari pesanan (bon dari Kasir sudah ada; PO 19 Des 2026: tidak dikerjakan). Yang sudah jadi dan boleh tampil: laporan kas, kulakan/HPP, stok opname, laporan untung rugi, ekspor Excel, bon pelanggan dengan pengingat WA, penjualan Kasir (tunai, QRIS milik pedagang, bon), sampai 3 lapak per langganan Juragan, laporan kas semua lapak digabung (Juragan, hanya pemilik), absensi dan penggajian pekerja (Pedagang ke atas: aturan gaji harian/mingguan/bulanan/bagi hasil dari omzet kotor, slip, kasbon), resep dan bahan baku (menu memotong stok bahan dan menghitung HPP), laporan barang terlaris (Juragan: juga gabungan semua lapak), transfer stok antar lapak dan ringkasan stok semua lapak (Juragan, hanya pemilik; tidak menulis buku kas), tutup shift kasir (modal awal laci, hitungan uang tunai, selisih atas nama kasir; tidak menulis buku kas), QRIS milik pedagang yang ditampilkan ke pembeli dan dikonfirmasi pedagang, bayar di muka lewat QRIS atau transfer ke pedagang dengan bukti bayar yang dicek pedagang, tanpa biaya admin, toko jasa laundry: layanan dengan durasi, jumlah potong, dan estimasi selesai, keputusan PO 26 Des 2026) tidak boleh tampil sebagai fitur aktif di UI, landing, bantuan, syarat, atau pesan WA. Taruh di bagian "Dalam Pengembangan", tanpa tanggal rilis tanpa persetujuan PO.
17. Kebijakan session (keputusan PO): admin idle 15 menit/maks 8 jam; pemilik idle 30 menit/maks 7 hari; karyawan/kasir idle 15 menit/maks 12 jam; pembeli maks 30 hari pada perangkat tepercaya. Aksi sensitif (aturan 4) butuh autentikasi ulang. Rotasi dan pencabutan refresh token hanya saat token native dibangun. Perubahan session/auth **wajib PR tersendiri**, tidak dicampur UI atau skema lain, dan wajib review keamanan.

### Akses database

- API dan worker memakai role `bakulanku_app` (bukan pemilik tabel), sehingga Row-Level Security berlaku. Role migrasi tidak boleh dipakai aplikasi.
- Semua query berjalan di dalam `withContext(db, context, fn)` dari `packages/db`. Query di luar itu tidak melihat apa pun.
- Tabel baru yang punya `toko_id` wajib: RLS aktif, policy, dan tes isolasi. Referensi antar tabel toko memakai FK gabungan `(id, toko_id)`.

## Siklus kerja per fitur

1. Rencana singkat → 2. tulis tes dulu → 3. implementasi → 4. `pnpm check` (lint, typecheck, tes, build) → 5. ringkas perubahan untuk direview.

Satu branch per fitur, PR kecil (bisa direview < 30 menit).

Pesan commit dan deskripsi PR **tanpa** atribusi AI (tidak ada `Co-Authored-By` untuk agen, tidak ada "Generated with ...").

**Selalu tunggu persetujuan product owner** sebelum: perubahan skema DB, kode auth, kode pembayaran, deploy.

## Definition of Done

- [ ] Gerbang lokal lulus untuk commit yang diajukan: `scripts/check-local.sh` (lint, typecheck, unit test, build, audit dependensi, e2e). Keputusan PO 8 Des 2026: tidak memakai CI GitHub.
- [ ] Ada tes untuk aturan bisnis dan batas izin
- [ ] Teks UI Bahasa Indonesia, tombol ≥ 48px, kontras teks ≥ 4.5:1, nyaman di layar 360–390px dan HP Android murah
- [ ] Tidak ada TODO keamanan tanpa issue

## Desain

Token ada di `apps/web/src/app/globals.css`; jangan menulis hex di komponen.
Terakota `#B5562E` (aksen), `#8F3F1E` (aksen gelap), teks `#2B2118`, teks sekunder `#5A4632`, latar `#F6F1E7`, permukaan `#FBF8F2`/`#FFFFFF`, garis `#E7DCC6`, hijau zaitun `#5C6B3A` (lunas/sukses). Font Plus Jakarta Sans.

Terakota di atas latar krem hanya 4,29:1. Untuk **teks** di atas krem pakai aksen gelap; terakota dipakai sebagai latar tombol dengan teks putih.

## Perintah

```bash
corepack enable                 # sekali saja, mengaktifkan pnpm
pnpm install
cp .env.example .env
docker compose up -d            # PostgreSQL 16 + Redis
pnpm db:migrate                 # jalankan migrasi
pnpm db:seed                    # data contoh untuk dev
pnpm dev                        # api :4000, web :3000, worker

pnpm test                       # semua tes (butuh PostgreSQL dan Redis, lihat TEST_DATABASE_URL, TEST_REDIS_URL)
pnpm lint
pnpm typecheck
pnpm build
pnpm check                      # lint + typecheck + test + build
scripts/check-local.sh            # gerbang lokal (tanpa CI GitHub): pnpm check, audit, e2e (--quick tanpa e2e, --record menulis laporan)
pnpm --filter @bakulanku/web test:e2e        # browser, API tiruan (butuh build)
pnpm --filter @bakulanku/web test:e2e:full   # alur penuh: API, database, worker asli (butuh build, port 4000 kosong)
pnpm db:generate                # buat migrasi dari perubahan skema Drizzle
pnpm openapi                    # tulis ulang docs/openapi.json
pnpm --filter @bakulanku/api admin:create -- --phone 08xx --name "Nama" --email nama@contoh.id   # jadikan nomor itu admin platform; kata sandi ditanya di terminal; mencetak kunci authenticator sekali (memakai DATABASE_MIGRATION_URL)
pnpm --filter @bakulanku/api admin:set-password -- --email nama@contoh.id   # ganti kata sandi admin (semua sesinya berakhir)
pnpm --filter @bakulanku/api admin:reset-totp -- --phone 08xx            # HP admin hilang/ganti: kunci baru, kunci lama mati
```

Tanpa Docker: `scripts/dev-postgres.sh start` menjalankan PostgreSQL 16 lokal di port yang tertulis di `.env` (`DATABASE_MIGRATION_URL`; bila tidak ada, 5433; `PGPORT_DEV` menimpa), dan jalankan Redis lokal dengan `redis-server`.


## Aturan kerja lintas AI agent

- Claude Code adalah orchestrator/integrator utama (`BK-ORCH`/`BK-INT`) dan pemilik backend (`BK-BE`) melalui sesi/subagent yang terpisah.
- Antigravity adalah spesialis frontend (`BK-FE`), visual QA (`BK-QA`), dan reviewer independen untuk backend/security.
- Claude Code mereview frontend; Antigravity mereview backend. Auditor wajib read-only dan bukan implementer task yang direview.
- Satu task = satu branch = satu worktree = satu implementer. Jangan dua agent mengedit file yang sama.
- Sebelum coding UI, jalankan audit baseline dan ikuti `docs/UI-UX-REMEDIATION-PLAN.md`.
- Task paralel frontend/backend baru dimulai setelah kontrak OpenAPI untuk task tersebut dibekukan.
- Semua status task, file bersama, dan hasil review wajib diperbarui di `docs/plan.md` serta `docs/handoff.md`.
- Gunakan prompt tahap demi tahap di `docs/AGENT-PROMPTS.md`. Prompt bootstrap `docs/BakulanKu-Prompt-Awal-Agent.md` hanya untuk repo kosong, bukan repo yang sudah berjalan.
- Security auditor bersifat read-only pada audit awal: menyusun temuan dan rekomendasi, tidak mengubah auth, database, atau konfigurasi keamanan tanpa persetujuan PO.
- OpenAPI adalah kontrak integrasi. Hanya **satu PR kontrak** (`packages/shared/src/api.ts`, `routes/contract.ts`, `docs/openapi.json`) terbuka pada satu waktu; frontend menunggu kontrak beku.
- Tidak boleh menghapus branch atau worktree secara otomatis; pembersihan hanya atas persetujuan PO. Jangan commit `.env`, ZIP, atau artefak yang tidak diperlukan. Dokumentasi baru masuk lewat PR kecil dan terpisah.
- Kerja sesudah audit baseline mengikuti `docs/audit/WORK-BREAKDOWN.md` (prioritas, dependensi, matriks konflik berkas, daftar PR). Jangan mengubah status task lama tanpa bukti.
- Pilot pedagang nyata hanya setelah: staging terpasang dan `deploy/check.sh` lulus, `restore-test.sh` berhasil dan terdokumentasi, gerbang lokal (`scripts/check-local.sh --record`) lulus dan tercatat, pentest independen (T30) dengan temuan kritis/tinggi selesai, dan persetujuan PO. T29 tidak dinyatakan selesai hanya karena berkas deploy ada.
