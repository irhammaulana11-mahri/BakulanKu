# Rancangan W-07d tahap 3: rekening, tagihan manual, dan WhatsApp per lapak

Status: **rancangan, menunggu persetujuan PO.** Tidak ada kode atau migrasi yang ditulis. Setiap migrasi di bawah butuh persetujuan PO tersendiri sebelum dikerjakan (CLAUDE.md).
Dasar keputusan PO 9 Des 2026 (lihat `docs/audit/W-07D-DESIGN.md`, bagian terakhir): rekening **keduanya** (lapak dan platform); WhatsApp lewat **wazap.bolinggo.org** dengan **pengaturan per lapak**.

## 1. Keadaan sekarang (diperiksa di kode)

| Hal | Sekarang |
|---|---|
| Rekening lapak | Tabel `rekening_toko` sudah ada (bank, nomor, nama pemilik, `akun_gateway_id`), RLS `app_owner_scope` untuk baca, buat, ubah, dan `akses_support` untuk baca. **Belum ada rute API atau UI.** Nomor tersimpan teks biasa. Izin `rekening.ubah` sudah ada (kategori `keuangan`, hanya pemilik). |
| Rekening platform | Tidak ada. `pengaturan_platform` hanya punya `no_wa_bantuan`. |
| Tagihan | `tagihan` hanya bisa dibaca (pemilik toko dan admin). Status `belum_dibayar`, `lunas`, `batal`. Unik per toko dan `periode_mulai`. Tidak ada INSERT/UPDATE untuk aplikasi. |
| WhatsApp | Satu pengirim global: `WA_WAZAP_URL`, `WA_WAZAP_TOKEN`, `WA_WAZAP_SESSION_ID` dari `.env` worker. Antrean `notification` membawa `{ to, text }` saja, tanpa tahu toko mana. |
| Tugas terjadwal | `scheduledTasks` hanya `bersihkan_data`. Belum ada pengingat tagihan. |
| Harga paket | Pedagang Rp29.000 dan Juragan Rp59.000 per bulan (PRD, `apps/web/src/content/plans.tsx`); belum ada daftar harga di `packages/shared`. |

## 2. Dipecah menjadi empat sub-tahap

Satu PR kontrak terbuka pada satu waktu. Urutan tiap sub-tahap: **kontrak → handler (dan migrasi) → web**, masing-masing dengan review Antigravity. Urutan antar-sub-tahap: 3a → 3b → 3c; 3d menunggu PO.

### 3a. Rekening lapak (pemilik)
- **Rute:** `GET` dan `PUT /v1/merchant/stores/:storeId/bank-account`. Tanpa migrasi: tabel, RLS, dan grant sudah ada.
- **Izin:** `rekening.ubah` (pemilik saja). `GET` membaca juga lewat izin itu.
- **Aksi sensitif (aturan 4):** `PUT` memakai autentikasi ulang W-17d (kode WhatsApp ke nomor pemilik, jendela 5 menit), `audit_log` kategori `keuangan` di transaksi yang sama, dan penolakan juga dicatat. Detail audit memuat nomor tersamar (4 digit terakhir) dan **tidak** nomor lengkap.
- **Cabut sesi lain** setelah rekening berubah (persyaratan yang sudah tercatat di handoff): fungsi baru di `session.ts` mencabut semua sesi pengguna kecuali yang sedang dipakai. Ini perubahan session, jadi **PR tersendiri** dengan review keamanan (aturan 17).
- **Tampilan:** `GET` mengembalikan nomor tersamar (`••••1234`); nomor lengkap tidak dikirim ulang ke klien. Mengubah berarti mengisi ulang seluruhnya. Admin tidak melihatnya kecuali lewat `akses_support` (RLS sudah menjaga).
- **`akun_gateway_id`** tidak disentuh (milik gateway pembayaran, belum aktif).
- **Validasi:** bank dari daftar tetap, nomor 6–20 digit, nama pemilik 2–100 karakter.

