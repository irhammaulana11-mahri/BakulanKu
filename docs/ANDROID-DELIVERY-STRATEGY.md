# BakulanKu — Strategi Delivery Web dan Android

Versi 1.2 · 11 Desember 2026 · Status: **keputusan Product Owner diterapkan (opsi C, PWA online-first untuk pilot; TWA sebagai APK unduhan web disetujui 11 Des 2026)**. Dasar bukti: `docs/audit/ANDROID-FEASIBILITY.md`.

## 0. Keputusan Product Owner (berlaku)

Opsi **C: PWA untuk pilot**.

1. Pertahankan Next.js 16 App Router, backend Fastify, dan PostgreSQL.
2. Pertahankan autentikasi cookie yang sekarang (`__Host-bk_session`) untuk PWA.
3. Jangan memaksakan Next.js static export (bukti: 31 dari 33 route dinamis; `headers()` untuk nonce CSP, `proxy.ts`, rewrite `/api`, `[slugToko]` tak terbatas).
4. Jangan membangun aplikasi React/Vite/Capacitor terpisah sekarang.
5. **TWA/Bubblewrap dikerjakan sebagai APK yang diunduh dari tautan di web (keputusan PO 11 Des 2026; tidak diunggah ke Play Store)**: paket Android yang membuka PWA yang sama, dengan autentikasi cookie yang sama, tanpa perubahan backend. Rilis ke publik hanya setelah uji PWA di perangkat nyata (W-19, W-11a) lulus. Rincian dan urutan: `docs/ANDROID-PLAYSTORE-PLAN.md`.
6. React Native atau Capacitor native dapat dipertimbangkan di fase berikutnya, dengan persetujuan PO dan rancangan token auth lebih dulu.

**PWA pilot bersifat online-first.**
- Jangan mengklaim transaksi offline tersedia (UI, landing, bantuan, WA).
- Pengurangan stok, kas, dan perubahan status pesanan tidak boleh lewat antrean offline sebelum ada mekanisme sinkronisasi dan idempotensi yang teruji (W-11b, ditunda).
- Yang ada hanya fallback halaman `/offline` (`public/sw.js`); belum terbukti di perangkat nyata (W-11a).

Pekerjaan terkait: **W-19** (uji PWA di Android murah, P1), **W-11a** (uji offline fallback dan koneksi di perangkat nyata, P1), W-17 (kebijakan session), W-11b (offline transaksional, ditunda). Rincian: `docs/audit/WORK-BREAKDOWN.md`.

Acceptance criteria PWA pilot (W-19/W-11a): instal ke layar utama berhasil; cold start, RAM, dan jaringan lemah tercatat di Android 2–3 GB; alur pesanan pembeli dan papan pesanan pedagang selesai dengan sentuhan; `/offline` buatan aplikasi tampil saat reload offline; tidak ada klaim transaksi offline; bukti disimpan di `docs/audit/pwa/`.

Bagian 2–8 di bawah adalah analisis awal. Bila bertentangan dengan bagian ini, bagian 0 yang berlaku.

## 1. Sasaran produk

BakulanKu ditujukan untuk dua kanal klien:

1. **Web** — landing page, toko publik, pembeli, pedagang, admin platform, dan koordinator pasar.
2. **Android** — pengalaman mobile untuk pembeli dan pedagang, dengan kemampuan perangkat seperti push notification, kamera barcode, dan (bila dibutuhkan) printer thermal Bluetooth.

Keduanya memakai **satu backend Fastify, satu PostgreSQL, satu kontrak OpenAPI, dan satu aturan bisnis**. Jangan membuat backend atau database terpisah hanya untuk Android.

Admin platform dan koordinator pasar tetap web-first. Aplikasi Android diprioritaskan untuk pembeli dan pedagang.

## 2. Ketidaksinkronan dokumen saat ini

