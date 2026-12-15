# Audit ulang internal: ringkasan (15 Des 2026)

Commit yang diperiksa: `90b8692` (`main`). Sifat: baca-saja, internal; **bukan** pentest dan tidak menggantikan W-03. Rincian backend (ditulis Antigravity, reviewer independen, review statis) ada di `AUDIT-ULANG-BACKEND.md`. Bagian database, API, dan frontend di bawah dikerjakan BK-ORCH dengan kueri katalog dan uji RLS dinamis di database dev (tanpa mengubah data), pemeriksaan kontrak, dan pencarian statis di kode web. Temuan Antigravity BE-01, BE-03, dan BE-04 sudah saya cocokkan sendiri dengan kodenya.

## Temuan, urut prioritas

| ID | Tingkat | Temuan | Perlu persetujuan PO? |
|---|---|---|---|
| BE-04 | **Tinggi (fungsional di produksi)** | `deploy/nginx/bakulanku.conf` membatasi badan permintaan 1 MB, sedangkan unggah foto, bukti bayar, dan bukti transfer boleh sampai 5 MB (~7 MB base64). Foto lapak atau bukti bayar di atas sekitar 750 KB akan ditolak nginx (413) di server nyata; e2e tidak melihatnya karena tidak lewat nginx. Naikkan batas untuk rute unggah saja (mis. 8 MB), bukan global. | Ya (berkas `deploy/`) |
| MAP-01 | **Tinggi (kepatuhan)**, **diperbaiki 15 Des 2026** | Peta "Cari lapak" memuat tile dari `mt*.google.com/vt` lewat Leaflet: alamat tile tidak resmi (melanggar syarat Google Maps), dan IP pengunjung terkirim ke Google padahal halaman Privasi tidak menyebutnya (aturan 10 dan 16, UU PDP). Pilihan: tile OpenStreetMap atau penyedia lain yang sesuai ketentuannya, atau Google Maps resmi dengan kunci. Apa pun pilihannya, cantumkan di Privasi. | Ya (pihak ketiga baru) |
| BE-01 | Sedang | Blokir dan buka blokir nomor memakai izin `toko.pengaturan`, yang tidak termasuk `SENSITIVE_PERMISSIONS`: tanpa autentikasi ulang, penolakan tidak masuk `audit_log`, dan kegagalan di handler tidak diaudit. Aturan 4 menyebut aksi sensitif wajib audit. Memasukkannya ke daftar sensitif mengubah perilaku autentikasi, jadi wajib PR tersendiri dengan review keamanan (aturan 17). | Ya (auth) |
| BE-03 | Rendah | Adapter WAZAP platform tidak memakai `createGuardedFetch` seperti adapter lain (celah SSRF lewat DNS bila admin mengisi alamat yang salah). Hati-hati: WAZAP berjalan di server yang sama, jadi penjaga yang menolak IP privat bisa memutus pengiriman; perlu izin khusus untuk alamat WAZAP yang dikenal. | Ya (kode pengirim WA) |
| BE-02 | Rendah | Penolakan aturan bisnis di pembatalan pesanan dan penyesuaian stok tidak menulis `audit_log` (penolakan izin sudah tercatat). Modul lain sudah mengauditnya. | Tidak (perbaikan kecil), tapi menyentuh jalur audit |
| DB-01 | Rendah | Tabel `webhook_event` tanpa RLS dan boleh ditulis role aplikasi. Kosong dan belum dipakai kode; perbaiki saat webhook pembayaran dibangun (W-08). | Ya (skema) |
| DB-02 | Info | 47 tabel RLS aktif tapi tidak `FORCE`. Tidak berdampak selama aplikasi tidak tersambung sebagai pemilik tabel (sekarang tidak). Lapisan pertahanan tambahan. | Ya (skema) |
| DB-03 | Info | 52 foreign key tanpa indeks di kolom pertama (kebanyakan kolom "dibuat oleh"). Tidak terasa di skala pilot; tinjau bila data membesar. | Ya (skema) |
| FE-01 | Rendah, **peta diperbaiki 15 Des 2026** (QR tetap hitam putih) | Warna hex tertanam di `components/cari/stores-map.tsx` (penanda peta) dan `qr-code.tsx`, melanggar aturan "tanpa hex di komponen". QR wajar hitam putih; penanda peta bisa memakai nilai dari token. | Tidak |

## Perbaikan temuan peta (15 Des 2026)
- Kedua peta (Cari lapak dan pemilih lokasi lapak) kini memakai tile `tile.openstreetmap.org` dengan kredit OpenStreetMap; semua alamat tile Google dihapus dari kode dan dari CSP (`img-src` hanya `tile.openstreetmap.org`).
- Halaman Privasi mencantumkan OpenStreetMap (alamat IP dan area peta yang dilihat terkirim ke sana; lokasi GPS tidak) dan paragraf luar negeri menyebutnya.
- Temuan tambahan saat memperbaiki (FE-02): penanda peta memakai atribut `style` inline. CSP produksi (`style-src` ber-nonce, tanpa `style-src-attr`) menolak atribut itu, jadi di produksi penanda tampil tanpa gaya padahal di dev (yang memakai `unsafe-inline`) terlihat benar. Gaya penanda dipindah ke kelas di `globals.css` dengan token merek, sehingga FE-01 ikut selesai.
- Tes baru di `e2e/cari-lapak.spec.ts`: permintaan tile hanya ke OpenStreetMap, tidak ada permintaan ke host Google, tidak ada pelanggaran CSP, dan ukuran penanda berasal dari stylesheet.