### 3b. Rekening platform dan tagihan manual (admin)
- **Migrasi A (butuh persetujuan):** `pengaturan_platform` ditambah `bank`, `nomor_rekening`, `nama_pemilik`, `nama_badan_usaha` (semua nullable sampai diisi). Hak `UPDATE` untuk kolom itu hanya lewat policy admin. Nilai diisi admin lewat UI, **tidak** di repo (aturan 8) dan tercatat di audit (`pengaturan`).
- **Migrasi B (butuh persetujuan):** `tagihan` mendapat `INSERT` dan `UPDATE (status, dibayar_pada, referensi_penyedia)` hanya untuk admin, lewat policy `app_is_admin()`; plus fungsi atau pemeriksaan transisi status: hanya `belum_dibayar → lunas` dan `belum_dibayar → batal`; `lunas` dan `batal` final. Pembalikan lewat tagihan baru, bukan mengubah yang lunas (semangat aturan 2).
- **Rute admin:** `POST /v1/admin/stores/:targetStoreId/invoices` (buat), `POST .../invoices/:invoiceId/mark-paid`, `POST .../invoices/:invoiceId/cancel`. Semuanya wajib nomor tiket dan alasan, dan diaudit (`admin.tagihan_dibuat`, `admin.tagihan_lunas`, `admin.tagihan_batal`, kategori `tagihan`) di transaksi yang sama.
- **Tandai lunas = satu transaksi:** kunci baris tagihan (`FOR UPDATE`), set `lunas` dan `dibayar_pada`, **dan** perpanjang `langganan.periode_berakhir` sesuai siklus (bulanan +1 bulan, tahunan +12 bulan dari yang lebih akhir antara sekarang dan akhir periode lama), serta set `paket`. Idempoten: memanggil dua kali tidak memperpanjang dua kali (status sudah `lunas` → 409, tanpa efek).
- **Jumlah tagihan** dari satu daftar harga di `packages/shared` (Pedagang 29.000, Juragan 59.000; tahunan = keputusan PO, lihat pertanyaan 4), bukan diketik admin. Admin hanya memilih paket dan periode.
- **Pemilik toko** sudah bisa membaca tagihannya (RLS). Halaman "Langganan" pedagang menampilkan tagihan beserta rekening platform dan teks jujur: "Transfer manual, dikonfirmasi admin" (aturan 16; tanpa QRIS, tanpa "bayar di aplikasi").
- **Pengingat WA hari ke-1 dan ke-5 sesudah jatuh tempo** (PRD): tugas terjadwal `ingatkan_tagihan` di `scheduledTasks`, harian pukul 09.00 WIB. Mencari tagihan `belum_dibayar` yang tepat 1 atau 5 hari lewat jatuh tempo, dan memasukkan pesan ke antrean `notification` dengan kunci idempoten per tagihan dan hari (`tagihan-{id}-h1`/`h5`), sehingga dijalankan dua kali tidak mengirim dobel. Kirim **memakai sesi platform**, bukan sesi lapak. Hari ke-10 tidak butuh tugas: toko turun sendiri (tahap 2). Templat Bahasa Indonesia, "Anda", menyebut rekening platform tanpa nomor lengkap bila diinginkan PO (pertanyaan 3).

