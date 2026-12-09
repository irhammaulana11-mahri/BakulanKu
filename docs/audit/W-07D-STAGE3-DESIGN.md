# Rancangan W-07d tahap 3: rekening, tagihan manual, dan WhatsApp per lapak

Status: **rancangan; keputusan PO 9 Des 2026 sudah masuk (bagian 7).** Role login worker (3x-0) disetujui. **Migrasi A, B, dan C masih butuh persetujuan PO masing-masing** sebelum dikerjakan (CLAUDE.md); sub-tahap 3a (tanpa migrasi) dan 3x-0 boleh dimulai.
Dasar keputusan PO 9 Des 2026 (lihat `docs/audit/W-07D-DESIGN.md`, bagian terakhir): rekening **keduanya** (lapak dan platform); WhatsApp lewat **wazap.bolinggo.org** dengan **pengaturan per lapak**.

## 1. Keadaan sekarang (diperiksa di kode)

| Hal | Sekarang |
|---|---|
| Rekening lapak | Tabel `rekening_toko` sudah ada (bank, nomor, nama pemilik, `akun_gateway_id`), RLS `app_owner_scope` untuk baca, buat, ubah, dan `akses_support` untuk baca. **Belum ada rute API atau UI.** Nomor tersimpan teks biasa. Izin `rekening.ubah` sudah ada (kategori `keuangan`, hanya pemilik). |
| Rekening platform | Tidak ada. `pengaturan_platform` hanya punya `no_wa_bantuan` dan **terbaca siapa saja** (`policy baca USING (true)`, migrasi 0007); trigger auditnya hanya aktif saat `no_wa_bantuan` berubah. Rekening **tidak boleh** ditaruh di tabel itu. |
| Tagihan | `tagihan` hanya bisa dibaca (pemilik toko dan admin). Status `belum_dibayar`, `lunas`, `batal`. `UNIQUE (toko_id, periode_mulai)` untuk **semua** status (menghalangi tagihan pengganti sesudah `batal`). **Tidak punya kolom siklus.** Tidak ada INSERT/UPDATE untuk aplikasi. |
| WhatsApp | Satu pengirim global: `WA_WAZAP_URL`, `WA_WAZAP_TOKEN`, `WA_WAZAP_SESSION_ID` dari `.env` worker. Antrean `notifications` (`NOTIFICATION_QUEUE`) membawa `{ to, text }` saja, tanpa tahu toko mana; opsi job `removeOnComplete: true`, jadi `jobId` **tidak** menjaga idempotensi sesudah job selesai. |
| Akses database worker | Worker memakai role terbatas `bakulanku_app` tanpa konteks pengguna, sehingga RLS biasa memberinya **nol baris** (`tagihan`, `pengguna`, tabel toko). Pola yang dipakai sekarang: fungsi `SECURITY DEFINER` bercakupan sempit (`bersihkan_data_kedaluwarsa()`). **API dan worker masuk dengan role login yang sama (`bakulanku_api`, anggota `bakulanku_app`; `deploy/roles.sql`)**, jadi fungsi yang di-grant ke `bakulanku_app` juga bisa dipanggil API. Lihat bagian 2a. |
| Tugas terjadwal | `scheduledTasks` hanya `bersihkan_data`. Belum ada pengingat tagihan. |
| Harga paket | Pedagang Rp29.000 dan Juragan Rp59.000 per bulan (PRD, `apps/web/src/content/plans.tsx`); belum ada daftar harga di `packages/shared`. |

## 2. Dipecah menjadi empat sub-tahap

Satu PR kontrak terbuka pada satu waktu. Urutan tiap sub-tahap: **kontrak → handler (dan migrasi) → web**, masing-masing dengan review Antigravity. Urutan antar-sub-tahap: 3a → 3b → 3c; 3d menunggu PO.

