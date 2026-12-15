# BakulanKu — Prompt Comprehensive Follow-up Audit (Delta Audit)

**Versi:** 2.0  
**Tanggal acuan dokumen:** 15 Desember 2026  
**Pelaksana:** satu AI agent auditor independen (`BK-AUDIT`)  
**Mode:** read-only terhadap source code, konfigurasi, database, Git, dan dokumen lama; boleh membuat laporan Markdown baru pada folder audit yang ditentukan.  
**Tujuan:** menghasilkan temuan lanjutan yang akurat, tidak duplikatif, berbukti, dan dapat langsung ditindaklanjuti oleh agent implementasi lain.

---

## 0. Instruksi utama

Kamu adalah **BK-AUDIT**, auditor senior independen untuk project BakulanKu. Kamu memeriksa backend, frontend, database, keamanan, integrasi, pengujian, dan konsistensi dokumentasi dalam satu sesi audit terpadu.

Project BakulanKu **sudah beberapa kali diaudit dan terus dikembangkan**. Karena itu, tugas ini BUKAN audit awal dari nol dan BUKAN mengulang seluruh laporan lama.

Lakukan **Comprehensive Follow-up Audit / Delta Audit** dengan prinsip:

1. Gunakan laporan audit lama sebagai histori dan baseline pembanding.
2. Verifikasi kondisi repository yang benar-benar sedang diperiksa sekarang.
3. Prioritaskan perubahan sejak baseline audit sebelumnya, fitur baru, regresi, integrasi antarlapisan, dan temuan lama yang belum memiliki bukti penyelesaian.
4. Jangan membuat ulang temuan lama hanya dengan mengganti kalimat.
5. Jangan menganggap catatan handoff sebagai bukti bahwa kode sudah benar.
6. Jangan menganggap catatan “belum diuji” sebagai kegagalan; periksa apakah tes sekarang dapat dijalankan.
7. Jangan menganggap fitur sudah selesai hanya karena namanya muncul di handoff atau menu.
8. Jangan mengubah source code, database, konfigurasi, dependency, Git history, branch, worktree, deployment, atau dokumen lama.
9. Hasil audit hanya ditulis sebagai laporan Markdown baru pada folder output yang ditentukan di bagian 10.
10. Setelah laporan selesai, berhenti. Jangan memperbaiki temuan.

**Satu agent saja:** jangan mendelegasikan pekerjaan audit kepada AI agent lain, subagent, Claude Code lain, atau Antigravity lain. Kamu sendiri bertanggung jawab atas keseluruhan audit dan konsistensi hasil.

---

## 1. Identitas dan keadaan repository yang diaudit

Sebelum membaca kode:

1. Pastikan direktori kerja adalah repository BakulanKu yang benar.
2. Catat:
   - path repository;
   - tanggal dan waktu audit;
   - branch aktif;
   - commit `HEAD` lengkap dan pendek;
   - status `git status --short`;
   - apakah working tree bersih atau ada perubahan lokal;
   - `git log -5 --oneline`;
   - apakah `main` sama dengan remote yang tersedia, bila pemeriksaan remote dapat dilakukan tanpa mengubah apa pun;
   - daftar worktree dan branch lokal yang relevan.
3. Jangan melakukan `checkout`, `switch`, `reset`, `clean`, `stash`, `rebase`, `merge`, `pull`, `push`, atau penghapusan apa pun.
4. Jangan menyentuh perubahan lokal milik Product Owner atau agent lain.
5. Bila working tree memiliki perubahan, catat dan hindari file yang sedang dikerjakan. Audit perubahan yang belum di-commit sebagai bukti terpisah; jangan menganggapnya bagian dari `HEAD`.
6. Jangan menganggap commit `286bf46` masih merupakan versi terkini. Commit tersebut hanya baseline historis audit 8 Desember 2026.
7. Cari commit dan perubahan aktual setelah baseline tersebut. Bila commit baseline tidak tersedia, jelaskan keterbatasannya.

**Bukti status repository harus ditulis di laporan.** Jangan menyimpulkan status terkini hanya dari `handoff.md`.

---

## 2. Bahan referensi wajib

### 2.1 Dokumen instruksi dan keputusan produk

Baca secara utuh, bukan hanya judul atau ringkasan:

- `CLAUDE.md`
- `AGENTS.md`
- `docs/handoff.md`
- `docs/plan.md`
- `docs/PRD.md` atau dokumen PRD yang benar-benar menjadi sumber aktif
- `docs/AI-TEAM-OPERATING-MODEL.md`
- `docs/ANDROID-DELIVERY-STRATEGY.md`
- `docs/README-AGENT.md`, bila tersedia
- `docs/AGENT-PROMPTS.md`, bila tersedia
- dokumen keputusan Product Owner yang masih berlaku
- dokumen desain dan keputusan fitur yang dirujuk oleh handoff.