### 3c. WhatsApp per lapak (pemilik)
- **Migrasi C (butuh persetujuan):** tabel `pengaturan_wa_toko` (`toko_id` PK, `session_id`, `kunci_api_tersegel bytea`, `status` enum `belum_diuji|terhubung|gagal`, `diuji_pada`, `diubah_pada`, `diubah_oleh`). RLS aktif: pemilik toko baca dan ubah, `akses_support` baca; FK gabungan; tes isolasi (aturan Akses database).
- **Alamat server WAZAP tetap milik platform** (`WA_WAZAP_URL`), **bukan** isian pemilik: alamat yang bisa diisi pengguna membuka SSRF (server memanggil alamat sembarang dengan kunci di header).
- **Kunci API tidak boleh bocor:** disimpan **tersegel dengan kunci publik** (RSA-OAEP SHA-256). API hanya memegang kunci publik, jadi pembobolan API tidak membuka kunci lama; **hanya worker** memegang kunci privat (`.env` worker, bukan repo). Alternatif lebih sederhana: AES-GCM dengan satu kunci di `.env` yang dipegang API dan worker (lebih mudah, tetapi API yang bocor ikut membuka semuanya). Rekomendasi: kunci publik.
- **Rute pemilik:** `GET` (hanya `{ configured, sessionId, status, testedAt }`, **tidak pernah** mengembalikan kunci), `PUT` (set session dan kunci), `DELETE` (lepas, kembali ke sesi platform), `POST .../test` (uji kirim). Uji kirim **hanya ke nomor pemilik sendiri** dan dibatasi laju, supaya bukan jalur spam. Izin: `toko.pengaturan`, pemilik saja.
- **Aksi sensitif:** `PUT` dan `DELETE` memakai autentikasi ulang dan audit (`pengaturan`), tanpa kunci di detail audit. Mengganti kunci WA mengarahkan pesan pelanggan, jadi diperlakukan sama berat dengan rekening.
- **Pengiriman:** payload antrean ditambah `storeId` opsional. Worker memuat pengaturan toko, membuka kunci dengan kunci privat, dan membangun `WazapSender` untuk toko itu. Bila toko belum mengatur, atau `status` bukan `terhubung`, pakai sesi platform (pertanyaan 1). Pesan sistem (OTP, pengingat langganan, notifikasi admin) **selalu** sesi platform. Worker dan `WazapError` tidak boleh mencatat nomor, teks, atau kunci (sudah begitu di `wazap.ts`); pengujian memastikan kunci toko tidak muncul di log.
- **Gagal kirim sesi lapak:** `retryable=false` (kunci salah) menandai `status = gagal` dan memberi tahu pemilik di UI; pesan itu **tidak** otomatis dialihkan ke sesi platform (itu akan membocorkan data pembeli ke jalur yang tidak dipilih pemilik).

### 3d. Rekening lapak untuk pembayaran pembeli (ditunda, butuh PO)
Menampilkan rekening lapak ke pembeli ("transfer ke ...") berarti menambah cara bayar dan cara pedagang menandai uang masuk. Aturan 16 melarang klaimnya tampil sebelum benar-benar ada, dan "bayar saat ambil atau QRIS" adalah arah produk. Tidak dirancang rinci di sini. Setelah 3a ada, 3d dibahas sebagai tugas sendiri (data rekening sudah tersimpan dan terlindungi).

## 4. Privasi dan UU PDP (aturan 10)
- Dengan 3c, pesan pembeli lewat **akun WAZAP milik tiap lapak**, bukan hanya milik platform. `apps/web/src/content/privacy.tsx` dan `facts.ts` (`wazapServerLocation` masih belum dikonfirmasi) harus diperbarui sebelum pedagang nyata memakainya: siapa pengendali, siapa pemroses, di mana server WAZAP.
- Rekening lapak dan platform adalah data keuangan: tidak ke log, tidak ke respons admin tanpa `akses_support`, tidak ke pihak ketiga.
- Tidak ada data pribadi baru yang dikirim ke pihak ketiga di luar WAZAP yang sudah tercantum di PRD.

