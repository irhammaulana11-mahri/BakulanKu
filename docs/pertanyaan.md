# Pertanyaan yang memengaruhi desain teknis

Belum dijawab = saya pakai **asumsi default**. Jawab dengan nomornya saja.

| # | Pertanyaan | Asumsi default yang dipakai |
|---|---|---|
| 1 | Setelah pedagang mengirim total final, apakah pembeli **harus menyetujui** dulu sebelum barang disiapkan? | Tidak untuk bayar saat ambil: pesanan otomatis pindah ke `bayar_saat_ambil`, pembeli masih bisa membatalkan sampai `disiapkan`. Untuk QRIS (fase 2), membayar = setuju. |
| 2 | Satuan jual apa saja selain kg (ikat, butir, buah, pak)? | `kg`, `ikat`, `butir`, `buah`, `pak`. Hanya `kg` boleh pecahan. Subtotal barang timbangan dibulatkan ke **Rp100 terdekat** (mengikuti mockup). |
| 3 | Uang QRIS masuk **langsung ke akun tiap pedagang** atau ditampung BakulanKu lalu dicairkan? | Per pedagang (sub-akun Xendit xenPlatform). BakulanKu tidak menampung uang, sehingga tidak butuh izin penyelenggara jasa pembayaran. Perlu dikonfirmasi ke Xendit dan penasihat hukum. |
| 4 | Checkout tanpa login: apakah pembeli tetap perlu OTP? | Tidak. Cukup nama + nomor WA; pesanan dilacak lewat link rahasia. OTP hanya untuk melihat riwayat dan bon. Spam dibatasi rate limit per nomor, IP, dan toko. |
| 5 | Di MVP, apakah sistem harus **membaca chat WA** (pesan lewat obrolan), dan apakah "WAZAP" itu layanan yang sudah kamu jalankan? | Tidak membaca chat: MVP = link toko yang dibagikan di WA, WA hanya untuk notifikasi dan OTP. Baileys dijalankan sendiri di `apps/worker`. |
| 6 | Roadmap PRD menaruh **kode ambil** di fase 2, tapi tugas sesi ini memasukkannya ke MVP. Mana yang benar? | Masuk MVP (kode 4 digit; QR menyusul bersama QRIS). |
| 7 | Apakah **mode offline** untuk catat pengeluaran wajib di MVP? | Tidak. Tapi API sudah menerima `Idempotency-Key` agar antrean offline bisa ditambah di fase 3 tanpa ubah kontrak. |
| 8 | "Lebih dari satu lapak" (Juragan): lapak = toko terpisah? Langganan melekat ke toko atau ke pemilik? | Satu lapak = satu `toko`; `langganan` per toko. Penggabungan tagihan multi-lapak dirancang di fase 4. |
| 9 | Paket Pemula melewati **100 pesanan/bulan**: pesanan ditolak, atau tetap masuk dengan ajakan naik paket? | Pesanan online baru ditolak dengan pesan ramah ("hubungi pedagang lewat WA"). Bulan dihitung memakai zona waktu toko (default Asia/Jakarta). Selama uji coba, toko baru dapat uji coba paket Pedagang 30 hari. |
| 10 | Siapa admin platform pertama, dan apakah login admin cukup OTP WA? | Admin dibuat lewat skrip CLI. Dev memakai OTP saja; **sebelum produksi** ditambah TOTP (faktor kedua) karena admin bisa membuka data banyak toko. |

## Perubahan oleh CR-01 (7 Des 2026)

- No. 1: pesanan yang berisi **barang pengganti** kini menunggu jawaban pembeli sebelum lanjut. Keputusan CR-01 lainnya ada di `docs/cr-01-dampak.md` bagian 0.
- No. 2: daftar satuan tidak lagi tetap; barang yang tidak ditimbang tetap tidak boleh pecahan.

## Jawaban product owner

- No. 5 (7 Des 2026): WhatsApp memakai layanan **wazap.bolinggo.org** (PRD: "MVP: WAZAP (Baileys)"). Kita tidak menjalankan sesi Baileys sendiri. Produksi tetap direncanakan pindah ke WhatsApp Business API resmi. Nomor HP dan isi pesan (termasuk OTP) dikirim ke layanan ini, jadi lokasi servernya perlu dipastikan sesuai UU PDP.

## Keputusan kecil yang sudah saya ambil

- Pembatalan oleh pedagang hanya bisa dilakukan **pemilik** (sesuai aturan "pembatalan transaksi khusus pemilik"), termasuk menolak pesanan baru.
- PRD yang dimaksud `docs/PRD.md` saya baca dari `docs/BakulanKu-Rencana-Project.md` (satu-satunya dokumen di folder itu). File tidak saya ganti nama.