### Prasyarat 3x-0: role login terpisah untuk worker (**disetujui PO 9 Des 2026**; menyentuh deploy)
Fungsi `SECURITY DEFINER` untuk worker (`tagihan_perlu_diingatkan`, `tandai_pengingat`, `wa_toko_untuk_kirim`, `wa_toko_tandai`) mengembalikan data lintas toko (nomor pemilik, kunci tersegel). Bila di-grant ke `bakulanku_app`, API yang bobol bisa menariknya. Karena itu:
- Role baru `bakulanku_worker` (LOGIN, anggota `bakulanku_app` supaya tugas worker yang ada tetap jalan) dan role tanpa login `bakulanku_worker_fn` yang hanya dimiliki `bakulanku_worker`. Setiap fungsi khusus worker: `REVOKE ALL ... FROM PUBLIC` lalu `GRANT EXECUTE ... TO bakulanku_worker_fn` **saja**, tidak ke `bakulanku_app`. API (`bakulanku_api`) tidak bisa menjalankannya; ada tes yang membuktikannya.
- Perubahan di `deploy/roles.sql`, `deploy/setup.sh`, `docker/postgres-init/01-app-role.sh`, `scripts/dev-postgres.sh`, `.env.example` (kata sandi dan `DATABASE_URL` terpisah untuk worker), dan dokumen deploy. Ini menyentuh deploy; disetujui PO 9 Des 2026. Tidak ada skema berubah.
- Pengerjaan: satu PR kecil **3x-0** sebelum PR 3b-4 dan 3c-3. Bila PO memilih tetap satu role untuk pilot, klaim "API tidak membaca kunci tersegel" harus dihapus dan risikonya dicatat: API yang bobol dapat menarik kunci tersegel (tetap tidak dapat membukanya tanpa kunci privat worker) dan semua nomor pemilik yang punya tagihan menunggu.

### 3a. Rekening lapak (pemilik)
- **Rute:** `GET` dan `PUT /v1/merchant/stores/:storeId/bank-account`. Tanpa migrasi: tabel, RLS, dan grant sudah ada.
- **Izin:** `PUT` memakai `rekening.ubah` (pemilik saja, sensitif: kode WhatsApp di setiap panggilan). `GET` memakai `toko.pengaturan` (pemilik saja, tidak bisa diberikan ke karyawan), karena `rekening.ubah` yang sensitif akan meminta kode di setiap kali halaman pengaturan dibuka.
- **Aksi sensitif (aturan 4):** `PUT` memakai autentikasi ulang W-17d (kode WhatsApp ke nomor pemilik, jendela 5 menit), `audit_log` kategori `keuangan` di transaksi yang sama, dan penolakan juga dicatat. Detail audit memuat nomor tersamar (4 digit terakhir) dan **tidak** nomor lengkap.
- **Cabut sesi lain** setelah rekening berubah (persyaratan yang sudah tercatat di handoff): fungsi baru di `session.ts` mencabut semua sesi pengguna kecuali yang sedang dipakai. Ini perubahan session, jadi **PR tersendiri** dengan review keamanan (aturan 17).
- **Tampilan:** `GET` mengembalikan nomor tersamar (`••••1234`); nomor lengkap tidak dikirim ulang ke klien. Mengubah berarti mengisi ulang seluruhnya. Admin tidak melihatnya kecuali lewat `akses_support` (RLS sudah menjaga).
- **`akun_gateway_id`** tidak disentuh (milik gateway pembayaran, belum aktif).
- **Validasi:** bank dari daftar tetap, nomor 6–20 digit, nama pemilik 2–100 karakter.

### 3b. Rekening platform dan tagihan manual (admin)
Review Antigravity pada rancangan ini menemukan beberapa celah; semuanya sudah dimasukkan di sini.

