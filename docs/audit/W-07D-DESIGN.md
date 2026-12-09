# W-07d: rancangan pengaturan paket dan tagihan (admin)

Status: **disetujui PO pada 9 Des 2026** ("setuju semua usulan"): tahap 1 dan 2 (jawaban nomor 1, 2, 5, 6 sesuai usulan; migrasi tahap 1 disetujui). Tahap 3 tetap menunggu keputusan nomor 3 dan 4. Kemajuan: kontrak tahap 1 di PR kontrak W-07d; handler, migrasi, UI, dan tahap 2 menyusul sebagai PR tersendiri.
Terkait: `docs/audit/WORK-BREAKDOWN.md` (W-07d), PRD "Paket & tagihan langganan", `docs/erd.md`, aturan 4, 5, 9, 14, 16 di `AGENTS.md`.

## 1. Keadaan sekarang (diperiksa di kode)

- `langganan` (satu baris per toko): `paket`, `siklus`, `uji_coba_sampai`, `periode_berakhir`. `tagihan`: jumlah BIGINT, status `belum_dibayar | lunas | batal`, unik per `(toko_id, periode_mulai)`.
- RLS: admin boleh **membaca** `langganan` dan `tagihan` tanpa `akses_support` (urusan toko dan platform). **Tidak ada policy atau grant tulis** untuk `bakulanku_app` pada kedua tabel, dan tidak ada kode yang menulis `tagihan`. Toko baru mendapat `langganan` dengan uji coba 30 hari lewat fungsi pendaftaran.
- `canUse()` / `effectivePlan()` (shared) hanya mengenal `paket` dan `uji_coba_sampai`. **`periode_berakhir` tidak dipakai di mana pun.** Artinya paket berbayar tidak pernah kedaluwarsa, dan aturan PRD "hari ke-10 turun ke Pemula" belum berjalan.
- Salinan aturan di SQL: `toko_bisa_terima_pesanan` meniru `effectivePlan()` (uji coba mengangkat Pemula ke Pedagang). Setiap perubahan aturan paket harus mengubah **dua tempat**.
- Pembayaran langganan belum ada jalurnya: QRIS/gateway belum aktif (aturan 16) dan badan usaha serta rekening penampung masih terbuka di PRD ("hal yang perlu dipersiapkan"). Tidak ada pengingat WA tagihan.
- Admin summary (W-07c) sudah membaca jumlah toko per paket.

## 2. Batasan yang harus dijaga

1. `canUse()` tetap satu-satunya penentu fitur (aturan 9); API menegakkan, UI hanya menyembunyikan.
2. Admin mengubah data toko lewat API yang diaudit; alasan wajib. Tidak ada klaim fitur pembayaran yang belum ada (aturan 16).
3. Penurunan paket tidak menghapus data (PRD): produk berlebih tetap ada tetapi tidak bisa menambah; fitur di luar paket menjawab `fitur_paket`.
4. Uang BIGINT rupiah lewat `money` di shared. Waktu `timestamptz`.
5. Perubahan skema dan RLS **hanya setelah PO menyetujui** (CLAUDE.md).

## 3. Usulan bertahap

### Tahap 1 (W-07d-1): admin melihat dan mengubah paket toko secara manual
Cukup untuk operasional pilot (pemberian paket, perpanjangan uji coba, koreksi) tanpa menyentuh uang.

