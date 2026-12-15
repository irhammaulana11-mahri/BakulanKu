# BakulanKu — Rencana pelaksanaan Android (PWA lalu APK dari web)

Versi 0.3 · 11 Desember 2026 · Status: **TWA disetujui PO; distribusi lewat tautan unduh di web, bukan Play Store (keputusan PO 11 Des 2026); native (Fase 4) ditunda** · Penulis: BK-INT (Claude Code)
Dasar: `docs/ANDROID-DELIVERY-STRATEGY.md` (keputusan PO 8 Des 2026: pilot = PWA online-first), `docs/audit/ANDROID-FEASIBILITY.md`, `docs/audit/WORK-BREAKDOWN.md` (W-11a, W-19).

## 1. Permintaan dan batasnya

Permintaan PO (11 Des 2026): ada versi Android untuk Pemula, Pedagang, dan Juragan yang bisa diunggah ke Play Store.

- **Satu aplikasi untuk semua paket.** Pembeda paket hanya `canUse(feature, store)` (aturan 9). Tidak ada tiga build Android.
- Keputusan 8 Des 2026 melarang `apps/mobile`, Android native, dan Next.js static export "sekarang". Rencana ini **tidak** membangun apa pun yang dilarang. Jalur Play Store dibuat lewat **TWA** (Trusted Web Activity), yaitu paket Android yang membuka PWA yang sama, sesuai kalimat "TWA/Bubblewrap dievaluasi bila Play Store diperlukan". Ini mengubah status "dievaluasi" menjadi "dikerjakan", jadi perlu persetujuan PO tertulis.
- Aplikasi native sungguhan (Capacitor/React Native) hanya bila ada kebutuhan yang tidak bisa dipenuhi PWA (push FCM, pemindai barcode, printer). Itu fase terpisah, dengan persetujuan PO dan PR session/auth tersendiri (aturan 17).
- Klaim jujur (aturan 16): listing Play Store, layar, dan teks tidak boleh menyebut transaksi offline, QRIS otomatis, atau fitur "Dalam Pengembangan" sebagai fitur aktif.

## 2. Pilihan jalur

| | A. PWA di Chrome | B. TWA di Play Store (disarankan) | C. Capacitor (native shell) | D. React Native |
|---|---|---|---|---|
| Isi aplikasi | PWA | PWA yang sama dalam paket Android | Web dalam WebView + plugin | tulis ulang |
| Auth | cookie `__Host-bk_session` sekarang | sama, tanpa perubahan | origin berbeda: butuh token, rotasi refresh | token |
| Perubahan backend | tidak ada | tidak ada | ya (PR session tersendiri + review keamanan) | ya |
| Fitur native | tidak | tidak | ya | ya |
| Perkiraan | 1–2 minggu (manifest + uji) | +1 minggu | 4–8 minggu | 3–6 bulan |
| Boleh sekarang? | ya | perlu persetujuan PO | tidak (fase berikutnya) | tidak |

Rekomendasi: **A lalu B**. Mulai C hanya setelah ada alasan konkret.

## 3. Fase dan tugas

Pemilik: BK-FE = Antigravity, BK-BE = Claude Code, BK-ORCH = Claude Code. Satu tugas = satu branch = satu worktree.

### Fase 0 — Gerbang bersih (prasyarat, sedang berjalan)
| ID | Tugas | Pemilik | Selesai bila |
|---|---|---|---|
| A-00 | Perbaiki regresi UI: CSP `style-src-attr`, target sentuh < 48px, landmark pedagang, locator ambigu, journey | BK-FE | `check-local.sh --record` lulus penuh pada commit yang diajukan |
| A-01 | Merge WA gateway ke `main` | BK-INT | A-00 lulus; PO setuju |

### Fase 1 — PWA siap pasang (tanpa skema, auth, atau pembayaran)
Status 11 Des 2026: **A-10, A-11, A-12 dikerjakan** di branch `feature/pwa-manifest` (belum diuji di HP nyata). Daftar cek uji perangkat: `docs/audit/pwa/CHECKLIST-PERANGKAT.md`.
| ID | Tugas | Pemilik | Selesai bila |
|---|---|---|---|
| A-10 | Manifest: `id`, `scope`, ikon `maskable` 512, `screenshots` (360×800 dan 1080×1920), `shortcuts` (Pesanan, Kasir, Kas), `categories`, `orientation: portrait` | BK-FE | Lighthouse "Installable" lulus; dialog install Chrome Android rapi |
| A-11 | Halaman `/offline` dan `sw.js` ditinjau: hanya cache aset statis dan halaman cadangan; tidak ada antrean transaksi | BK-FE, review BK-BE | Tes e2e: reload offline menampilkan `/offline`; tidak ada klaim offline di UI |
| A-12 | Jaring pengaman Android: viewport, `theme-color`, safe-area, back button, pull-to-refresh tidak mengganggu | BK-FE | Alur pesanan pembeli dan papan pesanan pedagang selesai di 360–390px |