- **Rekening platform di tabel sendiri `rekening_platform`** (satu baris), **bukan** di `pengaturan_platform` (terbaca publik, audit hanya satu kolom). RLS: baca dan ubah hanya admin; trigger audit untuk **semua** kolom (nomor tersamar di detail). Pemilik toko membacanya lewat fungsi `SECURITY DEFINER` `rekening_platform_untuk_toko(p_toko)` yang memeriksa `app_owner_scope(p_toko)` **dan** ada tagihan `belum_dibayar` untuk toko itu; selain itu tidak ada yang melihatnya. Nilai diisi admin lewat UI, tidak di repo (aturan 8).
- **Migrasi A (butuh persetujuan), tagihan:**
  - kolom `siklus` (`bulanan`/`tahunan`, NOT NULL default `bulanan`) supaya tandai-lunas tahu berapa lama periode ditambah, dan tabel `harga_paket` (RLS: baca admin dan pemilik toko lewat API tidak perlu; ubah hanya admin; satu baris per paket dan siklus);
  - `UNIQUE (toko_id, periode_mulai)` diganti **indeks unik parsial `WHERE status <> 'batal'`**, supaya tagihan yang dibatalkan bisa diterbitkan ulang untuk periode yang sama;
  - `INSERT` dan `UPDATE (status, dibayar_pada, referensi_penyedia)` hanya admin (policy `app_is_admin()`);
  - **trigger `BEFORE UPDATE`** (pola `tolak_perubahan()` di migrasi 0001) yang hanya mengizinkan `belum_dibayar → lunas` dan `belum_dibayar → batal`; `lunas` dan `batal` final. Plus `CHECK`: `lunas` wajib `dibayar_pada` terisi, `batal` dan `belum_dibayar` wajib kosong. Pembalikan tagihan lunas lewat tagihan baru, bukan mengubah yang lunas (semangat aturan 2).
  - `GRANT INSERT` dan `GRANT UPDATE (status, dibayar_pada, referensi_penyedia) ON tagihan TO bakulanku_app` secara eksplisit (sekarang hanya `SELECT`, migrasi 0001), selain policy;
  - tabel `rekening_platform` dengan pengaman satu baris (`id` tetap 1, `CHECK (id = 1)`, baris awal dari migrasi, seperti `pengaturan_platform`) dan fungsi `rekening_platform_untuk_toko`, yang tidak mengembalikan apa pun bila rekening belum diisi.