## 5. Pengujian yang wajib ada
- **Isolasi (RLS):** pemilik toko A tidak membaca atau mengubah rekening dan pengaturan WA toko B; admin tidak membaca rekening lapak atau kunci tanpa `akses_support`; karyawan tidak mengubah apa pun.
- **Sensitif:** tanpa autentikasi ulang → `reauth_required`; penolakan tercatat di audit; sesi lain tercabut setelah rekening berubah; sesi yang dipakai tetap.
- **Rahasia:** `GET` tidak pernah memuat kunci atau nomor lengkap; audit dan log tidak memuatnya; kunci tidak terbaca dengan kunci publik; uji kirim hanya ke nomor pemilik dan dibatasi laju.
- **Tagihan:** transisi status ilegal ditolak (database dan API); tandai lunas idempoten dan atomik dengan perpanjangan periode; dua admin bersamaan tidak memperpanjang dua kali (`FOR UPDATE`); `lunas` tidak bisa diubah; jumlah selalu dari daftar harga.
- **Pengingat:** hari ke-1 dan ke-5 tepat, tidak dobel saat dijalankan ulang, tidak mengirim untuk tagihan `lunas` atau `batal`, memakai sesi platform.
- **Pengirim per lapak:** toko dengan sesi sendiri memakai sesi itu; toko tanpa pengaturan jatuh ke platform; kunci salah menandai `gagal` dan tidak mengalihkan; alamat server tidak bisa diubah pengguna.
- **UI:** 360 dan 1365 px, axe 0, target ≥ 48px, teks "Anda", tanpa klaim QRIS atau "bayar di aplikasi".
- Gerbang lokal penuh (`scripts/check-local.sh --record`) sesudah tiap sub-tahap.

## 6. Daftar PR dan migrasi (butuh persetujuan PO di tanda ⛔)

| PR | Isi | Migrasi | Catatan |
|---|---|---|---|
| 3a-1 | Cabut sesi lain (`session.ts`) | – | PR session tersendiri + review keamanan |
| 3a-2 | Kontrak rekening lapak | – | satu PR kontrak |
| 3a-3 | Handler rekening lapak | – | memakai reauth dan audit |
| 3a-4 | Web rekening lapak | – | |
| 3b-1 | Kontrak rekening platform dan tagihan | – | satu PR kontrak |
| 3b-2 | Handler + migrasi A dan B ⛔ | `0014`, `0015` | review keamanan |
| 3b-3 | Web admin (rekening platform, buat dan tandai lunas) dan web pedagang (tagihan dan rekening platform) | – | |
| 3b-4 | Pengingat WA hari ke-1 dan ke-5 | – | worker, tes waktu tetap |
| 3c-1 | Kontrak WA per lapak | – | |
| 3c-2 | Handler + migrasi C ⛔ + penyegelan kunci | `0016` | review keamanan |
| 3c-3 | Pengirim per lapak di worker | – | |
| 3c-4 | Web pengaturan WA lapak | – | |
| 3c-5 | Kebijakan privasi dan `facts.ts` | – | PR dokumen/UI tersendiri |

## 7. Pertanyaan untuk PO
1. **Cadangan ke sesi platform:** bila lapak belum mengatur WA sendiri, pesan ke pembeli boleh lewat sesi platform (rekomendasi: ya), atau pesanan online baru aktif setelah lapak mengatur sesinya?
2. **Paket:** apakah pengaturan WA per lapak tersedia di semua paket, atau mulai Pedagang? (Perlu fitur baru di `canUse()` bila dibatasi, aturan 9.)
3. **Isi tagihan dan pengingat:** apakah nomor rekening platform lengkap boleh dicantumkan di pesan WA pengingat, atau pesan hanya menyuruh membuka halaman Langganan? (Rekomendasi: hanya tautan, rekening dilihat di aplikasi.) Dan siapa nama badan usaha yang dicantumkan: diisi admin lewat UI saat tersedia.
4. **Harga tahunan:** tagihan tahunan memakai harga bulanan × 12 atau ada potongan? Selama belum diputuskan, tahap 3 hanya menerbitkan tagihan bulanan.
5. **Urutan:** setuju 3a lebih dulu (tanpa migrasi, memenuhi persyaratan cabut sesi), lalu 3b, lalu 3c?

## 8. Yang sengaja tidak dilakukan
Pembayaran otomatis, QRIS, dan "bayar di aplikasi" (aturan 16); rekening lapak tampil ke pembeli (3d); alamat server WAZAP per lapak (SSRF); kunci API tampil kembali ke klien; menjalankan sesi Baileys sendiri; penurunan paket lewat tugas terjadwal (dihitung saat dipakai, tahap 2).