### Fase 2 — Bukti di perangkat nyata (W-19, W-11a)
| ID | Tugas | Pemilik | Selesai bila |
|---|---|---|---|
| A-20 | Uji di Android 2–3 GB: instal, cold start, RAM, jaringan lemah | PO/QA + BK-QA | Catatan di `docs/audit/pwa/` |
| A-21 | Uji `/offline` dan pemulihan koneksi | PO/QA | Catatan di `docs/audit/pwa/` |
| A-22 | Uji tiga sudut paket (Pemula, Pedagang, Juragan): menu dan batas sesuai `canUse()` | BK-QA | Matriks hasil tersimpan |

### Fase 3 — APK TWA yang diunduh dari web (disetujui PO; tanpa Play Store)
Status 11 Des 2026: **A-32 kerangka dikerjakan** di `feature/a32-twa-scaffold` (`tools/twa/`: konfigurasi Bubblewrap dan README, belum dibangun karena domain dan keystore belum ada). **A-35 dikerjakan** di `feature/a35-aplikasi-page` (halaman `/aplikasi`: langkah pasang lewat Chrome, "butuh internet", APK di Dalam Pengembangan tanpa tombol unduh; `aplikasi` dan `unduh` masuk `RESERVED_SLUGS`; tautan "Pasang aplikasi" di footer). Tombol unduh, sidik jari, dan langkah izin per merek HP menunggu A-34. **A-37 prosedur pembaruan ditulis** di `docs/ANDROID-APK-UPDATE.md`. A-30, A-31, A-33, A-34, A-36 belum. Uji HP nyata A-20 sampai A-22 dijalankan sebagian (11 Des 2026): hasil di `docs/audit/pwa/2026-12-11-hp-nyata/HASIL.md`.

Keputusan PO (11 Des 2026): aplikasi **tidak diunggah ke Play Store**. Pengguna mengunduh APK dari tautan di web. Domain menyusul, jadi A-30 menunggu.

| ID | Tugas | Pemilik | Syarat |
|---|---|---|---|
| A-30 | Domain `bakulanku.bolinggo.org` lewat Cloudflare aktif, HTTPS stabil | PO | staging terpasang, `deploy/check.sh` lulus |
| A-31 | `/.well-known/assetlinks.json` berisi sidik jari SHA-256 **kunci tanda tangan APK** (bukan Play App Signing), dilayani apa adanya | BK-FE | A-30, A-33 |
| A-32 | Proyek TWA (Bubblewrap) di `tools/twa/`, bukan `apps/mobile`; ID paket `dev.zuhd.bakulanku`, nama tampil BakulanKu; keluaran **APK** bertanda tangan | BK-ORCH | persetujuan PO (sudah) |
| A-33 | Keystore tanda tangan dibuat dan **disimpan PO di luar repo** (aturan 8), dengan cadangan terpisah. Bila hilang, pengguna harus mencopot dan memasang ulang | PO | tidak pernah masuk git, log, atau tiket |
| A-34 | APK dilayani web: berkas statis `public/unduh/BakulanKu.apk` atau dari penyimpanan objek, `content-type: application/vnd.android.package-archive`, `content-disposition: attachment`; **sidik jari SHA-256 dan nomor versi** ditampilkan di halaman unduh | BK-FE | A-32; APK besar jangan masuk git (taruh di artefak rilis atau penyimpanan objek) |
| A-35 | Halaman `/aplikasi` ("Pasang BakulanKu di Android"): tombol unduh (>= 48px), langkah izin "pasang dari sumber ini" per merek HP, peringatan Play Protect, cara memasang sebagai PWA lewat Chrome sebagai pilihan kedua. Teks "Anda"; tanpa klaim offline (aturan 16). Tambahkan `aplikasi` dan `unduh` ke `RESERVED_SLUGS` di `packages/shared` | BK-FE | A-34 |
| A-36 | Uji unduh dan pasang di beberapa HP (Android 9 sampai terbaru), TWA terbuka layar penuh tanpa bilah alamat, login dan sesi sesuai kebijakan aturan 17 | PO/QA | A-20..A-22 hijau |
| A-37 | Prosedur pembaruan: isi web ikut berubah otomatis (TWA memuat web langsung); APK baru hanya perlu bila ikon, nama, atau versi minimum berubah. Naikkan `versionCode`; tanda tangan harus **kunci yang sama** | BK-ORCH | dokumen singkat di `docs/` |

