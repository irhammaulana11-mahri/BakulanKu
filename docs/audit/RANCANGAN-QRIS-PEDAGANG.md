# Rancangan QRIS milik pedagang (opsi A) — menunggu persetujuan skema PO

Keputusan PO 10 Des 2026: QRIS didaftar sendiri oleh tiap pedagang; uang langsung ke rekening pedagang; opsi A (QRIS statis, pedagang menandai lunas). Tanpa integrasi penyedia, tanpa webhook, tanpa kode pembayaran.

## Skema (butuh persetujuan PO)
Tabel baru `qris_toko` (satu baris per toko, atau nol):
- `toko_id` (PK, FK ke toko), `payload` text (isi QRIS statis, diawali `000201`, panjang dibatasi), `nama_merchant` text (dibaca dari payload, ditampilkan sebagai pemeriksaan), `diubah_pada`, `diubah_oleh`.
- RLS aktif, policy per toko, tes isolasi. Pembeli membaca lewat endpoint publik toko, bukan langsung.
- Ubah QRIS = aksi sensitif pemilik (izin `rekening.ubah`, autentikasi ulang, `audit_log`, penolakan juga dicatat). Alasan: mengganti QRIS sama dengan mengganti tujuan uang.
- Disimpan sebagai teks payload, bukan gambar: tidak perlu penyimpanan berkas, QR digambar ulang di peramban. Pedagang memasukkannya dengan memindai QRIS miliknya atau memilih gambarnya (didekode di peramban).
- Validasi di API: awalan `000201`, CRC16 valid, ada tanda QRIS statis, panjang wajar. Payload dinamis atau berisi nominal ditolak.

## Alur
1. Pedagang: Lainnya > "QRIS toko": pindai atau pilih gambar, lihat nama merchant, simpan.
2. Pembeli: saat pesanan dikonfirmasi dan kanalnya "QRIS di lapak", tampil QR, nominal akhir, dan tulisan "Bayar ke QRIS milik pedagang. Pedagang yang memastikan uang masuk." Nominal diketik pembeli sendiri (QRIS statis tidak memuat nominal).
3. Pedagang menandai lunas lewat alur serah-terima yang sudah ada (kanal `qris_di_lapak`), tercatat di kas dan audit seperti sekarang.

## Teks jujur (aturan 16)
Tidak ada klaim verifikasi otomatis. "QRIS di muka" (bayar online dengan konfirmasi otomatis) tetap di Dalam Pengembangan.

## Di luar lingkup
Opsi B (QRIS dinamis, verifikasi otomatis), biaya, refund. Menunggu keputusan PO terpisah.
