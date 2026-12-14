# Tinjauan hukum: halaman Privasi dan Syarat (15 Des 2026)

**Catatan:** ini tinjauan awal oleh agen, bukan nasihat hukum. Rujukan pasal perlu diverifikasi advokat sebelum pilot pedagang nyata. Keputusan teks tetap di tangan PO.

## 1. Bagian "pengiriman data ke luar negeri" yang dihapus

**Fakta teknis.** Server dan WAZAP ada di Indonesia, tetapi ada dua jalur yang melewati luar negeri:
- Cloudflare: alamat IP dan permintaan HP pengguna lewat jaringan global Cloudflare sebelum sampai ke server.
- WhatsApp (Meta): nomor WhatsApp dan isi pesan (kode masuk, status pesanan) dikirim lewat infrastruktur WhatsApp.

**Risiko.** UU No. 27/2022 tentang Pelindungan Data Pribadi mewajibkan pengendali data memberi tahu subjek data tentang penggunaan datanya (Pasal 21) dan, bila data dikirim ke luar wilayah Indonesia, memastikan negara tujuan setara pelindungannya atau ada jaminan yang memadai/persetujuan (Pasal 56). Menghapus paragraf tidak menghapus pengirimannya; halaman jadi diam soal hal yang terjadi. Ini juga bertentangan dengan semangat aturan 16 (klaim jujur) bila pengguna mengira semua lalu lintas data tetap di Indonesia. Halaman memang hanya menyatakan data *disimpan* di pusat data Indonesia (benar), tetapi tidak menyebut jalur di atas.

**Saran (butuh persetujuan PO).** (Sudah dikerjakan 15 Des 2026.) Kembalikan satu paragraf pendek dan jujur di bagian "Penyedia layanan di luar BakulanKu", mis.: "Alamat IP Anda melewati jaringan Cloudflare, dan pesan WhatsApp lewat jaringan WhatsApp. Keduanya dapat memprosesnya di luar Indonesia. Data pesanan, buku kas, dan akun tetap disimpan di server di Indonesia." Tidak perlu dasar hukum yang panjang; advokat yang menentukan apakah persetujuan eksplisit diperlukan.

## 2. Klausul "kerugian ditanggung pengguna"

**Teks sekarang** (`terms.tsx`, bagian tanggung jawab): kerugian ditanggung pembeli dan pedagang; BakulanKu tidak menanggung; hak konsumen tidak dikurangi.

**Risiko.**
- UU No. 8/1999 Pasal 18: klausula baku yang mengalihkan tanggung jawab pelaku usaha dilarang dan batal demi hukum (ayat 3). Bila syarat ini dibaca sebagai "BakulanKu tidak bertanggung jawab atas apa pun", klausul itu rawan batal.
- UU PDP: pemilik data berhak menuntut ganti rugi atas pelanggaran pemrosesan datanya (Pasal 12); hak ini tidak bisa ditiadakan lewat syarat layanan. Kebocoran data akibat kelalaian BakulanKu tidak bisa dialihkan ke pengguna.
- PP No. 80/2019 (PMSE): penyelenggara platform tetap punya kewajiban sendiri (informasi yang benar, keamanan data, menangani pengaduan).

**Saran.** Pisahkan dua hal:
1. Kerugian dari jual beli (mutu barang, harga, ketersediaan, pengambilan, pembayaran antara pembeli dan pedagang): tetap tanggung jawab pembeli dan pedagang. Ini sesuai keputusan PO dan wajar karena BakulanKu bukan penjual dan tidak menampung uang.
2. Kerugian yang berasal dari kelalaian BakulanKu sendiri (sistem salah, data bocor): jangan ditiadakan; cukup batasi dengan wajar, atau cukup diam. Hindari kata "tidak menanggung apa pun".

Sengketa pembeli–pedagang diselesaikan keduanya: aman, selama ada jalur pengaduan di BakulanKu dan hak konsumen ke BPSK/pengadilan tidak ditutup (kalimat "hak konsumen tidak dikurangi" sudah ada; pertahankan).

## 3. Hal lain yang perlu dilihat advokat
- Masa simpan "selama layanan berjalan" untuk data akun/pesanan: UU PDP meminta data dihapus bila tidak lagi diperlukan atau atas permintaan; pastikan jalur permintaan hapus di halaman Privasi bisa dipenuhi.
- Peran pengendali/prosesor (`controllerRole`): pedagang untuk data pesanan, BakulanKu untuk data akun dan pendaftaran. Pastikan sesuai cara kerja nyata.
- Usia minimum 18 tahun: sudah ada.
