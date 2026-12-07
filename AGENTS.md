# BakulanKu — aturan tetap project

Digitalisasi lapak pasar (UMKM): pembeli pesan lewat link toko/WhatsApp, pedagang mengonfirmasi harga final, bayar saat ambil atau QRIS, pembukuan otomatis.

- Sumber kebenaran produk: `docs/BakulanKu-Rencana-Project.md` (PRD)
- Asumsi yang berlaku: `docs/pertanyaan.md` · Rencana tugas: `docs/plan.md` · Status & kerja bersama agen: `docs/handoff.md`
- CR-01 (barang kelontong): `docs/cr-01-dampak.md`
- Skema: `docs/erd.md` · API: `docs/api.md`, `docs/openapi.json`

> `AGENTS.md` adalah salinan file ini. Ubah `CLAUDE.md`, lalu `pnpm sync:agents`. CI menolak bila keduanya berbeda.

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

Route web: `(pembeli)`, `(pedagang)/pedagang`, `(admin)/admin`, `(koordinator)/koordinator`, toko publik `/[slugToko]`. Setiap path tingkat atas yang baru **wajib** ditambahkan ke `RESERVED_SLUGS` di `packages/shared`.

Android (Capacitor) baru di fase 3. Jangan dibuat sebelum diminta.

## Konvensi

- Nama variabel, fungsi, tipe, file kode, dan komentar: **bahasa Inggris**.
- Semua teks yang dilihat pengguna (UI, pesan WA, pesan error API): **Bahasa Indonesia sehari-hari** ("Uang masuk", bukan "Pemasukan kas").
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
3. Otorisasi berbasis **izin** (`hasPermission(membership, 'kas.lihat_laporan')`), bukan nama peran. Peran per toko: pemilik, karyawan (izin diatur pemilik), pembeli; plus admin_platform dan koordinator_pasar. **Koordinator tidak boleh melihat data keuangan toko.**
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
14. Batas paket lewat `canUse()`: multi-satuan, harga grosir, kulakan/HPP, dan stok opname mulai paket Pedagang; Pemula maksimal 100 produk.
15. Rokok/produk tembakau hanya dijual lewat Kasir (tatap muka): tidak tampil di katalog publik atau pesanan online, dan tidak ada satuan "batang". Ditegakkan di API (dan database), bukan hanya UI.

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

- [ ] Lint, typecheck, unit test, dan build lulus di CI (GitHub Actions)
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
pnpm --filter @bakulanku/web test:e2e        # browser, API tiruan (butuh build)
pnpm --filter @bakulanku/web test:e2e:full   # alur penuh: API, database, worker asli (butuh build, port 4000 kosong)
pnpm db:generate                # buat migrasi dari perubahan skema Drizzle
pnpm openapi                    # tulis ulang docs/openapi.json
pnpm --filter @bakulanku/api admin:create -- --phone 08xx --name "Nama"   # jadikan nomor itu admin platform (memakai DATABASE_MIGRATION_URL); mencetak kunci authenticator sekali
pnpm --filter @bakulanku/api admin:reset-totp -- --phone 08xx            # HP admin hilang/ganti: kunci baru, kunci lama mati
```

Tanpa Docker: `scripts/dev-postgres.sh start` menjalankan PostgreSQL 16 lokal di port 5433 (ganti port `5432` → `5433` di `.env`), dan jalankan Redis lokal dengan `redis-server`.