- **Rute admin:** `POST /v1/admin/stores/:targetStoreId/invoices` (buat), `.../invoices/:invoiceId/mark-paid`, `.../invoices/:invoiceId/cancel`, dan `PUT /v1/admin/platform/bank-account`. Semuanya wajib nomor tiket dan alasan, diaudit di transaksi yang sama (`admin.tagihan_dibuat`, `admin.tagihan_lunas`, `admin.tagihan_batal`, `platform.rekening_diubah`; kategori `tagihan` dan `pengaturan`), **dan permintaan yang ditolak juga dicatat** (pola `admin-subscription.ts`: penolakan dikembalikan, bukan dilempar, di dalam transaksi).
- **Tandai lunas = satu transaksi, urutan kunci tetap:** kunci baris `langganan` dahulu (`FOR UPDATE`, sama seperti `admin-subscription.ts`, jadi tidak saling deadlock atau lost update dengan perubahan paket manual), baru baris `tagihan`. Lalu: `tagihan` → `lunas` dan `dibayar_pada`; `langganan.paket` = paket tagihan, `langganan.siklus` = siklus tagihan, `uji_coba_sampai = NULL` (sama seperti pengosongan uji coba di perubahan paket), dan `periode_berakhir` = **yang lebih akhir antara sekarang dan `periode_berakhir` lama** (bila `NULL`, mulai dari sekarang) ditambah satu bulan atau dua belas bulan. `cancel` tidak menyentuh `langganan`, jadi tidak ada siklus kunci. Aritmetika kalender dikerjakan **di SQL** (`+ interval '1 month'`, satu tempat; 31 Januari + 1 bulan menjadi 28 atau 29 Februari), bukan di dua bahasa. Upgrade di tengah periode: tagihan untuk paket baru dibayar penuh, periode diperpanjang dari akhir periode lama (keputusan sederhana; prorata bukan bagian tahap 3). Idempoten: tagihan yang sudah `lunas` → 409 tanpa efek.
- **Harga bisa diatur admin (keputusan PO 9 Des 2026), termasuk gratis.** Tabel `harga_paket` (Migrasi A): satu baris per `(paket, siklus)` dengan `harga bigint >= 0`, diubah hanya admin lewat `PUT /v1/admin/platform/prices`, diaudit semua kolom (kategori `pengaturan`, nilai sebelum dan sesudah), tanpa nilai awal dari kode: **nilai awal dari PRD** (Pedagang bulanan 29.000, Juragan bulanan 59.000) diisi migrasi, siklus tahunan **kosong** sampai admin mengisinya. Jumlah tagihan **selalu dibaca dari tabel itu** saat tagihan dibuat dan disalin ke `tagihan.jumlah` (harga di masa lalu tidak berubah bila harga diatur ulang); admin tidak mengetik jumlah.
  - **Harga 0 = gratis:** tidak ada tagihan yang diterbitkan (`tagihan_positif` mensyaratkan `jumlah > 0` dan dibiarkan); admin memberi periode lewat perubahan paket manual (tahap 1), yang sudah diaudit dengan tiket dan alasan.
  - **Siklus tanpa harga tidak bisa ditagih:** siklus tahunan baru dapat diterbitkan setelah admin mengisi harganya; sebelum itu API menjawab 409 `harga_belum_diatur`. Ini menyelesaikan pertanyaan harga tahunan tanpa menebak angkanya.
  - **Selaras dengan halaman publik:** harga di landing (`apps/web/src/content/plans.tsx`) tetap statis dari PRD. Bila admin mengubah harga, halaman publik **tidak** ikut berubah; PO harus mengubahnya sendiri atau menugaskan PR (jangan sampai tagihan dan landing berbeda tanpa sepengetahuan PO). Klaim "Bayar tahunan: gratis 2 bulan" tetap dirapikan di 3b-3 (aturan 16).
  - Admin memilih toko, paket, siklus, dan periode.
- **Pemilik toko** membaca tagihannya (RLS sudah ada) dan rekening platform lewat fungsi di atas. Halaman Langganan menampilkan teks jujur: "Transfer manual, dikonfirmasi admin" (aturan 16; tanpa QRIS, tanpa "bayar di aplikasi").
- **Pengingat WA, hari ke-1 dan ke-5 sesudah jatuh tempo (PRD).** Migrasi B (butuh persetujuan): tabel `pengingat_tagihan` (`tagihan_id`, `jenis` `h1|h5`, `dibuat_pada` = saat dipilih untuk dikirim, `dikirim_pada` = saat pengiriman dicatat berhasil, PK `(tagihan_id, jenis)`, `ENABLE ROW LEVEL SECURITY` tanpa policy untuk `bakulanku_app`: hanya fungsi yang mengaksesnya) dan dua fungsi `SECURITY DEFINER` bercakupan sempit yang **hanya di-grant ke `bakulanku_worker_fn`** (prasyarat 3x-0): `tagihan_perlu_diingatkan(p_sekarang)` (mengembalikan hanya `tagihan_id`, `jenis`, nomor pemilik, nama toko, jumlah, jatuh tempo, dan **hanya** untuk tagihan `belum_dibayar`) dan `tandai_pengingat(p_tagihan, p_jenis)`. Penanda di database, **bukan** `jobId` BullMQ (job selesai dihapus). Pengiriman memakai `idempotencyKey` deterministik (`tagihan-{id}-{jenis}`) ke WAZAP, supaya bila worker berhenti di antara pengiriman dan pencatatan, percobaan berikutnya tidak menggandakan pesan. Tugas `ingatkan_tagihan` harian 09.00 WIB mencari tagihan yang **sudah** lewat 1 hari (untuk h1) atau 5 hari (untuk h5) dan belum punya penanda, sehingga gangguan worker sehari tidak menghilangkan pengingat; hanya satu pengingat per jenis per tagihan. Pesan memakai sesi platform dan **hanya memuat tautan ke halaman Langganan, tanpa nomor rekening** (keputusan PO 9 Des 2026). Log hanya jumlah (aturan 10). Hari ke-10 tidak butuh tugas (tahap 2).
- **Hal kecil yang ikut:** `apps/web/src/content/plans.tsx` sudah memuat "Bayar tahunan: gratis 2 bulan". Karena tagihan tahunan belum diaktifkan di tahap 3 (pertanyaan 4), klaim itu harus dipindah ke "Dalam Pengembangan" atau disesuaikan di PR 3b-3 (aturan 16).