- PRD menjelaskan Web, Android, dan WhatsApp sebagai kanal produk.
- `CLAUDE.md` menyatakan Android (Capacitor) baru dibuat di fase 3.
- Roadmap PRD §13 juga menaruh aplikasi Android pada fase 3.
- Stack web saat ini adalah Next.js App Router dengan sesi cookie dan route toko publik dinamis `/[slugToko]`.

Dengan demikian, Android adalah target produk tetapi belum termasuk delivery awal yang disepakati di roadmap. Dokumen ini mengusulkan jalur yang lebih eksplisit tanpa mengubah kode sebelum audit.

## 3. Rekomendasi arsitektur

Pertahankan:

- `apps/api` sebagai backend tunggal;
- `apps/web` (Next.js) sebagai web app untuk landing, toko publik, admin, dan dashboard browser;
- `packages/shared` sebagai tempat aturan domain, skema validasi, permission, tipe, dan helper yang aman untuk dipakai lintas klien;
- OpenAPI sebagai kontrak API bersama.

Untuk aplikasi Android, lakukan technical spike sebelum memutuskan cara packaging. Bila Next.js saat ini menggunakan fitur server/dynamic yang diperlukan, pilihan jangka panjang yang lebih bersih adalah membuat `apps/mobile` sebagai React + Vite + Capacitor untuk buyer dan merchant mobile, dengan reuse `packages/shared` dan API client yang dihasilkan dari OpenAPI. UI boleh berbeda demi pengalaman sentuh, tetapi aturan domain dan API tidak boleh diduplikasi.

Jangan langsung membuat ulang semua halaman. Mulai dari satu vertical slice kecil: login/sesi yang aman, buka toko publik, checkout, papan pesanan pedagang, dan notifikasi.

## 4. Mengapa perlu technical spike

Capacitor memang dirancang sebagai runtime native untuk aplikasi berbasis web. Namun, dua batasan perlu diuji terhadap repo nyata:

1. Next.js static export tidak mendukung fitur yang bergantung pada server/request seperti penggunaan cookies, beberapa dynamic route, rewrites, headers, dan Server Actions. Dokumen Next.js juga menyatakan dynamic route tertentu memerlukan `generateStaticParams` pada saat build.
2. Konfigurasi Capacitor `server.url` untuk memuat URL eksternal ditujukan untuk live reload dan dinyatakan bukan untuk produksi. Karena itu, jangan menjadikan remote URL shortcut sebagai packaging produksi tanpa desain dan tinjauan keamanan khusus.

Referensi teknis:

- Next.js Static Exports: <https://nextjs.org/docs/app/guides/static-exports>
- Next.js `generateStaticParams`: <https://nextjs.org/docs/app/api-reference/functions/generate-static-params>
- Capacitor Configuration: <https://capacitorjs.com/docs/config>
- Capacitor Security: <https://capacitorjs.com/docs/guides/security>

Hal ini **tidak otomatis membuktikan Next.js tidak dapat digunakan bersama Capacitor**. Ini berarti agent harus memeriksa apakah aplikasi yang ada dapat dibuild menjadi aset lokal tanpa menghilangkan fitur penting. Jangan mengubah konfigurasi export sebelum ada bukti dan persetujuan.

## 5. Technical spike Android — selesai tahap inventaris; POC native ditunda

Task `AND-00`: tahap inventaris **selesai** (`docs/audit/ANDROID-FEASIBILITY.md`, 8 Des 2026). Langkah 5–7 (POC, FCM, kamera, performa perangkat) tidak dilakukan; hanya relevan bila native dipertimbangkan kembali. Daftar asli:

1. Inventarisasi penggunaan `cookies()`, `headers()`, route dinamis, middleware/proxy, server actions, API routes, rewrites, dan SSR/ISR di `apps/web`.
2. Periksa alur autentikasi web saat ini (`__Host-bk_session`) dan apakah aman/kompatibel di WebView Capacitor.
3. Uji permintaan lintas origin ke API, CORS, cookie/session behavior, deep links, dan logout-all.
4. Bandingkan opsi: (A) Next.js + Capacitor dengan aset lokal, (B) Next.js web + `apps/mobile` React/Vite/Cap, (C) PWA saja untuk pilot sementara.
5. Uji FCM push notification, kamera/barcode, penyimpanan lokal, printer (bila memang masuk scope), serta update aplikasi.
6. Uji performa di Android kelas rendah sesuai target PRD; catat cold start, ukuran APK/AAB, penggunaan RAM, ukuran bundle, dan offline/network recovery.
7. Buat proof-of-concept kecil dan dokumentasikan risiko/biaya pemeliharaan masing-masing opsi.
8. Rekomendasikan satu opsi dan berhenti untuk persetujuan product owner.