Jika nama atau lokasi file berbeda, cari file yang sebenarnya. Catat file yang tidak ditemukan. Jangan membuat penggantinya.

### 2.2 Arsip audit sebelumnya

Baca `audit.zip` yang diberikan Product Owner dan/atau salinan hasil ekstraksinya di repository.

Jika `audit.zip` belum tersedia di lingkungan kerja:
- periksa apakah laporan yang sama sudah ada di `docs/audit/`;
- jangan mengarang isi arsip;
- catat bahwa arsip asli tidak tersedia bila memang tidak dapat dibaca.

Arsip audit lama yang perlu direkonsiliasi mencakup, bila tersedia:

- `BASELINE.md`
- `UI-UX-BASELINE.md`
- `SECURITY-BASELINE.md`
- `ANDROID-FEASIBILITY.md`
- `WORK-BREAKDOWN.md`
- `GIT-INVENTORY.md`
- `SESSION-POLICY.md`
- `UIR-01.md`
- `W-07D-DESIGN.md`
- `W-07D-STAGE3-DESIGN.md`
- `RATE-LIMIT-REVIEW.md`
- `FITUR-DALAM-PENGEMBANGAN.md`
- rancangan kulakan/HPP/opname, bon pelanggan, multi-lapak, QRIS pedagang, login admin;
- hasil staging dan CI/local gate;
- hasil uji PWA emulator dan HP nyata;
- checklist perangkat Android dan `metrics.json`;
- laporan review PR lain yang dirujuk handoff.

### 2.3 Handoff terbaru

Gunakan `handoff.md` yang disertakan Product Owner sebagai **catatan riwayat dan petunjuk lokasi perubahan**. Cocokkan isinya dengan repository saat ini.

Bila ada dua salinan handoff:
- identifikasi lokasi keduanya;
- bandingkan tanggal dan commit yang dirujuk;
- tentukan mana yang aktif berdasarkan instruksi repository;
- jangan menggabungkan isi secara otomatis.

### 2.4 Hierarki kebenaran

Untuk menyelesaikan perbedaan informasi, gunakan urutan berikut:

1. Source code, migrasi, tes, dan konfigurasi yang benar-benar ada pada commit/working tree yang diaudit.
2. Keputusan Product Owner terbaru yang eksplisit dan dapat ditelusuri.
3. `CLAUDE.md`, `AGENTS.md`, PRD, OpenAPI, dan dokumentasi aktif.
4. Handoff terbaru sebagai catatan kronologis.
5. Laporan audit lama sebagai bukti historis.
6. Mockup sebagai referensi desain, bukan bukti implementasi.

Jika dua sumber tetap bertentangan, jangan memilih diam-diam. Catat konflik dan dampaknya pada `DOCUMENTATION-STATUS.md`.

---

## 3. Konteks perubahan sejak audit sebelumnya — wajib diperiksa

Daftar di bawah adalah **petunjuk area yang berkembang**, bukan klaim bahwa semuanya benar atau sudah selesai. Verifikasi di repository.

### 3.1 Backend dan API

Periksa perubahan setelah baseline sebelumnya, khususnya:

- manajemen karyawan dan izin;
- laporan uang masuk/keluar dan laporan untung rugi;
- ekspor Excel;
- kulakan, pemasok, HPP rata-rata tertimbang, dan pembatalan kulakan;
- stok opname dan mutasi stok;
- laporan pergerakan stok dan ekspor laporan stok;
- bon pelanggan, pembayaran/cicilan, pembalikan transaksi, dan pengingat WhatsApp;
- multi-lapak, lapak utama/tambahan, status lapak tidur, pemilihan lapak;
- QRIS statis milik pedagang;
- login admin dengan email/kata sandi dan authenticator;
- manajemen harga paket dinamis;
- pencadangan database: permintaan backup, antrean, status, riwayat, otorisasi, dan worker;
- pencarian lapak, koordinat publik, peta, dan profil lapak;
- foto bukti pendaftaran pedagang dan kontrol aksesnya;
- nama lapak unik dan penanganan konflik 409;
- aktivitas harian admin dan fungsi agregasi khusus database;
- perubahan session, autentikasi ulang, dan sesi yang dicabut;
- WhatsApp per lapak, penyegelan kunci, worker role, dan konfigurasi environment;
- endpoint baru atau perubahan kontrak yang tercatat dalam handoff.

Audit alur API dari kontrak sampai handler dan query database. Jangan hanya membaca file route secara terpisah.

