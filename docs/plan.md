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
