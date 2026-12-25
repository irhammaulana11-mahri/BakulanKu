# Desain Tahap 3 (RSP-3) — Menu Terlaris, Notifikasi Stok Menipis, & Tutup Shift Kasir

Tanggal: 24 Desember 2026  
Status: **Disetujui PO (24 Des 2026)** — direvisi mengikuti audit kode (`produk_stok.stok_minimum` sudah ada, izin `kasir.transaksi`, kolom `kanal` pada `pengeluaran`).  
Urutan eksekusi: **RSP-3A → RSP-3B → RSP-3C** (berurutan 1 PR kontrak pada satu waktu, sebelum **RSP-2**).

---

## 1. Latar Belakang & Tujuan

Begitu operasional warung makan/F&B dan lapak harian berjalan rutin (termasuk dengan bantuan karyawan/kasir), pemilik membutuhkan tiga alat kontrol harian yang cepat dibaca dari HP:
1. **RSP-3A — Menu / Produk Terlaris** (tanpa migrasi DB): melihat barang paling laku, kontribusi omzet, dan estimasi laba kotor.
2. **RSP-3B — Banner & Ringkasan WA Stok Menipis** (tanpa migrasi DB): memanfaatkan `produk_stok.stok_minimum` yang sudah ada untuk peringatan proaktif di dashboard dan WhatsApp.
3. **RSP-3C — Tutup Shift / Rekonsiliasi Laci Kasir** (dengan migrasi DB): mencocokkan uang tunai fisik di laci saat serah terima kasir atau tutup lapak, lengkap dengan kanal pengeluaran (`tunai` vs `non_tunai`).

---

## 2. Rincian 3 PR Berurutan

### 2.1 RSP-3A — Laporan Menu / Produk Terlaris *(Tanpa Migrasi DB)*
- **Sumber data:** Agregasi dari `item_pesanan`, `pesanan`, dan `item_pesanan_modal` pada rentang tanggal di zona waktu toko.
- **Aturan perhitungan (hasil audit kode):**
  - Hanya menghitung pesanan berstatus `selesai` dan **mengecualikan seluruh item/pesanan yang dibatalkan** (`dibatalkan` / *void*).
  - Metrik per produk: nama produk, total kuantitas terjual (satuan dasar), total omzet (`BIGINT`), estimasi laba kotor, dan persentase kontribusi omzet.
  - **HPP kosong (termasuk menu ber-resep dengan bahan yang belum pernah dikulak):** jika dalam periode tersebut ada item dengan `item_pesanan_modal.hpp IS NULL`, kolom laba kotor **wajib menampilkan `"Belum lengkap"`** (bukan angka laba semu).
- **Filter & Cakupan:**
  - Filter periode (`Hari ini`, `7 hari`, `Bulan ini`, rentang tanggal) dan sumber (`Semua`, `Kasir`, `Pesanan Online`).
  - Urutkan berdasarkan `Terlaris (jumlah)` atau `Omzet tertinggi`.
  - Pemilik paket **Juragan** dapat melihat ringkasan gabungan semua cabang (memakai query per lapak seperti laporan kas gabungan) + sheet tambahan pada ekspor Excel.
- **UI:**
  - Widget ringkas **5 Produk Terlaris** di `/pedagang/dashboard`.
  - Daftar lengkap di tab/bagian pada `/pedagang/kas/untung-rugi` (atau `/pedagang/kas/laporan`).
- **Paket:** Tersedia untuk semua paket (per lapak); gabungan semua cabang & ekspor Excel mengikuti paket **Juragan**.

---

### 2.2 RSP-3B — Banner Dashboard & Ringkasan WA Stok Menipis *(Tanpa Migrasi DB)*
- **Kondisi kode saat ini (hasil audit):** Kolom `stok_minimum` **sudah ada di tabel `produk_stok`**, dan label + filter `"Stok menipis"` sudah tampil di daftar produk (`/pedagang/produk`). Karena itu **tidak diperlukan migrasi DB baru**.
- **Yang ditambahkan di RSP-3B:**
  1. **Banner / Kartu Peringatan di Dashboard (`/pedagang/dashboard`):**
     - Menampilkan ringkasan *"N barang/bahan baku stoknya menipis atau habis"* (berdasarkan `produk_stok.stok <= produk_stok.stok_minimum` atau `stok <= 0` pada produk `lacak_stok = true` yang aktif), dengan tautan langsung ke daftar produk berfilter stok menipis.
  2. **Ringkasan WhatsApp Harian (Opt-in via `apps/worker` BullMQ):**
     - Tambah opsi pengaturan toko (di `/pedagang/lainnya` tab **WhatsApp**, memakai konfigurasi pengaturan toko yang sudah ada atau flag opt-in): **"Kirim ringkasan stok menipis lewat WhatsApp"** (bawaan mati).
     - Worker mengirim **maksimal 1 pesan ringkasan per hari** di zona waktu toko berisi maksimal 10 barang/bahan baku yang stoknya menipis/habis (tidak dikirim jika tidak ada barang menipis).
     - Mematuhi aturan 10 `AGENTS.md`: jangan menulis nomor HP atau isi pesan ke log.