### 3c. WhatsApp per lapak (pemilik)
- **Migrasi C (butuh persetujuan):** tabel `pengaturan_wa_toko` (`toko_id` PK, `session_id`, `kunci_tersegel bytea`, `versi_kunci int`, `status` enum `belum_diuji|terhubung|gagal`, `diuji_pada`, `diubah_pada`, `diubah_oleh`). RLS aktif: pemilik baca (tanpa kolom `kunci_tersegel`, lewat view atau pemilihan kolom di API) dan ubah, `akses_support` baca; FK gabungan; tes isolasi. `session_id` dibatasi `^[A-Za-z0-9_-]{1,64}$` (CHECK dan zod) agar tidak bisa menyuntik jalur atau parameter ke URL WAZAP.
- **Alamat server WAZAP tetap milik platform** (`WA_WAZAP_URL`), bukan isian pemilik (SSRF). Di produksi wajib `https://` (validasi `config.ts` worker diperketat di PR 3c-3).
- **Kunci API disegel dengan enkripsi hibrida:** API membuat kunci data AES-256-GCM acak per penyimpanan, mengenkripsi kunci API dengan **AAD = `toko_id` dan `versi_kunci`** (ciphertext tidak bisa dipindah antar toko), lalu membungkus kunci data dengan **RSA-OAEP-SHA256 memakai kunci publik** (RSA saja hanya muat 190 byte). API hanya memegang kunci publik, jadi pembobolan API tidak membuka kunci yang tersimpan; **hanya worker** memegang kunci privat (`.env` worker, terpisah dari `.env` API di produksi). `versi_kunci` memungkinkan rotasi kunci privat nanti: API memakai kunci publik versi aktif dari `.env`-nya, worker menyimpan kunci privat untuk setiap versi yang masih dipakai. Urutan rotasi: pasang kunci privat baru di worker **dahulu**, baru kunci publik baru di API, dan kunci lama dihapus setelah semua kunci tersegel diganti; kegagalan membuka segel akibat kunci hilang dicatat sebagai kegagalan konfigurasi, tidak langsung menandai toko `gagal`. Alternatif yang lebih sederhana (satu kunci AES di `.env` API dan worker) ditolak karena kebocoran API ikut membuka semuanya.
- **Tersedia di semua paket** (keputusan PO 9 Des 2026); tidak ada fitur baru di `canUse()`. Bila kelak dibatasi, lewat `canUse()` (aturan 9).
- **Rute pemilik:** `GET` (hanya `{ configured, sessionId, status, testedAt }`, **tidak pernah** kunci), `PUT` (set `sessionId` dan kunci; **mengatur ulang `status = belum_diuji` dan `diuji_pada = NULL`**), `DELETE` (lepas, kembali ke sesi platform), `POST .../test`. Izin `toko.pengaturan`, pemilik saja.
- **Uji kirim berjalan di worker**, karena hanya worker yang bisa membuka segel: `POST .../test` memasukkan job uji ke antrean dan langsung menjawab 202; worker mengirim satu pesan ke **nomor pemilik sendiri** dan mengatur `status` (`terhubung` atau `gagal`); UI memeriksa status. Dibatasi laju per toko supaya bukan jalur spam.
- **Aksi sensitif:** `PUT` dan `DELETE` memakai autentikasi ulang dan audit (`pengaturan`), tanpa kunci dan tanpa nilai lama di detail audit. Penolakan dicatat.
- **Akses worker lewat fungsi `SECURITY DEFINER`** (worker tidak punya konteks pengguna), dibuat di **Migrasi C** dan hanya di-grant ke `bakulanku_worker_fn` (prasyarat 3x-0): `wa_toko_untuk_kirim(p_toko)` mengembalikan `session_id`, `kunci_tersegel`, `versi_kunci`, dan `status` untuk satu toko; `wa_toko_tandai(p_toko, p_status)` hanya mengubah `status` dan `diuji_pada`. Role API tidak dapat menjalankannya, dan API tidak punya kunci privat, jadi API tidak dapat membuka kunci.
- **Pengiriman:** payload antrean ditambah `storeId` opsional. Worker memanggil `wa_toko_untuk_kirim`, membuka segel, dan membangun `WazapSender` untuk toko itu. Bila toko belum mengatur atau `status` bukan `terhubung`: **sesi platform** (disetujui PO 9 Des 2026). Pesan sistem (OTP, pengingat langganan, notifikasi admin) **selalu** sesi platform. Kunci tidak pernah masuk log atau pesan galat (`WazapError` sudah begitu); ada tes.
- **Gagal kirim sesi lapak:** galat tak-bisa-diulang (kunci salah) mengatur `status = gagal` dan UI memberi tahu pemilik; pesan itu **tidak** dialihkan ke sesi platform (itu menyalurkan data pembeli lewat jalur yang tidak dipilih pemilik).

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
- **Harga:** harga 0 tidak menerbitkan tagihan; siklus tanpa harga → 409; mengubah harga tidak mengubah tagihan yang sudah terbit; jumlah tagihan selalu dari `harga_paket`; harga negatif ditolak (CHECK dan zod); perubahan harga diaudit; hanya admin yang mengubahnya.
- **Tagihan:** transisi status ilegal ditolak oleh trigger (juga bila API terlewati); `lunas` tanpa `dibayar_pada` ditolak; tandai lunas idempoten dan atomik dengan perpanjangan periode (termasuk `periode_berakhir` kosong, upgrade di tengah periode, 31 Januari + 1 bulan); dua admin bersamaan, atau tandai-lunas bersamaan dengan perubahan paket manual, tidak memperpanjang dua kali dan tidak deadlock; tagihan pengganti sesudah `batal` untuk periode yang sama diterima; `lunas` tidak bisa diubah; jumlah selalu dari daftar harga; penolakan admin tercatat di audit; rekening platform tidak terbaca anonim, pembeli, atau pemilik tanpa tagihan.
- **Pengingat:** h1 dan h5 terkirim sekali per tagihan walau tugas berjalan dua kali atau terlambat sehari (penanda di database, bukan `jobId`), tidak untuk tagihan `lunas` atau `batal`, memakai sesi platform; fungsi worker tidak mengembalikan kolom di luar yang dibutuhkan.
- **Pengirim per lapak:** toko dengan sesi sendiri memakai sesi itu; toko tanpa pengaturan jatuh ke platform; kunci salah menandai `gagal` dan tidak mengalihkan; alamat server tidak bisa diubah pengguna; `session_id` di luar pola ditolak; ciphertext toko A tidak terbuka bila dipindah ke toko B (AAD); `PUT` mengembalikan status ke `belum_diuji`; uji kirim berjalan di worker dan hanya ke nomor pemilik; fungsi worker hanya melihat satu toko per panggilan.
- **Role:** `bakulanku_api` tidak bisa menjalankan fungsi khusus worker (ditolak database); `bakulanku_worker` bisa; `rekening_platform` tidak mengembalikan apa pun bila belum diisi dan hanya satu baris; `pengingat_tagihan` tidak terbaca role API.
- **UI:** 360 dan 1365 px, axe 0, target ≥ 48px, teks "Anda", tanpa klaim QRIS atau "bayar di aplikasi".
- Gerbang lokal penuh (`scripts/check-local.sh --record`) sesudah tiap sub-tahap.