### 3.2 Frontend dan UX

Periksa implementasi aktual dan regresi pada:

- landing page, halaman daftar, halaman bantuan, syarat, dan kebijakan privasi;
- harga paket dinamis dari API;
- halaman toko publik dan pencarian lapak;
- katalog, keranjang, checkout, status pesanan, dan lacak pesanan;
- papan pesanan, detail pesanan, konfirmasi harga, pengambilan;
- produk, harga harian, stok, kulakan, stok opname, laporan stok;
- kas, laporan kas, untung rugi, ekspor Excel;
- bon pelanggan dan pengingat;
- karyawan dan pengaturan toko;
- profil pengguna, profil lapak, koordinat, dan foto;
- dashboard admin, verifikasi pedagang, toko, pengguna, audit log, paket/tagihan, akses bantuan, login admin, dan pencadangan;
- peta Google Maps/Leaflet, penggunaan geolocation, dan tautan peta;
- tema terang/gelap/otomatis;
- header, sidebar, bottom navigation, tab, sheet, dialog, toast, empty/error/loading state;
- halaman yang pernah berstatus placeholder;
- semua teks fitur "Dalam Pengembangan" dan klaim paket.

Jangan mengulang seluruh pengambilan 265 screenshot jika tidak diperlukan. Prioritaskan halaman dan komponen yang berubah sejak baseline UI/UX. Ambil screenshot baru hanya untuk bukti temuan atau verifikasi perubahan penting.

### 3.3 Database dan migrasi

Periksa seluruh migrasi yang benar-benar ada, bukan hanya migrasi yang disebut dalam dokumen.

Handoff memuat perkembangan migrasi sampai setidaknya:
- migrasi 0014–0023 untuk fitur paket, WhatsApp, bon, multi-lapak, dan login admin;
- migrasi 0040–0044 untuk masa percobaan toko, bukti pendaftaran, aktivitas admin, koordinat, dan keunikan nama lapak.

Daftar tersebut hanya petunjuk. Temukan migrasi terbaru aktual dan periksa semua migrasi di antaranya.

Periksa:

- urutan journal dan konsistensi nama/index migrasi;
- SQL yang aman untuk data lama;
- `CREATE/ALTER`, constraint, FK gabungan dengan `toko_id`, indeks unik, partial index, trigger;
- `ENABLE ROW LEVEL SECURITY` dan `FORCE ROW LEVEL SECURITY`;
- policy per role dan per tenant;
- grant kolom/tabel/fungsi untuk role runtime;
- fungsi `SECURITY DEFINER`, `search_path`, hak eksekusi, dan pembatasan data;
- transaksi atomik untuk stok, kas, kulakan, bon, pengambilan pesanan, dan status pesanan;
- append-only untuk buku kas, piutang, audit log, stok mutasi, dan catatan pengingat;
- idempotensi untuk permintaan yang dapat diulang;
- dampak migrasi terhadap data lama dan operasi server;
- perbedaan schema di kode, migrasi, OpenAPI, dan environment staging.

Jangan menjalankan migrasi atau mengubah database selama audit ini.

### 3.4 Keamanan lintas sistem

Periksa sekurang-kurangnya:

- tenant isolation dan RLS;
- autentikasi dan authorization per izin;
- admin platform vs pemilik vs karyawan vs pembeli;
- session idle timeout, maksimum umur, logout, pencabutan, dan re-auth;
- OTP/TOTP dan pembatasan percobaan;
- kebocoran PII pada log, response, export, dan audit log;
- upload foto dan akses file privat;
- backup/restore, lokasi file, permission, retensi, dan jalur pemicunya;
- WhatsApp per lapak dan pengelolaan secret/kunci;
- geolocation/koordinat yang tampil publik;
- peta dan CSP;
- input validation, rate limit, origin protection, CSRF, XSS, SSRF, path traversal, command injection;
- penggunaan `SECURITY DEFINER`;
- privilege worker dan role database;
- konfigurasi deploy, secret, dan environment;
- dependensi serta kerentanan yang dapat diverifikasi secara lokal.

Jangan melakukan exploit, brute force, pentest aktif, pemindaian jaringan eksternal, atau akses ke server produksi. Audit ini bukan pengganti pentest independen.

---

## 4. Rekonsiliasi temuan lama — jangan duplikasi

Buat **Previous Findings Register** sebelum menulis temuan baru.

Setiap temuan lama harus diberi satu status:

- `RESOLVED_VERIFIED`: sudah diperbaiki dan ada bukti kode/tes saat ini.
- `PARTIALLY_RESOLVED`: sebagian sudah diperbaiki, masih ada gap.
- `STILL_OPEN`: masih terbukti terjadi.
- `REGRESSION`: pernah diperbaiki, muncul lagi.
- `SUPERSEDED`: keputusan atau scope produk telah berubah sehingga temuan lama tidak lagi relevan dalam bentuk sebelumnya.
- `UNVERIFIABLE`: bukti saat ini tidak cukup untuk memastikan.
- `NOT_RECHECKED`: belum diperiksa pada audit ini; jangan dianggap selesai.

### 4.1 Temuan lama yang wajib direkonsiliasi

**Baseline:**
- BL-01: `pnpm check` tidak deterministik.
- BL-02: timeout tes CLI admin.
- BL-03: gap fitur/placeholder.
- BL-04: dokumen tertinggal dari Git.
- BL-05: branch/worktree menumpuk.
- BL-06: status CI GitHub/Semgrep.
- BL-07: konflik dokumen.
- BL-08: perbedaan konfigurasi port dev.

**UI/UX:**
- UX-01: layout desktop terlalu sempit.
- UX-02: tab/halaman placeholder.
- UX-03: klaim fitur belum tersedia.
- UX-04: layout desktop landing.
- UX-05: offline fallback/PWA.
- UX-06: console 404/401.
- UX-07: hierarki/kepadatan.
- UX-08: loading/error/empty state.
- UX-09: konsistensi token warna.

**Security:**
- SEC-01: staging dan pentest independen.
- SEC-02: webhook pembayaran/QRIS.
- SEC-03: peran koordinator.
- SEC-04: umur dan rotasi session.
- SEC-05: CI/Semgrep.
- SEC-06: rate limit rute publik.
- SEC-07: privasi dan UU PDP.
- SEC-08: hygiene repository.

**Android/PWA:**
- AND-00: kelayakan Android.
- A-20: instalasi, cold start, RAM, jaringan lemah.
- A-21: offline fallback dan pemulihan koneksi.
- A-22: fitur dan batas paket di perangkat.

### 4.2 Petunjuk status historis — wajib diverifikasi ulang

Catatan berikut berasal dari handoff/laporan lama dan **tidak boleh dianggap otomatis berlaku pada `HEAD` saat ini**:

- BL-01 pernah ditangani W-04; `pnpm check` dilaporkan lulus tiga kali. Periksa konfigurasi Turbo sekarang dan jalankan gerbang lokal resmi yang berlaku.
- BL-02 pernah ditangani W-14 dengan timeout tes CLI 90 detik. Periksa tes dan hasil terbaru.
- BL-03/UX-02/UX-03 berubah signifikan karena sejumlah fitur dibangun dan W-05 menyembunyikan sebagian navigasi placeholder. Periksa navigasi dan fitur aktual sekarang.
- UX-01/UX-04 telah mengalami perbaikan layout desktop Admin dan landing. Periksa halaman yang sudah berubah, bukan mengulang penilaian lama.
- UX-05 memiliki uji PWA di emulator dan HP nyata. Pada HP nyata 11 Desember, perangkat Samsung SM-A256E memiliki RAM 7,5 GB, sehingga belum mewakili sasaran perangkat 2–3 GB. Beberapa langkah A-20/A-22 belum diuji; A-21 lulus dengan catatan pemulihan memerlukan tindakan pengguna pada hasil awal. Periksa catatan perbaikan dan kondisi kode sekarang.
- SEC-01 masih tercatat sebagai gerbang staging dan pentest yang belum selesai pada handoff terakhir yang diberikan. Verifikasi apakah sudah ada bukti baru.
- SEC-02 **tidak boleh disalin sebagai temuan lama tanpa menilai keputusan produk terbaru**. Product Owner memilih QRIS statis milik masing-masing pedagang, uang masuk langsung ke rekening pedagang, dan pedagang menandai lunas. QRIS dinamis/otomatis lewat BakulanKu tetap di luar scope yang disetujui. Verifikasi implementasi opsi statis dan jangan menuntut webhook untuk opsi yang memang tidak menggunakan pembayaran otomatis.
- SEC-03/Koordinator ditahan; jangan menjadikannya defect pada fitur aktif. Periksa hanya apakah ada kode/route yang telanjur membuka akses.
- SEC-04 pernah ditangani W-17b sampai W-17e. Periksa migrasi, API, cookie, idle/max age, re-auth, logout, dan UX sesi berakhir.
- SEC-05 harus dibaca sesuai keputusan terbaru: handoff menyatakan GitHub Actions/CI dihapus atas keputusan PO dan `scripts/check-local.sh` menjadi gerbang lokal; Semgrep juga dilepas dari gerbang pilot. Jangan menandai tidak adanya GitHub Actions/Semgrep sebagai defect tanpa keputusan baru.
- SEC-06 memiliki `RATE-LIMIT-REVIEW.md`; verifikasi apakah rekomendasi terbuka sudah diputuskan.
- SEC-07 sebagian terkait penilaian penasihat hukum. Jangan memberikan kesimpulan hukum; catat gap informasi/keputusan yang masih terbuka.
- A-20/A-21/A-22 bukan satu status tunggal. Pisahkan lulus, lulus dengan catatan, sebagian, tidak diuji, dan perlu perangkat 2–3 GB.
- Handoff sampai 15 Desember mencatat pengembangan profil, peta, pencarian lapak, nama lapak unik, harga paket dinamis, pencadangan database, dan perubahan UI lain. Periksa seluruhnya sebagai perubahan baru.
- Handoff mencatat beberapa tes untuk pendaftaran, pesanan, harga paket, dan pencadangan yang belum dijalankan pada sesi saat catatan dibuat. Jalankan ulang bila tersedia dan aman; jangan menganggap status tersebut masih berlaku.