Tidak dikerjakan lagi: akun Play Console, AAB, Play App Signing, Data safety, rating konten, listing, rilis internal/produksi.

### Fase 4 — Native sungguhan (ditunda; hanya bila perlu)
Pemicu: butuh push FCM, pemindai barcode, atau printer. Prasyarat: persetujuan PO, rancangan token auth (rotasi dan pencabutan refresh token), **PR session tersendiri dengan review keamanan**, serta transaksi offline tetap tidak diklaim sampai sinkronisasi dan idempotensi teruji (W-11b). Rencana rinci dibuat setelah pemicunya jelas.

## 4. Risiko dan jawaban

- **Pasang dari luar Play Store**: pengguna harus mengizinkan "pasang aplikasi tidak dikenal" dan Play Protect bisa memperingatkan. Jelaskan di `/aplikasi`, tampilkan sidik jari, dan sediakan PWA lewat Chrome sebagai jalur lain.
- **Kunci tanda tangan hilang atau bocor**: hilang berarti pengguna harus memasang ulang; bocor berarti pihak lain bisa menandatangani APK palsu. Simpan di luar repo, cadangkan, dan catat siapa pemegangnya.
- **APK palsu**: hanya bagikan tautan resmi dari domain BakulanKu; jangan unggah APK ke tempat lain.
- **Klaim jujur**: halaman unduh tidak boleh menyebut transaksi offline atau fitur "Dalam Pengembangan" sebagai aktif (aturan 16).
- **TWA tidak membuka layar penuh** bila `assetlinks.json` salah: uji di perangkat sebelum unggah.
- **Cookie `__Host-` di TWA**: sama dengan Chrome; uji login dan sesi (idle 15/30 menit sesuai peran, aturan 17).
- **Kualitas di HP murah**: UI sekarang melanggar 48px dan CSP; A-00 harus beres dulu.
- **Perubahan keputusan PO**: catat di `CLAUDE.md` dan `docs/ANDROID-DELIVERY-STRATEGY.md` (versi 1.2) lewat PR dokumen kecil sendiri.

## 5. Yang saya minta dari PO

1. ~~Setuju menaikkan TWA dari "dievaluasi" menjadi "dikerjakan" (Fase 3).~~ Disetujui 11 Des 2026.
2. ~~Domain produksi~~ Dipilih PO (11 Des 2026) `bakulanku.zuhd.dev`, **diganti PO 15 Des 2026 menjadi `bakulanku.bolinggo.org`** (belum ada APK yang dirilis, jadi aman). ID paket `dev.zuhd.bakulanku` tetap, karena itu ID aplikasi, bukan alamat web. Staging belum diketahui kapan siap; A-30 menunggu `deploy/check.sh` lulus di domain ini. Domain tertanam di paket TWA dan `assetlinks.json`, jadi tidak boleh berubah setelah rilis.
3. ~~Siapa pemegang keystore tanda tangan APK~~ Ditetapkan PO (11 Des 2026): **PO sendiri**, keystore disimpan di laptop lokal, di luar folder repo. Alamat surel pemegang tidak ditulis di repo.
   - Satu salinan di satu laptop adalah titik gagal tunggal. Sebelum APK pertama dibagikan, buat **cadangan terenkripsi** di media terpisah (flash disk atau penyimpanan terenkripsi lain), dan simpan kata sandi keystore di pengelola kata sandi, bukan di berkas teks.
   - `.gitignore` menolak `*.jks`, `*.keystore`, `*.p12`, `*.pfx`, `keystore.properties`, dan `signing.properties`. Agen tidak membuat atau membaca keystore asli; pembuatannya dilakukan PO di laptopnya, dan agen hanya menerima sidik jari SHA-256 yang bersifat publik untuk `assetlinks.json`.
   - Nama aplikasi yang tampil: **BakulanKu** (PO, 11 Des 2026).
   - ID paket Android harus huruf kecil dengan titik (reverse-domain) dan permanen setelah diunggah. Disetujui PO (11 Des 2026): **`dev.zuhd.bakulanku`** (kebalikan dari `bakulanku.bolinggo.org`). Jangan diubah setelah unggahan pertama.
   - DNS lewat Cloudflare (PO, 11 Des 2026). Syarat untuk TWA: `/.well-known/assetlinks.json` dilayani apa adanya (tanpa redirect, `content-type: application/json`, tanpa tantangan bot/WAF), SSL mode Full (strict), dan jumlah proxy yang dipercaya API (`TRUST_PROXY`) dihitung dengan Cloudflare di depan.
4. Native sungguhan (Fase 4): ditunda sampai ada pemicu, atau dimulai sekarang? Jika dimulai sekarang, `CLAUDE.md` harus diubah lebih dulu.
