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
`kedaluwarsa_pada` diisi dari umur maksimum kebijakan, bukan 30 hari tetap. Sesi lama tetap berlaku sampai kedaluwarsa asli, lalu pengguna login ulang (tanpa migrasi data rumit).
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