## 6. Daftar PR dan migrasi (butuh persetujuan PO di tanda ⛔)

Nomor migrasi menyusul urutan terakhir (`0013` sudah dipakai); angka di bawah indikatif.

| PR | Isi | Migrasi | Catatan |
|---|---|---|---|
| 3a-1 | Cabut sesi lain, menerima `tx` supaya satu transaksi dengan perubahan rekening (`session.ts`) | – | PR session tersendiri + review keamanan |
| 3a-2 | Kontrak rekening lapak | – | satu PR kontrak |
| 3a-3 | Handler rekening lapak | – | reauth, audit, cabut sesi |
| 3a-4 | Web rekening lapak | – | |
| 3b-1 | Kontrak rekening platform, harga paket, dan tagihan | – | satu PR kontrak |
| 3b-2 | Handler admin + migrasi A ⛔ (`tagihan.siklus`, `harga_paket`, indeks parsial, trigger transisi, `rekening_platform`, fungsi rekening untuk pemilik) | indikatif `0014` | review keamanan |
| 3b-3 | Web admin (rekening platform, buat dan tandai lunas) dan web pedagang (tagihan dan rekening platform); rapikan klaim "gratis 2 bulan" | – | |
| 3x-0 | Role login `bakulanku_worker` dan `bakulanku_worker_fn` (deploy, `.env.example`, skrip), **disetujui** | – (bukan skema) | **sebelum 3b-4 dan 3c-3**; tes: API tidak bisa menjalankan fungsi worker |
| 3b-4 | Pengingat WA h1 dan h5 + migrasi B ⛔ (`pengingat_tagihan`, dua fungsi worker) | indikatif `0015` | worker, tes waktu tetap; butuh 3x-0 |
| 3c-1 | Kontrak WA per lapak | – | |
| 3c-2 | Handler `GET`/`PUT`/`DELETE` + migrasi C ⛔ (`pengaturan_wa_toko` **dan** dua fungsi worker `wa_toko_untuk_kirim` dan `wa_toko_tandai`) + penyegelan hibrida | indikatif `0016` | review keamanan |
| 3c-3 | Worker: pengirim per lapak (memakai fungsi dari migrasi C), job uji, `https` wajib | – | review keamanan; butuh 3x-0; **harus sebelum 3c-4** |
| 3c-4 | Rute `POST .../test` dan web pengaturan WA lapak | – | bergantung 3c-3 |
| 3c-5 | Kebijakan privasi dan `facts.ts` | – | PR dokumen/UI tersendiri |