---

### 2.3 RSP-3C — Tutup Shift / Rekonsiliasi Laci Kasir *(Migrasi DB)*
- **Keputusan Desain (Disetujui PO 24 Des 2026):**
  1. **Kanal pengeluaran (`tunai` vs `non_tunai`):**
     - Tambah kolom `kanal` pada tabel `pengeluaran` (`'tunai' | 'non_tunai'`, `NOT NULL DEFAULT 'tunai'`).
     - Alasan: agar pengeluaran yang dibayar via transfer/QRIS (mis. listrik, sewa, kulakan transfer) tidak mengurangi hitungan *"Tunai seharusnya di laci"*, sementara input pengeluaran harian tetap cepat karena bawaannya `tunai`.
     - Pengeluaran historis otomatis bernilai `tunai`.
  2. **Serah terima 2 kasir di 1 lapak (berurutan, 1 shift aktif per lapak):**
     - Maksimal 1 shift berstatus `buka` per lapak pada satu waktu (`UNIQUE INDEX (toko_id) WHERE status = 'buka'`).
     - **Kasir A** buka shift (isi modal awal laci) → jaga → tutup shift (hitung uang fisik laci; selisih dicatat atas nama **Kasir A**).
     - **Kasir B** mulai jaga → buka shift baru. Sistem memberi **saran modal awal** dari `tunai_fisik` shift terakhir yang baru ditutup, tetapi **Kasir B wajib memverifikasi/mengonfirmasi** angkanya sendiri saat membuka shift. Dengan begitu, selisih tidak pernah tercampur antar kasir.
- **Perubahan Skema DB:**
  - Tabel `pengeluaran`: tambah kolom `kanal text NOT NULL DEFAULT 'tunai'` dengan `CHECK (kanal IN ('tunai', 'non_tunai'))`.
  - Tabel baru `shift_kasir` (`cashier_shifts`):
    - `id uuid PRIMARY KEY`, `toko_id uuid NOT NULL REFERENCES toko(id)`, `kasir_id uuid NOT NULL REFERENCES pengguna(id)`,
    - `dibuka_pada timestamptz NOT NULL DEFAULT now()`, `ditutup_pada timestamptz`,
    - `modal_awal bigint NOT NULL DEFAULT 0`, `tunai_sistem bigint`, `tunai_fisik bigint`, `selisih bigint`,
    - `ringkasan_nontunai jsonb`, `catatan text`, `status text NOT NULL DEFAULT 'buka'` (`buka` | `tutup`), `idempotency_key text`.
    - Constraint: `UNIQUE INDEX shift_kasir_satu_buka ON shift_kasir (toko_id) WHERE status = 'buka'`, `UNIQUE (toko_id, idempotency_key)`, RLS aktif + policy `toko_id`, FK gabungan.
- **Perhitungan saat Tutup Shift:**
  - `tunai_sistem = modal_awal + total kas masuk kanal tunai (selama rentang shift) - total kas keluar / pengeluaran kanal tunai (selama rentang shift)`.
  - `selisih = tunai_fisik - tunai_sistem`.
  - `ringkasan_nontunai` merangkum total transaksi QRIS milik pedagang, Transfer, dan Bon selama shift (hanya informasi, tidak memengaruhi laci tunai).
  - Bila `selisih <> 0`, catatan/keterangan wajib diisi.
  - Penutupan shift tercatat di `audit_log` dan **tidak mengubah buku kas secara otomatis** (koreksi kas tetap dilakukan eksplisit lewat menu Kas agar *append-only* terjaga).
- **Hak Akses & Paket:**
  - Membuka & menutup shift sendiri: izin **`kasir.transaksi`** (bukan `kasir.jual`).
  - Melihat riwayat semua shift & selisih kasir lain: izin **`kas.lihat_laporan`** atau pemilik.
  - Paket: aktif di semua paket (agar lapak tunggal maupun bercabang bisa memantau laci harian).

---

## 3. Diserahkan kepada Builder / Implementer

- Kontrak OpenAPI berurutan (1 PR kontrak per sub-tahap: 3A, 3B, 3C).
- Penamaan migrasi SQL Drizzle untuk RSP-3C (`pengeluaran.kanal` + `shift_kasir` + RLS).
- Tes otomatis:
  - 3A: agregasi menu terlaris mengecualikan item/pesanan `dibatalkan`, dan menampilkan status laba `"Belum lengkap"` saat ada HPP `null`.
  - 3B: filter banner stok menipis & job WA harian opt-in yang menghormati zona waktu toko.
  - 3C: perhitungan `tunai_sistem` memisahkan pengeluaran `tunai` vs `non_tunai`, constraint 1 shift buka per lapak, serah terima 2 kasir, izin `kasir.transaksi`, dan tes isolasi RLS `shift_kasir`.