Tidak boleh mengubah auth, cookie policy, atau domain produksi saat spike.

## 6. Matriks kemampuan kanal

| Kemampuan | Web | Android |
|---|---|---|
| Landing page dan pendaftaran pedagang | Utama | Buka link web; tidak perlu admin di app |
| Toko publik dan checkout pembeli | Ya | Ya |
| Riwayat/status pesanan dan bon | Ya | Ya |
| Dashboard/papan pesanan pedagang | Ya | Ya |
| Produk, harga harian, stok, kas | Ya | Ya |
| Kasir + scan barcode | Browser bila perangkat mendukung | Prioritas kamera/native integration |
| Push notification | Web push bila didukung | FCM/native push |
| Cetak struk Bluetooth | Terbatas, bergantung browser/printer | Native plugin bila disetujui |
| Admin platform | Ya | Tidak pada MVP Android |
| Koordinator pasar | Ya | Tidak pada MVP Android |

Fitur yang belum dibangun tidak boleh ditampilkan seolah sudah tersedia. Gunakan penanda “Segera hadir” atau keluarkan dari menu sesuai keputusan product owner.

## 7. Keamanan aplikasi Android

- Semua API memakai HTTPS; jangan mengizinkan cleartext traffic di produksi.
- Tidak menyimpan API secret, payment secret, atau WhatsApp token di aplikasi.
- Hindari menyimpan session/access token di `localStorage`. Evaluasi secure storage native, expiry pendek, refresh-token rotation, dan revoke-all.
- Jangan menganggap UI mobile sebagai batas otorisasi; izin dan tenant scope tetap ditegakkan API/RLS.
- Batasi URL dan domain navigasi WebView; jangan membuka arbitrary URL di dalam WebView.
- Validasi deep link dan tautan status pesanan; token rahasia tidak boleh masuk log/analytics/referrer.
- Gunakan CSP dan allowlist yang sesuai; uji permission kamera/notifikasi hanya ketika fitur digunakan.
- Data lokal yang sensitif harus memiliki kebijakan expiry, logout/clear behavior, dan enkripsi bila memang disimpan.
- Offline queue untuk aksi transaksi harus memakai idempotency key, aturan konflik, dan status sinkronisasi; jangan menyimpan pembayaran sukses berdasarkan asumsi lokal.

## 8. Tahap delivery yang disarankan

| Tahap | Web | Android | Gate |
|---|---|---|---|
| D0 — Audit | Audit Next.js, flow, visual | Feasibility spike | Keputusan arsitektur disetujui |
| D1 — UX core | Perbaiki mobile responsive web untuk buyer & merchant | PWA (opsi C): uji perangkat W-19/W-11a | Design system dan kontrak API stabil |
| D2 — MVP pilot | Landing, onboarding, storefront, pesanan, kas dasar | Buyer dan merchant core flows lewat PWA | E2E, device test, security review, gerbang pilot (W-02, W-03) |
| D3 — Native capabilities (ditunda) | Admin/operasional web lengkap | FCM, barcode, offline queue/printer jika prioritas; hanya setelah persetujuan PO dan rancangan token auth | Permission, privacy, dan failure-mode review |
| D4 — Release | Production web | Signed AAB, internal testing, Play release readiness | Pentest manusia, restore test, monitoring, product owner approval |

Android tidak perlu menunggu seluruh fitur lanjutan selesai, tetapi rilis native harus mengikuti feasibility gate dan memiliki daftar fitur yang benar-benar siap.