## 7. Keputusan PO (9 Des 2026)
1. **Role login worker (3x-0): disetujui.**
2. **Lapak tanpa WhatsApp sendiri:** pesan ke pembeli boleh lewat sesi platform. Disetujui.
3. **Paket untuk WhatsApp per lapak:** jawaban PO "iya" atas "semua paket atau mulai Pedagang"; ditafsirkan **semua paket** (tanpa `canUse()` baru). *Koreksi bila maksudnya mulai Pedagang.*
4. **Pengingat:** hanya tautan ke halaman Langganan, tanpa nomor rekening. Disetujui.
5. **Harga:** bisa diatur admin per paket dan siklus, termasuk gratis (0). Ditafsirkan seperti di bagian 3b (tabel `harga_paket`, 0 = tanpa tagihan, siklus tanpa harga tidak bisa ditagih). *Koreksi bila maksudnya lain.*
6. **Masih terbuka:** persetujuan migrasi A, B, C (satu per satu, saat PR-nya tiba); apakah harga di landing diubah mengikuti harga yang diatur admin.

## 8. Yang sengaja tidak dilakukan
Pembayaran otomatis, QRIS, dan "bayar di aplikasi" (aturan 16); rekening lapak tampil ke pembeli (3d); alamat server WAZAP per lapak (SSRF); kunci API tampil kembali ke klien; menjalankan sesi Baileys sendiri; penurunan paket lewat tugas terjadwal (dihitung saat dipakai, tahap 2).
