# Review: gateway WhatsApp lain (StarSender) untuk pedagang dan admin

- Branch `feature/wa-gateways-generic` (commit `850e944` sampai `60641db`, lalu perbaikan review dan halaman pedagang).
- Reviewer: Antigravity (read-only), prompt di sesi ini. Pelaksana: Claude Code.
- Cakupan: `packages/wa` (StarSender, `guarded-fetch`), `packages/shared` (`wa-gateway-config`, kontrak), migrasi `0027_gateway_wa_generik`, API pedagang dan admin, worker (`store-sender`, `platform-sender`), halaman admin dan pedagang.

## Putusan reviewer

**Siap merge setelah perbaikan.** Tidak ada celah SSRF, kebocoran rahasia, atau eskalasi hak akses database. Satu temuan sedang, tiga saran.

## Temuan dan penyelesaian

| # | Temuan | Penyelesaian |
|---|---|---|
| 1 (sedang) | `isSafeGatewayUrl` menerima host huruf besar, `:443`, dan IDN karena memeriksa hasil `new URL()`, sedangkan nilai asli disimpan dan ditolak constraint `pengaturan_wa_toko_konfigurasi`: `PUT /wa-settings` jadi 500. | `isSafeGatewayUrl` kini hanya menerima bentuk yang sama dengan constraint database (host huruf kecil ASCII maksimal 150, tanpa port, path maksimal 150). Constraint itu juga dipetakan ke 400 `data_tidak_valid` di `db-errors.ts` sebagai lapis kedua. Tes baru di shared, API pedagang, API admin. |
| saran 1 | `waGatewayBody` (admin) memakai pemeriksaan alamat yang lebih longgar. | Admin memakai `isSafeGatewayUrl` yang sama; pesan galat per kolom kini jelas. |
| saran 2 | `isPublicAddress('2606:4700::1%eth0')` bernilai `true`. | Alamat yang memuat `%` tidak pernah publik. Tes baru. |
| saran 3 | `GuardedFetchError` jadi `NETWORK` yang bisa dicoba ulang. | `GuardedFetchError.blocked` membedakan penolakan alamat dari server yang tidak menjawab. Adapter melempar `BLOCKED` (tidak dicoba ulang, tanpa alamat di pesan), dan sesi pedagang yang alamatnya ditolak ditandai `gagal` supaya pemilik melihatnya. |

## Yang diverifikasi reviewer

Rentang IPv4 dan IPv6 yang ditolak, DNS rebinding (satu lookup untuk pemeriksaan dan koneksi, satu alamat non-publik menolak seluruh nama), redirect, socket pooling, batas ukuran jawaban; semua alamat buatan pedagang dan StarSender platform lewat `guardedFetch`; kunci tidak masuk `konfigurasi`, audit, log, atau pesan error; GRANT kolom dan RLS tidak melebar, `wa_toko_untuk_kirim` kembali dibatasi ke `bakulanku_worker_fn` setelah DROP/CREATE; baris lama lolos constraint baru; geseran `diubah_pada` oleh trigger memperkuat perlindungan balapan uji; izin `wa.ubah`, autentikasi ulang, dan `asAdmin` tidak berubah.

## Batasan yang diketahui dan diterima

- Jalur Wazap di sisi platform (alamat admin) dan sesi Wazap pedagang lama tanpa alamat sendiri tidak memakai `guardedFetch`: alamatnya milik admin atau `.env`, bukan input pedagang.
- StarSender tidak punya header idempotensi: retry setelah timeout bisa mengirim dua kali (tertulis di `starsender.ts`).
- Kode kegagalan StarSender tidak terdokumentasi; baru terbukti dengan uji kirim memakai akun asli.
- Platform memakai kolom tetap (`alamat`, `session_id`, `batas_waktu_ms`), bukan jsonb: gateway yang butuh bidang lain memerlukan perubahan skema.
- Migrasi 0027 belum dijalankan di database dev atau server mana pun.

## Tambahan: Fonnte dan WatZap (11 Des 2026)

Direview Antigravity (commit `a3c0540`): **siap merge, tanpa temuan wajib**. Tiga saran kecil diterapkan: jawaban WatZap berupa array dibaca sebagai tidak terbaca, Fonnte menerima `Status: true`, pesan galat admin untuk WatZap menyebut Number Key. Migrasi 0027 dan 0028 sudah dijalankan di database dev.

- **Fonnte** (`packages/wa/src/fonnte.ts`): `POST https://api.fonnte.com/send`, header `Authorization: <token>`, isi form `target`, `message`, `countryCode`. Id pesan dari `id[0]`. `token invalid` dianggap penolakan akhir (401). Alasan lain (kuota, target salah) tidak dicoba ulang dan tidak masuk pesan galat. Dokumentasi tidak memuat kode HTTP, batas kirim, atau idempotensi.
- **WatZap** (`packages/wa/src/watzap.ts`): `POST https://api.watzap.id/v1/send_message`, tanpa header otorisasi: `api_key` dan `number_key` ada di isi JSON, jadi **kunci akun tetap disegel** dan Number Key disimpan di kolom `session_id` (pengenal, tidak berguna tanpa kunci akun). HTTP selalu 200, jadi hasil dibaca dari `status`: `1002/1003/1004` penolakan akhir, `1005` nomor offline dan `false` batas kirim dicoba ulang, `1001/3001` tidak. Tidak ada id pesan maupun idempotensi; kegagalan jaringan setelah timeout bisa mengirim dua kali (panduan WatZap sendiri: jangan kirim ulang otomatis).
- Migrasi `0028_gateway_wa_fonnte_watzap`: hanya memperluas daftar `penyedia` dan syarat `session_id` (wajib untuk Wazap dan WatZap). Tidak mengubah data atau hak akses.
- Semua alamat yang diketik pedagang atau admin tetap lewat `isSafeGatewayUrl` dan `createGuardedFetch`.
