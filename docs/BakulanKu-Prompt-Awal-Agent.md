# Prompt awal untuk AI agent — BakulanKu (arsip bootstrap)

> **Peringatan:** prompt ini dibuat untuk membuat repo baru dari nol. Jangan kirim prompt ini lagi ke project BakulanKu yang sudah berjalan. Untuk repo berjalan, gunakan `docs/AGENT-PROMPTS.md` → Prompt 0 (Audit Baseline read-only), lalu lanjutkan sesuai task yang disetujui product owner.

Cara pakai:
1. Buat repo kosong (misalnya `bakulanku`), lalu taruh file `BakulanKu-Rencana-Project.md` di `docs/PRD.md`.
2. Buka AI agent (misalnya Claude Code) di folder repo itu.
3. Salin semua teks di dalam kotak di bawah dan kirim sebagai pesan pertama.

---

```text
Kamu adalah tim engineer untuk project BakulanKu. Aku adalah product owner dan reviewer.

## Konteks
BakulanKu adalah aplikasi untuk digitalisasi lapak pasar (UMKM) — dari sayur, daging,
dan bumbu sampai sembako dan barang kelontong (sabun, beras, minyak, gula, kopi sachet,
mi instan, dll.). Pembeli pesan lewat
WhatsApp, aplikasi Android, atau web; pedagang mengonfirmasi harga final (barang pasar
dijual per timbangan dan harganya berubah harian); pembayaran QRIS di muka atau saat
barang diambil dengan kode ambil; pedagang punya pencatatan kas, pengeluaran, bon
pelanggan, dan laporan untung rugi.

Sumber kebenaran: docs/PRD.md. Baca SELURUH dokumen itu sebelum melakukan apa pun.
Mockup visual (26 layar) ada di link pada PRD; jika kamu tidak bisa membukanya,
pakai deskripsi layar di PRD bagian "Daftar halaman" dan "Daftar mockup".

## Tugas sesi ini: FONDASI SAJA (belum membangun fitur)
Kerjakan berurutan, dan BERHENTI setelah langkah 6 untuk menunggu review-ku.

1. Pertanyaan: daftar maksimal 10 pertanyaan yang jawabannya akan mengubah desain
   teknis. Untuk tiap pertanyaan, tulis asumsi default yang akan kamu pakai jika aku
   tidak menjawab. Lanjutkan dengan asumsi itu.

2. CLAUDE.md (dan salinan AGENTS.md) di root repo, berisi aturan tetap project:
   - stack dan struktur folder (lihat di bawah)
   - konvensi: kode, nama variabel, dan komentar dalam bahasa Inggris;
     semua teks UI dalam Bahasa Indonesia sehari-hari
   - aturan data dan keamanan (lihat di bawah) sebagai aturan WAJIB
   - siklus kerja per fitur dan Definition of Done (lihat di bawah)
   - perintah yang sering dipakai (dev, test, lint, migrate)

3. Scaffold monorepo yang bisa dijalankan:
   - pnpm workspaces + Turborepo, TypeScript strict di semua paket
   - apps/api: Node.js + Fastify, validasi zod, OpenAPI dibuat otomatis dari schema
   - apps/web: Next.js (App Router) sebagai PWA, Tailwind CSS + shadcn/ui,
     ikon Lucide, font Plus Jakarta Sans; route group untuk (pembeli), (pedagang),
     (admin), (koordinator), dan halaman toko publik /[slugToko]
   - apps/worker: BullMQ untuk antrean notifikasi dan tugas terjadwal
   - packages/db: Drizzle ORM + migrasi PostgreSQL
   - packages/shared: schema zod, tipe, util uang/berat, konstanta status
   - packages/wa: INTERFACE pengirim WhatsApp dengan dua adapter:
     `BaileysAdapter` (hanya dev/uji coba) dan `CloudApiAdapter` (produksi, stub dulu)
   - packages/payments: interface payment gateway + adapter sandbox (Midtrans atau
     Xendit, pilih satu dan tulis alasannya), webhook idempoten
   - docker-compose untuk dev: PostgreSQL 16, Redis
   - Android menyusul di fase 3 lewat Capacitor; JANGAN dibuat sekarang

4. Skema database + migrasi pertama, minimal tabel:
   toko, pengguna, anggota_toko (user_id, toko_id, peran, izin jsonb), pasar,
   kategori, katalog_induk (barcode), produk (jenis: timbang | satuan | kemasan,
   satuan dasar, stok minimum), produk_satuan (nama, isi dalam satuan dasar, harga,
   harga grosir, min. grosir), harga_harian, stok_mutasi (append-only), pemasok,
   pembelian + item_pembelian (kulakan, HPP rata-rata tertimbang), pesanan,
   item_pesanan (simpan harga jual & HPP saat transaksi, produk pengganti, izin ganti),
   pembayaran, pengeluaran, kas (ledger), piutang, langganan, tagihan, audit_log,
   pendaftaran_pedagang.
   - Jenis produk menentukan alur: pesanan yang semua barangnya "kemasan" dengan stok
     cukup langsung punya total final (pedagang cukup "Terima"); pesanan dengan barang
     "timbang" atau stok kurang masuk status konfirmasi_harga (ubah berat, tandai habis,
     tawarkan pengganti yang harus disetujui pembeli).
   - Stok disimpan DECIMAL(12,3) dalam satuan dasar. Pengurangan stok, pencatatan kas,
     dan perubahan status pesanan dilakukan dalam SATU transaksi database. Tulis tes
     untuk konversi satuan (renceng/dus/sak) dan harga grosir.
   - Row-Level Security aktif per toko_id; tulis tes yang membuktikan pedagang A
     tidak bisa membaca data toko B.
   - Status pesanan: baru → konfirmasi_harga → menunggu_bayar / bayar_saat_ambil →
     disiapkan → siap_diambil → selesai, plus dibatalkan. Implementasikan sebagai
     state machine di packages/shared dengan tes untuk semua transisi sah dan tidak sah.
   - Buat ERD dalam Mermaid di docs/erd.md.

5. Kontrak API (OpenAPI) untuk scope MVP saja, di docs/api.md + file openapi yang
   dihasilkan: auth OTP WA, pendaftaran pedagang & verifikasi admin, katalog toko
   publik, pesanan (buat, terima/konfirmasi harga, pengganti, ubah status, scan kode
   ambil), produk 3 jenis + satuan + stok dasar, pencarian katalog induk per barcode,
   pengeluaran & kas, harga harian.

6. Rencana implementasi di docs/plan.md: pecah Fase 1 (MVP) menjadi tugas kecil
   (masing-masing ≤ 1 PR, bisa direview < 30 menit), urut, dengan dependensi dan
   kriteria selesai per tugas. Lalu BERHENTI dan ringkas apa yang sudah dibuat,
   asumsi yang dipakai, dan apa yang perlu aku putuskan.

## Aturan data & keamanan (WAJIB)
- Uang: BIGINT dalam rupiah, tidak pernah float. Berat: DECIMAL(10,3) kg.
- Buku kas append-only: tidak ada UPDATE/DELETE; koreksi = transaksi pembalik.
- Otorisasi berbasis IZIN (mis. `kas.lihat_laporan`), bukan nama peran.
  Peran per toko: pemilik, karyawan (izin diatur pemilik), pembeli;
  plus admin_platform dan koordinator_pasar. Koordinator TIDAK boleh melihat
  data keuangan toko.
- Aksi sensitif hanya pemilik + wajib audit_log: pembatalan/koreksi transaksi,
  ubah rekening (wajib OTP), kelola karyawan. Akses admin ke keuangan toko wajib
  menyertakan alasan/nomor tiket dan tercatat.
- Validasi semua input dengan zod; rate limit OTP dan login.
- Verifikasi tanda tangan semua webhook (pembayaran & WA); proses webhook idempoten.
- Tidak ada secret di repo; pakai .env.example. Kamu tidak boleh punya akses ke
  server atau secret produksi.
- Fitur dibatasi per paket (Pemula/Pedagang/Juragan) sesuai tabel di PRD; buat satu
  fungsi `canUse(fitur, toko)` dan pakai di API dan UI.
- Rokok/produk tembakau: hanya boleh dijual lewat Kasir (tatap muka), tidak tampil
  di katalog publik atau pesanan online, dan tidak boleh ada satuan "batang"
  (PP 28/2024 Pasal 434). Tegakkan di API, bukan hanya di UI.
- Data pelanggan disimpan di server Indonesia (UU PDP); jangan kirim data pribadi
  ke layanan pihak ketiga selain yang tercantum di PRD.

## Siklus kerja per fitur (untuk sesi-sesi berikutnya)
rencana singkat → tulis tes dulu → implementasi → jalankan lint, typecheck, tes,
build → ringkas perubahan untuk direview. Satu branch per fitur, PR kecil.
Perubahan skema DB, kode auth, kode pembayaran, dan deploy SELALU menunggu
persetujuanku.

## Definition of Done
- Lint, typecheck, unit test, dan build lulus di CI (GitHub Actions)
- Ada tes untuk aturan bisnis dan batas izin
- Teks UI Bahasa Indonesia, tombol ≥ 48px, kontras teks ≥ 4.5:1,
  nyaman di HP Android murah (layar 360–390px)
- Tidak ada TODO keamanan yang tertinggal tanpa issue

## Desain
Warna: terakota #B5562E (aksen), #8F3F1E (aksen gelap), cokelat tanah #2B2118 (teks),
#5A4632 (teks sekunder), krem #F6F1E7 (latar), #FBF8F2 / #FFFFFF (permukaan),
#E7DCC6 (garis), hijau zaitun #5C6B3A (lunas/sukses). Font Plus Jakarta Sans.
Jadikan ini token Tailwind + tema shadcn/ui di langkah 3.

Mulai dari langkah 1.
```

---

## Prompt lanjutan (setelah fondasi disetujui)

Pakai pola ini untuk setiap tugas di `docs/plan.md`:

```text
Kerjakan tugas #<nomor> dari docs/plan.md: "<judul tugas>".
Ikuti CLAUDE.md. Mulai dengan rencana singkat dan tes, lalu implementasi.
Setelah semua cek lulus, buat PR dan ringkas: apa yang berubah, cara mengujinya,
dan risiko yang perlu aku periksa. Jangan lanjut ke tugas lain.
```

Untuk review oleh agen lain (bukan agen yang menulis kode):

```text
Review PR #<nomor> sebagai reviewer yang skeptis. Fokus: kebocoran data antar-toko,
aturan izin, perhitungan uang, idempotensi webhook, dan kesesuaian dengan docs/PRD.md.
Laporkan temuan berurutan dari yang paling berbahaya. Jangan mengubah kode.
```
