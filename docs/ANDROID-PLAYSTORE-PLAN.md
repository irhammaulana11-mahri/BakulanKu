# BakulanKu — Rencana pelaksanaan Android (PWA lalu Play Store)

Versi 0.2 · 11 Desember 2026 · Status: **TWA disetujui PO (11 Des 2026); native (Fase 4) ditunda sampai ada pemicu** · Penulis: BK-INT (Claude Code)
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
| ID | Tugas | Pemilik | Selesai bila |
|---|---|---|---|
| A-10 | Manifest: `id`, `scope`, ikon `maskable` 512, `screenshots` (360×800 dan 1080×1920), `shortcuts` (Pesanan, Kasir, Uang masuk), `categories`, `orientation: portrait` | BK-FE | Lighthouse "Installable" lulus; dialog install Chrome Android rapi |
| A-11 | Halaman `/offline` dan `sw.js` ditinjau: hanya cache aset statis dan halaman cadangan; tidak ada antrean transaksi | BK-FE, review BK-BE | Tes e2e: reload offline menampilkan `/offline`; tidak ada klaim offline di UI |
| A-12 | Jaring pengaman Android: viewport, `theme-color`, safe-area, back button, pull-to-refresh tidak mengganggu | BK-FE | Alur pesanan pembeli dan papan pesanan pedagang selesai di 360–390px |

### Fase 2 — Bukti di perangkat nyata (W-19, W-11a)
| ID | Tugas | Pemilik | Selesai bila |
|---|---|---|---|
| A-20 | Uji di Android 2–3 GB: instal, cold start, RAM, jaringan lemah | PO/QA + BK-QA | Catatan di `docs/audit/pwa/` |
| A-21 | Uji `/offline` dan pemulihan koneksi | PO/QA | Catatan di `docs/audit/pwa/` |
| A-22 | Uji tiga sudut paket (Pemula, Pedagang, Juragan): menu dan batas sesuai `canUse()` | BK-QA | Matriks hasil tersimpan |

### Fase 3 — Play Store lewat TWA (butuh persetujuan PO)
| ID | Tugas | Pemilik | Syarat |
|---|---|---|---|
| A-30 | Domain produksi final dan HTTPS stabil | PO | staging terpasang, `deploy/check.sh` lulus |
| A-31 | `/.well-known/assetlinks.json` (Digital Asset Links) untuk domain, dilayani web | BK-FE | A-30; sidik jari kunci dari Play App Signing |
| A-32 | Proyek TWA (Bubblewrap) di `tools/twa/`, bukan `apps/mobile`; paket `dev.zuhd.bakulanku` (disetujui) | BK-ORCH | persetujuan PO; tidak menyentuh `apps/web` |
| A-33 | Kunci tanda tangan: pakai **Play App Signing**; kunci upload disimpan PO, tidak pernah di repo (aturan 8) | PO | akun Play Console |
| A-34 | Aset listing: ikon 512, grafik 1024×500, tangkapan layar, deskripsi Indonesia | BK-FE | lolos aturan 16 |
| A-35 | Formulir Play Console: Data safety, kebijakan privasi (URL), rating konten, deklarasi iklan/pembayaran | PO + BK-ORCH | UU PDP: data pelanggan di server Indonesia (aturan 10) |
| A-36 | Rilis internal testing → closed testing → produksi | PO | A-20..A-22 hijau; pentest T30 tanpa temuan kritis/tinggi untuk pilot nyata |

### Fase 4 — Native sungguhan (ditunda; hanya bila perlu)
Pemicu: butuh push FCM, pemindai barcode, atau printer. Prasyarat: persetujuan PO, rancangan token auth (rotasi dan pencabutan refresh token), **PR session tersendiri dengan review keamanan**, serta transaksi offline tetap tidak diklaim sampai sinkronisasi dan idempotensi teruji (W-11b). Rencana rinci dibuat setelah pemicunya jelas.

## 4. Risiko dan jawaban

- **Penolakan Play Store** (Data safety, kebijakan privasi, deklarasi fitur): siapkan A-35 sebelum A-36; klaim ikuti aturan 16.
- **TWA tidak membuka layar penuh** bila `assetlinks.json` salah: uji di perangkat sebelum unggah.
- **Cookie `__Host-` di TWA**: sama dengan Chrome; uji login dan sesi (idle 15/30 menit sesuai peran, aturan 17).
- **Kualitas di HP murah**: UI sekarang melanggar 48px dan CSP; A-00 harus beres dulu.
- **Perubahan keputusan PO**: catat di `CLAUDE.md` dan `docs/ANDROID-DELIVERY-STRATEGY.md` (versi 1.2) lewat PR dokumen kecil sendiri.

## 5. Yang saya minta dari PO

1. ~~Setuju menaikkan TWA dari "dievaluasi" menjadi "dikerjakan" (Fase 3).~~ Disetujui 11 Des 2026.
2. ~~Domain produksi~~ Dipilih PO (11 Des 2026): `bakulanku.zuhd.dev`. Staging belum diketahui kapan siap; A-30 menunggu `deploy/check.sh` lulus di domain ini. Domain tertanam di paket TWA dan `assetlinks.json`, jadi tidak boleh berubah setelah rilis.
3. Akun Play Console (biaya sekali bayar) dan siapa pemegang kunci upload.
   - Nama aplikasi yang tampil: **BakulanKu** (PO, 11 Des 2026).
   - ID paket Android harus huruf kecil dengan titik (reverse-domain) dan permanen setelah diunggah. Disetujui PO (11 Des 2026): **`dev.zuhd.bakulanku`** (kebalikan dari `bakulanku.zuhd.dev`). Jangan diubah setelah unggahan pertama.
   - DNS lewat Cloudflare (PO, 11 Des 2026). Syarat untuk TWA: `/.well-known/assetlinks.json` dilayani apa adanya (tanpa redirect, `content-type: application/json`, tanpa tantangan bot/WAF), SSL mode Full (strict), dan jumlah proxy yang dipercaya API (`TRUST_PROXY`) dihitung dengan Cloudflare di depan.
4. Native sungguhan (Fase 4): ditunda sampai ada pemicu, atau dimulai sekarang? Jika dimulai sekarang, `CLAUDE.md` harus diubah lebih dulu.