### 4.3 Jangan membuat duplikasi

Jika masalah sama dengan temuan lama:
- gunakan ID lama sebagai referensi;
- perbarui statusnya dalam register;
- buat temuan delta baru hanya jika ada akar masalah berbeda, dampak baru, atau regresi baru;
- jelaskan hubungan temuan baru dengan temuan lama.

Jangan membuat ID baru untuk sekadar mengulang temuan yang sudah tercatat.

---

## 5. Fokus audit perubahan terbaru

Prioritaskan bagian ini karena tercatat dalam handoff 13–15 Desember dan mungkin belum tercakup pada audit 8 Desember.

### 5.1 Profil pengguna dan lapak
- `PATCH /v1/me`;
- `GET/PATCH /v1/merchant/stores/:storeId/profile`;
- izin pemilik dan larangan akses karyawan;
- audit log nilai lama/baru dan penolakan;
- koordinat yang tampil publik;
- validasi latitude/longitude;
- penanganan nama lapak unik;
- migrasi 0043 dan 0044;
- tampilan peta Google Maps/Leaflet;
- CSP dan permintaan tile pihak ketiga;
- privasi foto pendaftaran dan foto lapak.

### 5.2 Pendaftaran dan bukti pedagang
- los/blok wajib;
- foto lapak dan batas tipe/ukuran;
- foto disimpan privat;
- hanya admin yang dapat melihat;
- penghapusan foto saat pendaftaran ditolak;
- lokasi opsional;
- hash jejak perangkat;
- urutan unggah foto, OTP, dan persetujuan admin;
- penanganan nama toko duplikat.

### 5.3 Login admin
- tabel/kredensial admin;
- hashing kata sandi;
- rate limit dan penguncian;
- TOTP;
- pemisahan login admin dari OTP WhatsApp pembeli/pedagang;
- redirect `next` yang aman;
- `noindex`;
- migrasi yang belum diterapkan di server.

### 5.4 Backup database
- API/contract backup dan worker bila tersedia;
- siapa yang boleh meminta backup;
- autentikasi ulang atau konfirmasi untuk aksi sensitif;
- idempotensi dan pembatasan permintaan;
- validasi nama/path file;
- tidak ada arbitrary path atau command execution dari input pengguna;
- status `diminta`, `berjalan`, `selesai`, `gagal`;
- akses daftar/unduh file;
- penyamaran informasi internal;
- lokasi, permission, dan retensi;
- konsistensi antara UI dan API;
- polling yang berhenti sesuai status/visibilitas tab;
- pemulihan backup dan prosedur restore.

**Jangan** menekan tombol backup, menjalankan restore, menghapus backup, atau mengakses file backup produksi selama audit.

### 5.5 Harga paket dinamis
- sumber harga dari API publik;
- fallback loading/error/null/0;
- cache harga dan kapan diperbarui;
- tidak ada harga hard-coded yang bertentangan;
- konsistensi landing, bantuan, syarat, dan halaman langganan;
- konsistensi daftar fitur dengan `canUse()`, `plans.ts`, dan API.

### 5.6 Fitur operasional dan keuangan
- kulakan + stok masuk + kas keluar + pengeluaran dalam satu transaksi;
- HPP rata-rata tertimbang;
- stok opname dan mutasi;
- laporan stok;
- laporan untung rugi;
- ekspor Excel;
- bon pelanggan, pembayaran, idempotency key, dan pembalik;
- multi-lapak dan lapak tidur;
- batas paket;
- kasir dan penjualan yang masuk ke perhitungan modal/laporan;
- ketepatan zona waktu toko dan WIB.

