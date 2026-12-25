# Rancangan kebijakan session (W-17a)

Status: **rancangan saja**. Tidak ada kode auth/session yang diubah. Implementasi (W-17b) wajib PR tersendiri, tanpa UI atau skema lain, dan wajib review keamanan, serta menunggu persetujuan PO (aturan 17 di `CLAUDE.md`).

## 1. Kondisi sekarang (bukti dari kode)

| Hal | Sekarang | Lokasi |
|---|---|---|
| Cookie | `__Host-bk_session`, HttpOnly, Secure, SameSite=Lax, Path=/ | `apps/api/src/session.ts` |
| Token | 32 byte acak; database hanya menyimpan SHA-256 | `session.ts` |
| Umur | tetap 30 hari untuk semua peran (`SESSION_DAYS`) | `session.ts` |
| Idle timeout | **tidak ada** | – |
| Kolom tabel `sesi` | `id, user_id, token_hash, kedaluwarsa_pada, dicabut_pada, totp_pada, created_at` | `packages/db/src/schema.ts` |
| Admin | wajib TOTP; bukti TOTP dianggap segar 12 jam (`ADMIN_TOTP_HOURS`) | `apps/api/src/totp.ts` |
| Logout | `logout` (satu sesi), `logout-all` (semua sesi pengguna) | `routes/auth.ts` |
| Aksi sensitif | izin tidak bisa diberikan ke karyawan (`SENSITIVE_PERMISSIONS`); belum minta autentikasi ulang | `packages/shared/src/permissions.ts` |

Selisih dengan keputusan PO: tidak ada idle timeout, umur seragam 30 hari, tidak ada autentikasi ulang untuk aksi sensitif, dan sesi tidak tahu peran login.

## 2. Kebijakan target (keputusan PO, 8 Des 2026)

| Peran | Idle | Umur maksimum |
|---|---|---|
| Admin platform | 15 menit | 8 jam |
| Pemilik | 30 menit | 7 hari |
| Karyawan/kasir | 15 menit | 12 jam |
| Pembeli | – | 30 hari, perangkat tepercaya |

Aksi sensitif (aturan 4: pembatalan/koreksi transaksi, ubah rekening dengan OTP, kelola karyawan) butuh autentikasi ulang. Rotasi dan pencabutan refresh token hanya saat token native dibangun, jadi **tidak** masuk rancangan ini.

## 3. Rancangan

### 3.1 Peran sesi
Satu pengguna bisa punya beberapa peran (pemilik di toko A, karyawan di toko B, pembeli). Kebijakan harus memakai **peran terketat yang dimiliki pengguna saat login**, bukan peran per toko, supaya satu cookie tidak menembus batas. Urutan ketat: admin, karyawan, pemilik, pembeli.
Usulan: kolom `sesi.kebijakan` (enum `admin|karyawan|pemilik|pembeli`) diisi saat `createSession` dari data keanggotaan. Pengguna yang berperan pemilik sekaligus karyawan mendapat kebijakan karyawan (15 menit / 12 jam). Ini konservatif dan perlu keputusan PO (lihat §6).

### 3.2 Perubahan skema (butuh persetujuan PO)
`sesi` ditambah:
- `terakhir_aktif_pada timestamptz not null default now()` untuk idle timeout.
- `kebijakan` seperti di atas.
- `reauth_pada timestamptz null` untuk autentikasi ulang aksi sensitif.
`kedaluwarsa_pada` diisi dari umur maksimum kebijakan, bukan 30 hari tetap. Sesi lama tetap berlaku sampai kedaluwarsa asli, lalu pengguna login ulang (tanpa migrasi data rumit). *Diperbarui 9 Des 2026:* migrasi 0013 mengakhiri sesi tanpa kebijakan dan menjadikan `kebijakan` wajib (`NOT NULL`).
Tabel `sesi` tidak punya `toko_id`, jadi aturan RLS toko tidak berlaku, tetapi tes isolasi antar-pengguna tetap ada.

### 3.3 Idle timeout
`findSession` menolak sesi bila `now - terakhir_aktif_pada > idle(kebijakan)`. Menulis `terakhir_aktif_pada` di setiap request membebani database, jadi diperbarui paling sering sekali per 60 detik (`UPDATE ... WHERE terakhir_aktif_pada < now() - interval '60 seconds'`). Konsekuensi: ketepatan idle ±60 detik, diterima.
Pembeli tidak punya idle; hanya umur maksimum 30 hari.