- **Baca:** `GET /v1/admin/stores/:storeId/subscription` → paket, siklus, `trialEndsAt`, `periodEndsAt`, `effectivePlan` (hasil `canUse()`/`effectivePlan`), dan daftar tagihan toko (read only, uang rupiah utuh). Detail toko di web ikut menampilkannya.
- **Ubah:** `POST /v1/admin/stores/:storeId/subscription/change` body `{ plan, cycle?, trialEndsAt?, periodEndsAt?, reason, ticketNumber }`. Alasan dan nomor tiket wajib (pola sama dengan `akses_support`). Satu transaksi: ubah `langganan` + tulis `audit_log` (`admin.paket_diubah`, sebelum dan sesudah tanpa data pribadi). Penolakan juga dicatat. Admin perlu TOTP seperti rute admin lain.
- **Skema (butuh persetujuan):** migrasi berisi `GRANT UPDATE (paket, siklus, uji_coba_sampai, periode_berakhir) ON langganan TO bakulanku_app` dan policy `UPDATE` hanya untuk `app_is_admin()` dengan `WITH CHECK` yang sama. Tidak ada tabel atau kolom baru. Tes isolasi: pemilik, karyawan, dan koordinator tidak bisa menulis.
- **Tes:** kontrak dan guard (admin saja, TOTP), RLS (non-admin ditolak), audit atomik (tanpa baris audit tidak ada perubahan), validasi (alasan, tiket, tanggal masuk akal), dan **tes penurunan paket**: toko Pedagang dengan 150 produk turun ke Pemula (produk tetap, tambah produk ditolak, `multi_unit`/`stock_opname` menjawab `fitur_paket`), kuota pesanan 100/bulan berlaku, pesanan yang sedang berjalan tetap bisa diselesaikan.
- **Web:** panel "Paket dan tagihan" di detail toko (`directory.tsx`), dialog ubah paket dengan alasan dan tiket, ringkasan sebelum/sesudah, teks Anda.

### Tahap 2 (W-07d-2): masa berlaku ditegakkan di satu tempat
Tanpa ini paket berbayar tidak pernah turun.

- `effectivePlan()` menghormati `periode_berakhir` + masa tenggang 10 hari (keputusan PRD): bila paket bukan Pemula dan `periode_berakhir` + 10 hari sudah lewat, hasilnya Pemula. `periode_berakhir` kosong berarti tanpa batas (pemberian manual oleh admin).
- Salinan di `toko_bisa_terima_pesanan` diubah serentak, dan satu **tes silang** memastikan TypeScript dan SQL memberi jawaban sama pada tabel kasus (pola yang sama dengan tes batas pesanan yang sudah ada).
- Guard dan `/me` perlu menyertakan `periodEndsAt` ke `StorePlan`. Perubahan kecil pada `guard.ts` (PR tersendiri, bukan campur dengan tahap 1).
- Tidak butuh cron: turun otomatis karena dihitung saat dipakai. Pengingat WA hari 1 dan 5 butuh worker terjadwal dan masuk tahap 3.

### Tahap 3 (W-07d-3): tagihan manual, dibahas setelah keputusan PO
Admin membuat tagihan dan menandai lunas (transfer manual), pengingat WA hari 1 dan 5. Butuh: policy `INSERT`/`UPDATE` pada `tagihan`, aturan transisi status, tugas terjadwal di worker, templat pesan, dan **rekening penampung yang sah** untuk ditulis di tagihan. Tidak dimulai sebelum PO memutuskan nomor 3 dan 4 di bawah. Gateway (Xendit) tetap di luar W-07d.

## 4. Yang sengaja tidak dilakukan
- Tidak ada pembayaran langganan otomatis, QRIS, atau klaim "bayar di aplikasi" di UI, bantuan, atau WA.
- Tidak mengubah `canUse()` sebagai penentu; tidak ada cabang paket di luarnya.
- Tidak menggabungkan tagihan multi-lapak (fase 4, `pertanyaan.md` no. 8).

## 5. Risiko
| Risiko | Penanganan |
|---|---|
| Aturan paket menyimpang antara TypeScript dan SQL | tes silang pada tahap 2; komentar "mirrors" di kedua sisi |
| Admin memberi paket gratis tanpa jejak | alasan + tiket wajib, audit, dan jumlah per paket sudah di ringkasan admin |
| Penurunan paket mengejutkan pedagang | tes penurunan; teks di UI jujur tentang apa yang tetap ada |
| Karyawan yang melebihi batas paket setelah turun | lihat pertanyaan 2 |