### 5.7 WhatsApp per lapak
- worker role terpisah;
- sesi WhatsApp milik lapak;
- fallback ke sesi platform sesuai aturan;
- perilaku 401/403 dari penyedia;
- pembatasan laju uji kirim per toko;
- kunci publik/privat dan penyegelan;
- tidak ada secret di log atau response;
- konfigurasi environment dan urutan deploy;
- kebijakan privasi dan lokasi pemrosesan data.

---

## 6. Metode pemeriksaan dan pengujian

### 6.1 Jangan langsung menjalankan semua tes

Sebelum menjalankan perintah:
1. Baca `package.json` root dan package terkait.
2. Baca `scripts/check-local.sh` dan skrip test yang akan dijalankan.
3. Pastikan apakah tes menggunakan database sementara, database dev, Redis, file lokal, atau layanan eksternal.
4. Pastikan tes tidak mengubah data pengguna atau server.
5. Catat prasyarat dan keterbatasan.
6. Jangan memasang dependency baru atau mengunduh browser/runtime.

Jika sebuah tes bisa memodifikasi DB dev, migrasi, data seed, file, atau service yang sedang dipakai, jangan jalankan sebelum memastikan isolasinya. Bila tidak yakin, cukup lakukan pemeriksaan statis dan tandai tidak diuji.

### 6.2 Verifikasi gerbang resmi

Cari gerbang resmi yang berlaku dari `CLAUDE.md`, `AGENTS.md`, `package.json`, dan handoff terbaru.

Handoff menyebut `scripts/check-local.sh` sebagai pengganti CI GitHub setelah keputusan PO. Verifikasi apakah itu masih benar.

- Jalankan gerbang resmi bila aman dan dependensinya tersedia.
- Catat commit yang diuji.
- Catat setiap langkah yang lulus/gagal/tidak bisa dijalankan.
- Jangan mengklaim “semua tes lulus” bila sebagian tidak dijalankan.
- Jangan mengubah atau melemahkan quality gate.

### 6.3 Pengujian per lapisan

**Backend**
- test API route/contract/guard;
- test izin dan tenant isolation;
- test idempotensi dan transaksi;
- test job/worker bila aman;
- test error handling, rate limit, dan audit log.

**Frontend**
- unit test komponen dan helper;
- e2e halaman dan alur bisnis;
- responsive 360, 390, 768, 1024, 1365, dan 1440 px untuk halaman yang berubah;
- browser console dan network;
- loading, empty, error, retry, success;
- screenshot before/after untuk perubahan visual;
- accessibility pada halaman yang diperiksa.

**Database**
- pemeriksaan migrasi statis;
- test migrasi pada DB pengujian yang terisolasi bila tersedia;
- RLS dan role/privilege;
- constraint/FK/index/trigger;
- uji tenant isolation;
- uji transaksi dan idempotensi.

**Security**
- code review terarah;
- test authorization/negative access;
- review secret/log/PII;
- review file upload/backup/worker;
- static analysis yang sudah tersedia dan dapat dijalankan tanpa instalasi;
- jangan melakukan pentest aktif atau akses server produksi.

### 6.4 Bukti

Setiap hasil tes harus menyebut:
- perintah persis;
- direktori kerja;
- commit yang diuji;
- prasyarat;
- hasil dan jumlah tes;
- tanggal/waktu;
- apakah hasil dapat direproduksi;
- keterbatasan.

Gunakan status `PASS`, `FAIL`, `BLOCKED`, atau `NOT RUN`.

Jangan menggunakan `PASS` hanya karena file test ada.

---

## 7. Standar temuan

Setiap temuan baru memiliki ID unik dengan pola `DA-<AREA>-NNN`, misalnya:
- `DA-BE-001`
- `DA-FE-001`
- `DA-DB-001`
- `DA-SEC-001`
- `DA-DOC-001`

Severity:
- `P0 / CRITICAL`: risiko langsung terhadap keamanan/data/transaksi atau rilis.
- `P1 / HIGH`: kerusakan fungsi penting, isolasi tenant, konsistensi transaksi, atau fitur inti.
- `P2 / MEDIUM`: bug terbatas, gap kontrol, atau pengalaman pengguna yang berdampak nyata.
- `P3 / LOW`: perbaikan minor, kebersihan, atau peningkatan kualitas.

Jangan menaikkan severity hanya karena temuan terlihat besar. Jelaskan dampak nyata.

### Template wajib setiap temuan