### 3.4 Autentikasi ulang aksi sensitif
Aksi: `pesanan.batalkan`, `kas.koreksi`, `rekening.ubah` (tetap wajib OTP), `stok.opname`, `karyawan.kelola`.
Mekanisme: kirim OTP WhatsApp ke nomor pemilik (alur OTP yang sudah ada), hasilnya mengisi `reauth_pada`. Aksi sensitif lolos bila `now - reauth_pada < 5 menit`. Bila tidak, API menjawab `403` dengan kode `reauth_required`, dan UI membuka dialog OTP lalu mengulang aksi.
Penolakan karena tidak ada autentikasi ulang ikut dicatat di `audit_log` (aturan 4). Admin memakai TOTP segar (kebijakan sekarang 12 jam akan diperketat ke 8 jam mengikuti umur sesi).
Urutan guard tetap: 401, admin/TOTP 403, membership 404, izin 403, paket 403; pemeriksaan reauth ditempatkan **setelah** izin dan sebelum paket.

### 3.5 Logout
`logout-all` sudah ada. Tambahan usulan: pemilik bisa mencabut sesi karyawan tokonya (terkait W-karyawan, di luar W-17b). Cabut semua sesi otomatis saat nomor HP atau rekening berubah.

### 3.5a Satu sesi aktif, dan perangkat yang masuk (keputusan PO 25 Des 2026)

- Admin dan karyawan/kasir hanya punya **satu sesi hidup**: masuk di perangkat lain mengakhiri sesi sebelumnya (`dicabut_alasan = 'perangkat_baru'`), dalam transaksi yang sama dengan pembuatan sesi baru dan di bawah kunci per pengguna, sehingga dua login serentak tetap menyisakan satu sesi. Pemilik dan pembeli tidak dibatasi.
- Perangkat lama mendapat `401 sesi_diganti` satu kali ("Akun Anda masuk di perangkat lain"); alasan lain tetap `perlu_masuk`. Token yang tidak dikenal tidak bisa dibedakan dari sesi yang berakhir tanpa alasan.
- Pemilik melihat daftar perangkat yang masuk di Profil dan bisa mengakhirinya satu per satu (`GET /v1/auth/sessions`, `DELETE /v1/auth/sessions/:sessionId`).
- Perangkat dikenali lewat cookie `__Host-bk_device` (acak, 1 tahun); yang disimpan hanya HMAC-nya dan label singkat, tanpa alamat IP. Kunci HMAC memakai `ORDER_SECRET` (diputuskan 25 Des 2026): bila diganti, semua perangkat tampak baru. Itu arah yang aman.
- Baris `sesi` yang sudah berakhir (kedaluwarsa atau dicabut) dihapus otomatis tiap malam, 30 hari sesudahnya, oleh `bersihkan_data_kedaluwarsa()` (migrasi 0009), termasuk hash dan label perangkatnya. Perangkat yang tidak dipakai lebih dari itu dianggap baru lagi. Aturan ini sudah ada sebelum Tahap 1; usulan 90 hari (25 Des 2026) tidak dipakai karena 30 hari lebih ketat. Teksnya ada di kebijakan privasi.

### 3.6 Cookie
`Max-Age` cookie mengikuti umur maksimum kebijakan. Atribut cookie tidak berubah.

## 4. Pecahan pekerjaan

1. **W-17b-1 (skema)**: migrasi tiga kolom, tanpa perubahan perilaku. Persetujuan PO untuk skema.
2. **W-17b-2 (session)**: kebijakan per peran, idle timeout, umur maksimum, tes waktu dengan jam palsu.
3. **W-17b-3 (reauth)**: dialog OTP aksi sensitif, kode `reauth_required`, audit penolakan, kontrak OpenAPI (satu PR kontrak pada satu waktu).
Masing-masing PR sendiri dan melewati review keamanan oleh pihak yang bukan pelaksana.

## 5. Tes yang diwajibkan

- sesi idle lewat batas ditolak; dalam batas lolos; pembaruan `terakhir_aktif_pada` dibatasi per 60 detik;
- umur maksimum tiap peran, termasuk pengguna multi-peran;
- aksi sensitif tanpa reauth ditolak dan tercatat di audit; dengan reauth segar lolos; reauth kedaluwarsa ditolak;
- pembatalan lewat `logout-all` menolak semua sesi;
- tidak ada nomor HP, OTP, atau token di log.

## 6. Pertanyaan untuk PO