## 6. Pertanyaan untuk PO (dengan usulan jawaban)
1. **Mulai dari tahap 1 saja** (tanpa uang), lalu tahap 2? Usulan: ya.
2. Toko turun ke Pemula (batas karyawan 0) tetapi punya karyawan: karyawan **tidak dihapus**, akses mereka ke fitur karyawan mati (`fitur_paket`) dan mereka tetap bisa masuk untuk fitur yang dibolehkan paket Pemula? Atau tidak bisa masuk sama sekali? Usulan: data tetap, izin efektif mengikuti paket.
3. Tagihan tahap 3: ada rekening penampung dan badan usaha yang sah untuk ditulis di tagihan? Tanpa itu tahap 3 ditunda.
4. Pengingat WA hari 1 dan 5: boleh berjalan otomatis lewat WhatsApp resmi, atau menunggu Cloud API (adapter produksi masih stub)?
5. Admin yang mengubah paket: cukup TOTP 8 jam yang sudah ada, atau perlu konfirmasi ulang per perubahan (seperti aksi sensitif pemilik)? Usulan: cukup TOTP, karena setiap perubahan sudah berwajib alasan, tiket, dan audit.
6. Menyetujui migrasi tahap 1 (hanya grant dan policy UPDATE pada `langganan`, tanpa tabel atau kolom baru).

## 7. Urutan PR setelah disetujui
kontrak tahap 1 → handler + migrasi (review keamanan) → UI → tahap 2 (shared + SQL + tes silang, PR tersendiri) → tahap 3 sesudah keputusan 3 dan 4.

## Keputusan PO 9 Des 2026 untuk tahap 3 (belum dikerjakan)
- **Rekening per lapak** untuk pembayaran pembeli, **dan** rekening platform untuk tagihan langganan (dikonfirmasi 9 Des 2026: keduanya). Tiap toko menyimpan rekeningnya sendiri.
- **WhatsApp lewat wazap.bolinggo.org, dengan pengaturan per lapak.** Adapter WAZAP sudah ada (`packages/wa/src/wazap.ts`), tetapi sekarang satu sesi global dari `.env` (`WA_WAZAP_URL`, `WA_WAZAP_TOKEN`, `WA_WAZAP_SESSION_ID`). Per lapak berarti tiap toko punya sesi dan kunci sendiri.

Yang harus dirancang sebelum dibangun (PR rancangan dulu, lalu persetujuan migrasi):
1. **Dua jenis rekening (keputusan PO 9 Des 2026: keduanya).** (a) Rekening **lapak** untuk pembayaran pembeli ke pedagang (transfer/QRIS ke pedagang), dikelola pemilik toko. (b) Rekening **platform** untuk tagihan langganan dari pedagang ke platform, dikelola admin platform. Keduanya tabel dan izin terpisah: rekening lapak ber-`toko_id` (RLS, pemilik); rekening platform tabel pengaturan platform (hanya admin, diaudit). Tagihan langganan menulis rekening platform; pesanan menampilkan rekening lapak. Aturan 16 tetap: QRIS dan pembayaran daring tidak tampil sebagai fitur aktif sampai benar-benar ada.
2. **Rekening per lapak = aksi sensitif** (aturan 4): hanya pemilik, wajib OTP dan audit, dan ubah rekening wajib mencabut sesi lain (persyaratan yang sudah tercatat di handoff). Tabel baru ber-`toko_id` wajib RLS, FK gabungan, dan tes isolasi (aturan Akses database).
3. **Kunci WAZAP per lapak = rahasia di database.** Aturan 8 melarang secret di repo, bukan di database, tetapi perlu enkripsi (kunci enkripsi di `.env`, bukan di DB), tidak pernah dikirim balik ke klien (hanya "sudah terpasang"), tidak masuk log, dan tidak terlihat admin tanpa akses support. Pengiriman worker memilih pengirim menurut toko, dengan cadangan ke sesi platform untuk pesan sistem (OTP, pengingat langganan).
4. **UU PDP (aturan 10):** data pembeli melewati WAZAP milik tiap lapak, bukan hanya milik platform. Kebijakan privasi (`privacy.tsx`) dan `facts.ts` (`wazapServerLocation` masih belum dikonfirmasi) harus menjelaskan ini sebelum dipakai pedagang nyata.
5. **Pengingat WA hari 1 dan 5 untuk tagihan langganan** tetap memakai sesi platform, bukan sesi lapak.