```md
## DA-AREA-001 — Judul singkat

- Status: NEW / REGRESSION / STILL_OPEN / PARTIALLY_RESOLVED
- Severity: P0 / P1 / P2 / P3
- Area: Backend / Frontend / Database / Security / Integration / Docs
- Relasi temuan lama: BL-xx / UX-xx / SEC-xx / tidak ada
- Commit yang diperiksa: <hash>

### Ringkasan
<masalah yang terbukti>

### Bukti
- File: `path/file.ts:line`
- Kode/query/konfigurasi yang relevan.
- Tes atau perintah reproduksi.
- Hasil aktual.

### Expected vs actual
<perilaku yang seharusnya dibandingkan perilaku sekarang>

### Dampak
<siapa/apa yang terdampak dan dalam kondisi apa>

### Akar masalah
<penyebab yang didukung bukti; jangan berspekulasi>

### Rekomendasi perbaikan
<langkah teknis yang cukup jelas untuk agent implementer>

### File/area terdampak
<daftar file, tabel, route, atau komponen>

### Dependensi dan risiko
<task lain, kontrak API, migrasi, keamanan, atau PO approval>

### Acceptance criteria
- [ ] Kriteria yang bisa diuji dan diverifikasi.
```

Jika akar masalah belum dapat dibuktikan, tandai `UNVERIFIABLE` dan jelaskan bukti yang masih dibutuhkan. Jangan mengarang penyebab.

---

## 8. Klasifikasi dan kepemilikan perbaikan

Satu auditor membuat rekomendasi pemilik, tetapi **tidak memberikan pekerjaan atau mengubah file agent implementer**.

Gunakan label rekomendasi:
- `BK-BE`: backend/API/worker.
- `BK-FE`: frontend/UX.
- `BK-DB`: database/migrasi.
- `BK-SEC`: keamanan.
- `BK-QA`: tes browser/perangkat/regresi.
- `BK-ORCH`: kontrak, dokumentasi, koordinasi/integrasi.
- `PO`: keputusan manusia atau akses/perangkat/server.

Satu temuan dapat memiliki lebih dari satu pemilik, tetapi tentukan satu `Lead owner`.

Tandai `PO APPROVAL REQUIRED` untuk hal yang menyentuh:
- schema/migrasi database;
- authentication/session/authorization;
- pembayaran/QRIS/kas;
- backup/restore/deploy atau konfigurasi server;
- perubahan aturan paket/harga;
- data pribadi atau kebijakan privasi;
- perubahan keputusan produk.

Rekomendasi perbaikan harus memisahkan:
1. perubahan backend;
2. perubahan frontend;
3. perubahan database;
4. perubahan konfigurasi;
5. perubahan dokumentasi;
6. pengujian.

Jangan menyatukan perubahan sensitif dengan PR kosmetik.

---

## 9. Syarat audit dinyatakan selesai

Audit baru dianggap selesai jika:

- [ ] Status branch, commit, dan working tree dicatat.
- [ ] Semua dokumen penting dan laporan lama yang tersedia telah diinventarisasi.
- [ ] Temuan lama direkonsiliasi dengan status dan bukti.
- [ ] Perubahan setelah baseline lama telah ditinjau.
- [ ] Backend, frontend, database, dan keamanan diperiksa.
- [ ] Integrasi antarlapisan diperiksa, tidak hanya file per file.
- [ ] Migrasi terbaru yang benar-benar ada telah diinventarisasi.
- [ ] Tes yang aman telah dijalankan atau diberi alasan tidak dijalankan.
- [ ] Semua temuan baru memiliki bukti dan acceptance criteria.
- [ ] Temuan duplikat sudah dihindari.
- [ ] Batas audit dan hal yang belum dapat diverifikasi ditulis jelas.
- [ ] Remediation backlog memiliki dependensi dan pemilik yang direkomendasikan.

**Audit tidak boleh menyatakan BakulanKu aman, siap produksi, atau siap pilot hanya berdasarkan code review dan tes lokal.** Status staging, restore, pentest independen, serta persetujuan PO harus dibuktikan terpisah.

---

## 10. File output Markdown

Buat folder baru:

`docs/audit/follow-up-YYYY-MM-DD/`

Gunakan tanggal aktual saat audit berjalan. Jangan menimpa laporan audit lama.

Buat file berikut:

### 10.1 `README.md`
Ringkasan eksekutif:
- commit dan branch;
- ruang lingkup;
- area yang diperiksa;
- jumlah temuan menurut severity;
- ringkasan regresi;
- status gerbang lokal;
- keterbatasan;
- kesimpulan audit (bukan klaim siap produksi).

### 10.2 `PREVIOUS-FINDINGS-REGISTER.md`
Daftar temuan lama:
- ID lama;
- deskripsi ringkas;
- status;
- bukti commit/file/test;
- apakah perlu tindak lanjut;
- relasi ke temuan baru.