## Status perbaikan (15 Des 2026)
Audit lanjutan (`docs/audit/follow-up-2026-12-15`, diperiksa pada `f4ced91`, sebelum perbaikan peta) mengonfirmasi tidak ada temuan baru dan menyatakan temuan di atas masih terbuka pada commit itu. Statusnya pada `main` sekarang:

| ID | Status | Catatan |
|---|---|---|
| BE-04 | **Diperbaiki** | nginx: batas 8 MB hanya untuk tiga rute unggah, 1 MB untuk yang lain. Tes `apps/api/test/nginx-upload-limit.test.ts` mengaitkan lokasi nginx dengan `bodyLimit` di kontrak, jadi rute unggah baru tanpa batas di nginx akan gagal di tes. Belum diuji lewat nginx nyata (menunggu W-02). |
| MAP-01 | **Diperbaiki** | Tile OpenStreetMap, privasi diperbarui, CSP diperketat. |
| FE-01, FE-02 | **Diperbaiki** | Gaya penanda peta lewat kelas CSS; tes statis `no-hex-in-components.test.ts` mencegah hex kembali. |
| BE-02 | **Diperbaiki** | Penolakan aturan bisnis di pembatalan pesanan dan penyesuaian stok kini masuk `audit_log` (`inStore` menerima `onRefusal`). |
| BE-01 | **Sebagian** | Penolakan blokir dan buka blokir nomor kini diaudit. Autentikasi ulang **belum ditambahkan**: izin `toko.pengaturan` dipakai untuk semua pengaturan toko, jadi menjadikannya sensitif akan meminta autentikasi ulang di mana-mana. Pilihan yang bersih adalah izin baru khusus blokir, yang menyentuh model izin dan butuh keputusan PO serta review keamanan. |
| BE-03 | **Ditunda** | Jalur WAZAP platform sengaja tidak memakai `createGuardedFetch` (alamat diisi admin yang sudah ber-TOTP, dan WAZAP berjalan di server yang sama). Penjaga yang menolak alamat privat bisa memutus pengiriman WhatsApp. Aktifkan hanya setelah W-02 membuktikan nama WAZAP di server itu menunjuk alamat publik. |
| DB-01 | **Diperbaiki di kode** | Migrasi `0048_webhook_event_rls.sql` (RLS aktif, hak role aplikasi dicabut) dengan tes. **Belum dijalankan di database dev**, butuh persetujuan PO. |
| DB-02 | **Tidak disarankan** | `FORCE ROW LEVEL SECURITY` membuat fungsi `SECURITY DEFINER` (milik pemilik tabel) ikut terkena RLS, sehingga fungsi yang memang perlu melewati RLS (mis. pencarian lapak, harga paket publik, pendaftaran) akan rusak. Peran aplikasi sudah bukan pemilik tabel. |
| DB-03 | **Ditunda** | Indeks foreign key tidak terasa di skala pilot; tinjau setelah ada data nyata. |
| Aturan 14 | **Diselaraskan** | `CLAUDE.md` dan `AGENTS.md` mengikuti keputusan PO 12 dan 13 Des 2026. |

## Yang diperiksa dan baik
- **RLS dinamis (DB dev, 35 tabel ber-`toko_id`):** tanpa konteks toko dan dengan konteks toko lain, 30 tabel tidak menampilkan satu baris pun; 1 tabel (`pengingat_bon`) tidak punya hak baca untuk aplikasi. Lima tabel katalog publik (`produk`, `produk_satuan`, `produk_foto`, `harga_harian`, `kategori`) memang terbaca publik, dan terbukti hanya memuat produk aktif non-tembakau dari toko aktif (0 baris tembakau atau nonaktif terlihat, padahal ada 1 produk tembakau di database).
- Buku kas, audit, dan mutasi stok: aplikasi hanya punya INSERT dan SELECT, dan trigger append-only serta anti-TRUNCATE terpasang.
- Semua fungsi `SECURITY DEFINER` punya `search_path` tetap. Role aplikasi bukan superuser dan tidak melewati RLS. Sesi hanya menyimpan hash token.
- **Kontrak API:** 160 rute, 19 publik; semua rute OTP, login, dan pencarian punya batas tambahan di atas batas global 300 per menit per IP.
- **Frontend (statis):** tanpa `console.log`, tanpa "kamu", tanpa `eval`, `dangerouslySetInnerHTML` hanya untuk skrip tema berpenanda `nonce`, tautan `_blank` memakai `rel`, keranjang tidak menyimpan data pribadi.
- **Backend (Antigravity):** otorisasi berbasis izin per toko, aksi sensitif lain terautentikasi ulang dan diaudit, validasi zod strict, uang dan stok tanpa float, token sesi 256-bit ber-hash, OTP atomik, TOTP anti-replay, unggahan dicek magic byte, kunci WA tersegel RSA-OAEP dan AES-GCM, log tanpa nomor HP, transaksi tunggal dan idempoten, aturan tembakau ditegakkan di API dan DB, skrip deploy tanpa rahasia di argumen.

## Tidak diperiksa
- Integrasi di server nyata (WhatsApp nyata, nginx, systemd, Cloudflare Tunnel): menunggu W-02.
- Audit visual ulang dan uji HP murah (W-19). Probing RLS terhadap data yang lebih besar dari data dev. Performa dan kapasitas.
- Review Antigravity bersifat statis; perilaku saat berjalan hanya tercakup oleh tes yang ada.

## Urutan yang disarankan
1. BE-04 dan MAP-01 sebelum pemasangan di produksi (keduanya terlihat pengguna).
2. BE-01 sebagai PR keamanan tersendiri sebelum pentest, supaya penguji tidak menemukannya.
3. BE-03, BE-02, FE-01 sebagai perbaikan kecil.
4. DB-01 bersama W-08; DB-02 dan DB-03 bila disetujui dalam satu migrasi.
