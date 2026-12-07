# Rencana implementasi Fase 1 (MVP)

Tujuan fase: uji coba di **1 pasar**. Isinya: landing + daftar pedagang, verifikasi admin, halaman toko publik, pesanan lewat link WA, status & notifikasi, bayar saat ambil dengan kode ambil, harga harian, pengeluaran & buku kas.

Di luar fase ini: QRIS, bon pelanggan (fase 2); kasir, laporan laba rugi, karyawan & izin, Android (fase 3).

**Cara kerja:** satu tugas = satu branch = satu PR, bisa direview < 30 menit. Tes ditulis dulu. Selesai berarti memenuhi kriteria di bawah **dan** Definition of Done di `CLAUDE.md`.

🔒 = menyentuh skema DB, auth, pembayaran/kas, atau deploy → **butuh persetujuanmu sebelum dikerjakan**.

## A. Dasar

| ID | Tugas | Butuh | Kriteria selesai |
|---|---|---|---|
| T01 | Commit fondasi, push ke GitHub, aktifkan CI dan proteksi `main` | - | CI hijau di GitHub; `docker compose up` + `pnpm db:migrate` + `pnpm dev` jalan di mesin bersih |
| T02 🔒 | Layanan OTP: simpan hash di Redis, kedaluwarsa 5 menit, maksimal 5 percobaan, jeda kirim ulang 45 detik, 5 per jam per nomor; rate limit API pindah ke Redis | T01 | Tes: kode salah, kedaluwarsa, terlalu sering; respons sama untuk nomor terdaftar dan tidak; OTP tidak muncul di log |
| T03 🔒 | Sesi: `otp/request`, `otp/verify`, `logout`, `me`; cookie httpOnly; cek `Origin` untuk request yang mengubah data | T02 | Tes login-logout, sesi dicabut/kedaluwarsa ditolak, request lintas origin ditolak |
| T04 🔒 | Penjaga akses dari kontrak (`auth`, `permission`, `feature`) + helper audit, termasuk percobaan ditolak | T03 | Tes menelusuri **semua** route: tanpa sesi 401, toko orang lain 404, tanpa izin 403; penjaga aktif sebelum handler mana pun ditulis |
| T05 | Antrean notifikasi + sesi Baileys (pairing, simpan kredensial di luar repo, sambung ulang), template pesan Bahasa Indonesia | T01 | OTP sampai ke nomor uji; job gagal diulang; log tanpa nomor/isi pesan; job selesai dihapus dari Redis. Dev tanpa WA: pesan ditulis ke outbox lokal yang di-gitignore |
| T06 | Komponen dasar UI (input, kartu, sheet, tombol +/−, angka rupiah besar), klien API bertipe, penanganan galat dan sinyal putus | T01 | Dicek di layar 360px; tombol ≥ 48px; cek aksesibilitas otomatis lulus |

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