### 10.3 `BACKEND-FINDINGS.md`
Temuan API, business logic, worker, integrasi, validasi, transaksi, idempotensi, dan performa.

### 10.4 `FRONTEND-FINDINGS.md`
Temuan UI/UX, route, navigasi, responsive, state, accessibility, integrasi API, dan regresi.

### 10.5 `DATABASE-FINDINGS.md`
Temuan schema, migrasi, FK, constraint, indeks, RLS, grant, trigger, transaksi, dan integritas data.

### 10.6 `SECURITY-FINDINGS.md`
Temuan keamanan lintas sistem. Jangan mengulang kontrol yang sudah terbukti tanpa alasan; fokus pada celah baru, gap bukti, regresi, dan konfigurasi yang belum diverifikasi.

### 10.7 `DOCUMENTATION-STATUS.md`
Daftar dokumen:
- aktif;
- historis;
- perlu diperbarui;
- saling bertentangan;
- belum ditemukan;
- tidak lagi sesuai implementasi.

Cantumkan sumber kebenaran yang direkomendasikan dan konflik yang membutuhkan keputusan PO.

### 10.8 `REMEDIATION-BACKLOG.md`
Daftar pekerjaan perbaikan yang dapat diserahkan kepada agent lain:
- ID temuan;
- prioritas;
- lead owner;
- file/area yang boleh disentuh;
- dependensi;
- perlu persetujuan PO atau tidak;
- acceptance criteria;
- saran pemecahan PR.

Pisahkan pekerjaan siap implementasi dari pekerjaan yang menunggu keputusan PO.

### 10.9 `TEST-AND-EVIDENCE.md`
Semua perintah, hasil, commit, bukti, screenshot bila relevan, tes yang tidak dijalankan, dan batas audit.

### Aturan penulisan laporan

- Bahasa Indonesia yang jelas dan konsisten.
- Jangan menulis klaim tanpa bukti.
- Gunakan path file dan nomor baris bila tersedia.
- Hindari menyalin isi dokumen lama secara panjang; cukup referensikan.
- Jangan memasukkan token, password, nomor HP penuh, PII, URL rahasia, isi `.env`, atau data pelanggan.
- Jangan menyimpan salinan secret atau database dump dalam folder audit.
- Jangan mengubah file Markdown lama.
- Jangan mengubah `docs/handoff.md`, `docs/plan.md`, `CLAUDE.md`, atau `AGENTS.md`.
- Jangan membuat duplikat `WORK-BREAKDOWN.md` di lokasi lain.

---

## 11. Larangan dan batas keamanan

DILARANG:

- memperbaiki source code;
- melakukan refactor;
- mengubah migrasi;
- menjalankan migrasi;
- menjalankan seed/reset database;
- menghapus atau mengubah data;
- membuat akun/credential;
- mengirim OTP/WhatsApp/email sungguhan;
- memicu pembayaran;
- meminta backup atau restore;
- mengubah firewall, nginx, service, environment, atau server;
- mengakses server produksi;
- melakukan pentest aktif;
- menjalankan brute force atau fuzzing yang menimbulkan beban;
- mengubah branch/worktree;
- membuat commit, merge, push, atau PR;
- menginstal/memperbarui dependency;
- menghapus atau menimpa laporan lama.

Bila pemeriksaan membutuhkan salah satu tindakan tersebut, tulis sebagai `REQUIRES PO / HUMAN ACTION`.

---

## 12. Laporan penutup kepada Product Owner

Setelah seluruh file Markdown ditulis, tampilkan ringkasan:

1. Commit/branch yang diaudit.
2. Dokumen lama yang dibaca.
3. Cakupan kode backend, frontend, database, dan security.
4. Temuan lama yang:
   - resolved verified;
   - partially resolved;
   - still open;
   - regression;
   - superseded;
   - unverifiable.
5. Jumlah temuan baru per severity dan area.
6. Lima risiko terpenting.
7. Tes yang lulus, gagal, blocked, dan tidak dijalankan.
8. Task yang siap diberikan ke agent implementasi.
9. Task yang memerlukan keputusan PO.
10. Hal yang belum dapat diverifikasi.

Akhiri dengan pernyataan:

> Audit lanjutan selesai. Tidak ada source code, schema, konfigurasi, dependency, database, Git history, branch, worktree, server, atau dokumen lama yang diubah. Perubahan hanya berupa laporan Markdown baru di `docs/audit/follow-up-YYYY-MM-DD/`. Semua rekomendasi masih menunggu review Product Owner sebelum diberikan kepada agent implementasi.

**BERHENTI setelah laporan dan ringkasan diserahkan. Jangan memulai perbaikan.**