1. Pengguna yang pemilik sekaligus karyawan: pakai kebijakan karyawan (15 menit / 12 jam) seperti usulan?
2. Jendela autentikasi ulang aksi sensitif: 5 menit cukup?
3. Sesi yang sudah ada saat rilis: dibiarkan sampai habis (usulan) atau dicabut semua?
4. Teks Kebijakan Privasi (masa simpan sesi, sekarang "30 hari") perlu diubah menjadi per peran sebelum rilis W-17b-2.

## 7. Risiko

- Idle 15 menit untuk kasir bisa mengganggu di pasar ramai; sebaiknya diuji dengan pedagang pilot dan jendela dapat dikonfigurasi lewat konstanta.
- OTP WhatsApp bergantung pada pengiriman WA; kegagalan WA menghalangi aksi sensitif. Perlu pesan error jelas dan jalur cadangan (TOTP untuk pemilik) bila PO setuju.

## 8. Hasil review keamanan Antigravity (8 Des 2026) dan perubahan rancangan

Review baca-saja menilai klaim kondisi sekarang akurat, tetapi menyatakan rancangan **belum layak langsung ke W-17b** sampai poin berikut dimasukkan. Semuanya menjadi syarat W-17b.

1. **Hak kolom dan RLS `sesi`.** Role `bakulanku_app` hanya boleh `UPDATE (dicabut_pada, kedaluwarsa_pada)` (`0001_security.sql`) dan `(totp_pada)` (`0008`). Migrasi W-17b-1 harus memberi `UPDATE` untuk `terakhir_aktif_pada` dan `reauth_pada` saja, tidak untuk `kebijakan`. Policy `ubah` mensyaratkan `user_id = app_user_id()`, sedangkan `findSession` membaca dengan konteks `{ sessionTokenHash }`; pembaruan aktivitas harus berjalan dalam konteks pengguna setelah sesi ditemukan. Perlu tes izin kolom dan isolasi RLS antar-pengguna.
2. **Peran bertambah setelah login.** `kebijakan` yang diisi hanya saat login membuat sesi pembeli (30 hari, tanpa idle) tetap hidup saat pengguna menjadi karyawan, pemilik, atau admin. Aturan baru: bila keanggotaan atau status admin berubah, sesi lama pengguna itu dicabut; `findSession` juga menolak sesi yang kebijakannya lebih longgar daripada kebijakan terketat pengguna saat ini. `kebijakan` hanya mengatur umur dan idle, bukan otorisasi (tetap `isPlatformAdmin` dan `anggota_toko`).
3. **OTP reauth terpisah.** `OtpPurpose` sekarang hanya `login | pendaftaran`, dan `/v1/auth/otp/verify` membuat sesi baru. Reauth butuh `OtpPurpose` `reauth` dan endpoint sendiri (`auth: 'session'`) yang hanya memperbarui `reauth_pada` pada sesi aktif (tidak dicabut, belum kedaluwarsa, belum melewati idle). Kode OTP login tidak boleh berlaku untuk reauth dan sebaliknya.
4. **Urutan guard.** Pemeriksaan `reauth_required` ditempatkan **setelah** paket, bukan sebelum: urutan menjadi 401, admin/TOTP 403, membership 404, izin 403, paket 403, reauth 403. Pemilik paket Pemula tidak boleh diminta OTP untuk aksi yang tetap ditolak karena paket.
5. **Audit.** `reauth_required` yang normal (aksi, dialog OTP, ulang aksi) jangan menulis baris `ditolak` setiap kali; catat sebagai kode `reauth_required` yang dapat dibedakan dari `tidak_diizinkan`, atau catat hanya percobaan tanpa penyelesaian.
6. **Cakupan reauth.** Konfirmasi apakah seluruh `stock-adjustments` (termasuk barang masuk/rusak harian) memang memicu reauth setiap 5 menit, karena izinnya `stok.opname`. Pengetatan TOTP admin ke 8 jam juga mengubah ringkasan route di kontrak.
7. **Jam palsu dan logout.** `findSession` dan `createSession` memakai `Date.now()`; W-17b harus menerima `now` dari `services.now` agar tes waktu deterministik. `POST /v1/auth/logout` pada sesi yang sudah idle harus tetap mengirim `Max-Age=0` (sekarang akan menjawab 401 tanpa membersihkan cookie).
8. **Ganti rekening.** Putuskan: cabut semua sesi lain kecuali yang sedang aktif (usulan), agar pemilik tidak langsung keluar. Ganti nomor HP: cabut semua.
9. **Tes tambahan:** izin kolom `bakulanku_app`, perubahan peran pasca-login, reauth pada sesi dicabut/idle/kedaluwarsa, OTP `login` vs `reauth`, urutan guard lengkap, batas TOTP 8 jam.
