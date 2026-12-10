# Rancangan login admin platform: username, kata sandi, dan MFA (tanpa nomor HP dan OTP)

Permintaan PO 10 Des 2026. Menyentuh skema dan kode auth, jadi menunggu persetujuan PO, dikerjakan sebagai PR tersendiri (aturan 17), dan wajib review keamanan (Antigravity dan agen security-auditor).

## Keadaan sekarang
Admin masuk dengan nomor HP + OTP WhatsApp, lalu kode authenticator (TOTP, tabel `admin_totp`). Kunci TOTP dibuat lewat perintah server `admin:create`.

## Rancangan
**Skema (butuh persetujuan):** tabel `admin_kredensial`: `user_id` (PK, FK pengguna), `username` (huruf kecil, unik), `hash_sandi`, `sandi_diubah_pada`, `gagal_berturut`, `terkunci_sampai`. RLS aktif tanpa policy untuk role aplikasi. Hanya fungsi SECURITY DEFINER (`admin_ambil_kredensial`, `admin_catat_login`) yang boleh membaca atau menulis, dan hanya `bakulanku_app` yang boleh memanggilnya. Hash memakai scrypt bawaan Node (N=2^17, r=8, p=1, garam acak 16 byte). Tidak menambah pustaka.

**Login satu langkah:** `POST /v1/admin/auth/login` berisi username, kata sandi, dan kode authenticator. Ketiganya diperiksa sekaligus. Sesi dibuat dengan `totp_pada` terisi, jadi tidak ada langkah OTP lagi. Semua kegagalan dijawab sama ("Username, kata sandi, atau kode salah"), dan username yang tidak ada tetap menjalankan satu hash tiruan agar waktunya sama. Kode TOTP yang sudah dipakai ditolak (langkah terakhir sudah ada di `admin_totp`).

**Pembatasan:** 5 kegagalan berturut-turut mengunci akun 15 menit. Laju per IP dan per username. Setiap percobaan, berhasil atau ditolak, masuk `audit_log` tanpa kata sandi dan kode.

**OTP untuk admin dimatikan:** `POST /v1/auth/otp/verify` menolak akun admin platform dengan jawaban yang sama seperti kode salah, dan `otp/request` tidak mengirim kode ke nomor admin (jawaban tetap sama, tidak membocorkan siapa admin). Nomor HP admin tetap ada di profil, hanya tidak dipakai masuk. Pendaftaran tidak bisa membuat admin.

**Sesi dan aksi sensitif:** kebijakan sesi admin tidak berubah (idle 15 menit, maksimal 8 jam). Autentikasi ulang admin untuk aksi sensitif memakai kata sandi + kode authenticator baru, bukan WhatsApp.

**Operasi server (CLI, memakai `DATABASE_MIGRATION_URL`):** `admin:create --username` (kata sandi dibaca dari terminal tanpa gema, kunci authenticator dicetak sekali), `admin:set-password`, `admin:reset-totp` (sudah ada). Tidak ada "lupa kata sandi" lewat web: pemulihan hanya lewat server.

**Kebijakan kata sandi:** minimal 14 karakter, tidak boleh sama dengan username, ditolak bila ada di daftar kata sandi umum kecil yang disertakan.

**Web:** `/admin/masuk` berisi tiga kolom (username, kata sandi, kode authenticator), tanpa nomor HP.

## Pembagian PR
1. Skema, fungsi, CLI, tes isolasi (butuh persetujuan skema).
2. API login, penolakan OTP admin, autentikasi ulang admin, tes (kunci akun, waktu seragam, replay TOTP, audit).
3. Web `/admin/masuk` dan e2e.
Tiap PR: review keamanan sebelum merge.

## Pertanyaan untuk PO
1. Username bebas (mis. `irham`), atau alamat email?
2. Admin yang ada sekarang: dipindahkan lewat perintah server (kata sandi baru + kunci authenticator tetap dipakai), dan login OTP-nya langsung mati saat PR 2 dirilis. Setuju?
3. Kunci akun 15 menit setelah 5 kali salah, setuju?
