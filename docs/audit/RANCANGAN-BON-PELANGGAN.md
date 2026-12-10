# Rancangan skema: bon pelanggan (fitur 5)

Disusun 10 Des 2026. **Menunggu persetujuan PO sebelum migrasi ditulis** (aturan: perubahan skema DB).
Keputusan produk yang sudah disetujui PO (10 Des 2026): batas bon opsional per pelanggan; pelanggan boleh tanpa nomor HP; pengingat WA maksimal 3 kali, jarak 3 hari, berhenti saat lunas, bisa dimatikan per pelanggan; cicilan boleh; bon dari pesanan (ambil dulu, bayar nanti) dan dicatat langsung; paket Pedagang ke atas (`customer_credit`).

## Yang sudah ada

- `piutang` (append-only, ada trigger `tolak_perubahan`, pembalik sekali): `jenis` utang/bayar, `jumlah`, `nama_pelanggan`, `no_wa` **NOT NULL**, `pelanggan_user_id`, `pesanan_id`, `membalik_id`. Belum dipakai fitur apa pun, tabelnya kosong.
- Sumber kas `bayar_bon` sudah ada di buku kas; izin `bon.lihat` / `bon.kelola` sudah ada.

## Yang diusulkan

| Perubahan | Isi | Alasan |
|---|---|---|
| Tabel `pelanggan` | `toko_id`, nama, `no_wa` (boleh kosong, format `+62…`), `batas_bon` (BIGINT rupiah, boleh kosong), `pengingat_aktif` (default true), `aktif`, dibuat. Unik per toko pada `lower(trim(nama))` dan pada `no_wa` bila ada. | Saat ini pelanggan hanya nama dan nomor di tiap baris piutang, tanpa tempat menyimpan batas dan pilihan pengingat. |
| `piutang`: tambah `pelanggan_id` (FK gabungan `(id, toko_id)`), `no_wa` jadi boleh kosong | Tabel kosong, jadi aman. `nama_pelanggan` dan `no_wa` di baris piutang dibuang (nama dan nomor hidup di `pelanggan`). | Satu sumber untuk identitas pelanggan; nomor boleh kosong sesuai keputusan PO. |
| Tabel `pengingat_bon` (append-only) | `toko_id`, `pelanggan_id`, `urutan` (1 sampai 3), `dikirim_pada`, `hasil`. Unik `(pelanggan_id, urutan, siklus)`. | Batas 3 kali dan jarak 3 hari dijaga database, bukan hanya pekerja latar; kirim ulang karena gagal tidak menghasilkan pesan ganda. Siklus = bon yang sedang berjalan sampai lunas. |
| Saldo | Tidak disimpan. Dihitung: jumlah utang − jumlah bayar (+ pembalik) per pelanggan. | Satu kebenaran, tidak ada saldo yang bisa tidak cocok dengan buku. |

Semua tabel baru: `toko_id`, RLS (staf toko membaca; tulis menurut izin `bon.kelola`), FK gabungan, tes isolasi antartoko, tanpa DELETE.

## Aturan yang dijaga

- Satu transaksi basis data per aksi (aturan 12): catat bon + (bila dari pesanan) status pesanan; bayar bon = baris `piutang` bayar + baris kas masuk `bayar_bon`.
- Batas bon: utang baru ditolak bila saldo + jumlah melebihi `batas_bon` (pesan jelas; pemilik boleh menaikkan batas).
- Pelunasan lebih dari saldo ditolak. Pembatalan salah catat = baris pembalik, hanya pemilik, diaudit (aksi sensitif).
- Pengingat: pekerja latar mengirim lewat `WhatsAppSender` yang ada, hanya ke pelanggan yang punya nomor dan `pengingat_aktif`, dengan jeda 3 hari sejak pengingat sebelumnya, berhenti saat saldo 0. Nomor HP tidak ditulis ke log.
- Data pelanggan di server Indonesia; tidak dikirim ke pihak ketiga selain pengirim WA yang sudah tercantum di PRD.

## Urutan kerja setelah persetujuan

1. Migrasi + skema Drizzle + tes basis data. 2. Kontrak OpenAPI (pelanggan, bon, bayar, pembalik). 3. API + tes. 4. Layar web (daftar pelanggan, catat bon, bayar). 5. Pengingat WA di pekerja. 6. Cabut "Bon pelanggan dan pengingat" dari Dalam Pengembangan bila semuanya selesai dan direview.
