# Perbandingan dengan audit Antigravity

Pembanding: `docs/audit/follow-up-2026-12-26/` (Antigravity, commit `4894af3`). Audit ini: commit `80ff96a` (`main`).

## 1. Yang sama

- Kedua audit menemukan **dua** temuan backend yang sama (barang terlaris dan estimasi laundry), dan keduanya saya konfirmasi dari kode.
- Tidak ada temuan baru database, frontend, atau keamanan di kedua audit.
- Kedua audit sepakat tidak menyatakan sistem aman atau siap pilot, dan sepakat SEC-01 (staging dan pentest independen) masih terbuka.
- Kedua audit sepakat SEC-02, SEC-03, dan SEC-05 sudah digantikan keputusan PO.

## 2. Beda penilaian atas temuan yang sama

| Hal | Antigravity | Audit ini | Alasan |
|---|---|---|---|
| DA-BE-001, efek | "menjawab tanpa payload normal" atau "respons kosong" | Request **menggantung** | Handler mengembalikan `reply` yang belum dikirim; Fastify menunggu. Hasil baca kode, belum dibuktikan dengan tes. |
| DA-BE-001, prioritas | P1 | P2 | Laporan baca-saja, tidak ada data berubah atau bocor. Yang hilang adalah keterlihatan. |
| DA-BE-002, cakupan | `pickupAt` basi setelah bill diubah dan substitusi | Sama, ditambah dua: jangkar waktu pesanan online adalah waktu pesanan dibuat; baris "habis" tetap ikut menentukan durasi | Lihat `FINDINGS.md`. |
| DA-BE-002, prioritas | P1 | P2 | Informasi estimasi salah, tidak menyentuh uang, stok, atau isolasi. |

Perbedaan prioritas adalah penilaian, bukan fakta. PO yang memutuskan.

## 3. Hal yang hanya ada di satu laporan

**Hanya di audit ini**

- DA-DOC-001: `handoff.md:1118` masih menulis `0070_umkm_laundry.sql`, `plan.md` tidak punya entri laundry.
- Dua cakupan tambahan DA-BE-002 (jangkar waktu, baris habis).
- Pemeriksaan sisa koordinator: hanya `RESERVED_SLUGS`, satu e2e yang justru memastikan halamannya tidak ada, dan snapshot migrasi lama. Tidak ada kode yang membuka akses.

**Hanya di laporan Antigravity**

- Daftar rekonsiliasi temuan lama yang lebih panjang (BL, UX, SEC, A-xx), termasuk status `NOT_RECHECKED` yang jujur. Audit ini tidak mengulang register itu.
- Backlog perbaikan berurutan dan penjelasan batas sandbox.

## 4. Bagian laporan Antigravity yang basi terhadap `main`

Penyebab utamanya: cabang yang diaudit sudah tertinggal 37 commit.

| Pernyataan di laporan Antigravity | Keadaan di `main` (`80ff96a`) |
|---|---|
| `DOCUMENTATION-STATUS` poin 1: sesi-per-perangkat belum diubah, journal berakhir di `0070_umkm_laundry` | Tahap 1 sampai 4 sudah masuk. Journal berakhir di `0071_umkm_laundry`; `0070` adalah `0070_sesi_perangkat`. |
| Migrasi laundry bernomor 0070 | Bernomor 0071. |
| `pnpm check` gagal karena sandbox menolak listener localhost; gerbang penuh tidak dijalankan (BL-01 `UNVERIFIABLE`) | Gerbang lokal lengkap lulus 4 dari 4 pada `a7d6429` (`docs/audit/ci/local-runs/a7d642973e67.md`). |
| BL-05 `STILL_OPEN`: branch dan worktree menumpuk | Hanya `main` yang tersisa, tanpa worktree lain. |
| Berkas dan cabang `feat/umkm-laundry` sebagai objek audit | Cabang itu sudah dihapus. |

## 5. Yang terlewat oleh audit tanpa browser

Laporan Antigravity menyatakan "tidak ada temuan frontend baru" dan secara jujur menyebut tidak menjalankan browser. Di commit yang ia periksa, suite e2e 360px sebenarnya gagal di 8 spec. Penyebabnya cacat frontend nyata:

- Input "Jumlah potong" dan tombol preset durasi layanan tingginya 44px, di bawah syarat 48px dari Definition of Done.
- Tiruan respons e2e belum memuat `itemPieceCount` dan `serviceDurationHours`, sehingga halaman lacak dan form produk tidak bisa mem-parse respons.

Semuanya sudah diperbaiki di `a7d6429` dan gerbang lulus. Pelajarannya: audit statis tanpa e2e tidak bisa menyatakan frontend bersih. Pernyataan "tidak ada temuan frontend" di laporan itu seharusnya "tidak diperiksa".

## 6. Batas kedua audit

Keduanya tidak melakukan: pentest, staging, restore untuk commit ini, uji perangkat Android 2 sampai 3 GB, dan tinjauan hukum SEC-07. Audit ini juga tidak menjalankan browser visual, dan pemeriksaan database/keamanan hanya terarah pada struktur migrasi, RLS, grant, dan izin rute.

## 7. Kesimpulan

Dua temuan Antigravity valid dan masih berlaku di `main`, sehingga tetap perlu diperbaiki. Saran urutan: DA-BE-001 dulu karena kecil dan tanpa skema, lalu DA-BE-002 setelah PO memilih opsi penanda. Laporan Antigravity sebaiknya diberi catatan "diaudit pada cabang lama" sebelum di-commit, supaya bagian di tabel nomor 4 tidak dibaca sebagai keadaan sekarang.
