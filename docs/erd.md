# ERD BakulanKu

Dibuat dari snapshot migrasi `packages/db/migrations`. Nama tabel dan kolom memakai kosakata domain; nama properti di TypeScript berbahasa Inggris (lihat `packages/db/src/schema.ts`).

## Relasi

```mermaid
erDiagram
    kas |o--o| kas : "membalik_id"
    pasar |o--o{ toko : "pasar_id"
    pasar ||--o{ pendaftaran_pedagang : "pasar_id"
    pengeluaran |o--o{ kas : "pengeluaran_id"
    pengguna |o--o{ audit_log : "pelaku_user_id"
    pengguna |o--o{ harga_harian : "dibuat_oleh"
    pengguna |o--o{ kas : "dicatat_oleh"
    pengguna |o--o{ pasar : "koordinator_user_id"
    pengguna |o--o{ pendaftaran_pedagang : "diproses_oleh"
    pengguna |o--o{ pengeluaran : "dibatalkan_oleh"
    pengguna |o--o{ pesanan : "pembeli_user_id"
    pengguna |o--o{ piutang : "pelanggan_user_id"
    pengguna |o--o{ riwayat_pesanan : "diubah_oleh"
    pengguna ||--o{ akses_support : "admin_user_id"
    pengguna |o--o{ pengaturan_platform : "diubah_oleh"
    pengguna ||--o{ anggota_toko : "user_id"
    pengguna ||--o{ pengeluaran : "dicatat_oleh"
    pengguna ||--o{ piutang : "dicatat_oleh"
    pengguna ||--o{ sesi : "user_id"
    pesanan |o--o{ kas : "pesanan_id"
    pesanan |o--o{ piutang : "pesanan_id"
    pesanan ||--o{ item_pesanan : "pesanan_id"
    pesanan ||--o{ pembayaran : "pesanan_id"
    pesanan ||--o{ riwayat_pesanan : "pesanan_id"
    piutang |o--o| piutang : "membalik_id"
    kategori |o--o{ produk : "kategori_id"
    produk |o--o{ item_pesanan : "produk_id"
    produk ||--|{ produk_satuan : "produk_id"
    produk ||--|| produk_stok : "produk_id"
    produk ||--o{ stok_mutasi : "produk_id"
    item_pesanan |o--o{ stok_mutasi : "item_pesanan_id"
    item_pesanan ||--o| item_pesanan_modal : "item_pesanan_id"
    item_pesanan |o--o| item_pesanan : "menggantikan_item_id"
    produk_satuan |o--o{ item_pesanan : "produk_satuan_id"
    toko ||--o{ item_pesanan_modal : "toko_id"
    pengguna |o--o{ stok_mutasi : "dicatat_oleh"
    produk ||--o{ harga_harian : "produk_id"
    toko |o--o{ audit_log : "toko_id"
    toko |o--o{ pendaftaran_pedagang : "toko_id"
    toko ||--o{ akses_support : "toko_id"
    toko ||--o{ anggota_toko : "toko_id"
    toko ||--o{ harga_harian : "toko_id"
    toko ||--o{ item_pesanan : "toko_id"
    toko ||--o{ kategori : "toko_id"
    toko ||--o{ produk_satuan : "toko_id"
    toko ||--o{ produk_stok : "toko_id"
    toko ||--o{ stok_mutasi : "toko_id"
    toko ||--o{ kas : "toko_id"
    toko ||--o{ pembayaran : "toko_id"
    toko ||--o{ pengeluaran : "toko_id"
    toko ||--o{ pesanan : "toko_id"
    toko ||--o{ piutang : "toko_id"
    toko ||--o{ pelanggan : "toko_id"
    pelanggan ||--o{ piutang : "pelanggan_id"
    pelanggan ||--o{ pengingat_bon : "pelanggan_id"
    toko ||--o{ produk : "toko_id"
    toko ||--o{ riwayat_pesanan : "toko_id"
    toko ||--o{ tagihan : "toko_id"
    toko ||--o| langganan : "toko_id"
    toko ||--o| rekening_toko : "toko_id"
```

## Kolom

```mermaid
erDiagram
    audit_log {
        bigint id PK
        timestamptz waktu
        uuid pelaku_user_id FK
        text peran_pelaku
        text aksi
        kategori_audit kategori
        hasil_audit hasil
        uuid toko_id FK
        text objek_tipe
        text objek_id
        text alasan
        text nomor_tiket
        jsonb detail
    }
    kas {
        uuid id PK
        uuid toko_id FK
        arah_kas arah
        bigint jumlah
        sumber_kas sumber
        kanal_bayar kanal
        uuid pesanan_id FK
        uuid pengeluaran_id FK
        uuid membalik_id FK, UK
        text keterangan
        date tanggal
        uuid dicatat_oleh FK
        timestamptz dibuat_pada
    }
    harga_harian {
        uuid id PK
        uuid toko_id FK
        uuid produk_id FK
        date tanggal
        bigint harga
        uuid dibuat_oleh FK
        timestamptz dibuat_pada
    }
    pengeluaran {
        uuid id PK
        uuid toko_id FK
        kategori_pengeluaran kategori
        bigint jumlah
        text catatan
        text foto_nota
        date tanggal
        uuid dicatat_oleh FK
        text idempotency_key
        timestamptz dibatalkan_pada
        uuid dibatalkan_oleh FK
        timestamptz dibuat_pada
    }
    tagihan {
        uuid id PK
        uuid toko_id FK
        paket paket
        bigint jumlah
        status_tagihan status
        date periode_mulai
        date periode_selesai
        date jatuh_tempo
        timestamptz dibayar_pada
        text referensi_penyedia UK
        timestamptz dibuat_pada
    }
    pasar {
        uuid id PK
        text nama
        text kota
        uuid koordinator_user_id FK
        text kode_referral UK
        timestamptz dibuat_pada
    }
    anggota_toko {
        uuid user_id PK, FK
        uuid toko_id PK, FK
        peran_toko peran
        jsonb izin
        timestamptz dibuat_pada
    }
    pengaturan_platform {
        boolean id PK
        text no_wa_bantuan
        timestamptz diubah_pada
        uuid diubah_oleh FK
    }
    pendaftaran_pedagang {
        uuid id PK
        text nama
        text no_wa
        text nama_toko
        uuid pasar_id FK
        jenis_dagangan jenis_dagangan
        text kode_referral
        status_pendaftaran status
        timestamptz otp_terverifikasi_pada
        uuid diproses_oleh FK
        timestamptz diproses_pada
        text alasan_ditolak
        uuid toko_id FK
        timestamptz dibuat_pada
    }
    item_pesanan {
        uuid id PK
        uuid pesanan_id FK
        uuid toko_id FK
        uuid produk_id FK
        text nama_produk
        text satuan
        decimal_10_3 jumlah_diminta
        decimal_10_3 jumlah_final
        bigint harga_satuan
        bigint subtotal_perkiraan
        bigint subtotal_final
        status_item status
        uuid produk_satuan_id FK
        decimal_12_3 isi_dasar
        boolean boleh_diganti
        uuid menggantikan_item_id FK
        persetujuan_pengganti persetujuan
    }
    item_pesanan_modal {
        uuid item_pesanan_id PK, FK
        uuid toko_id FK
        bigint hpp
    }
    riwayat_pesanan {
        bigint id PK
        uuid pesanan_id FK
        uuid toko_id FK
        status_pesanan status
        uuid diubah_oleh FK
        timestamptz waktu
    }
    pesanan {
        uuid id PK
        uuid toko_id FK
        bigint nomor UK
        uuid pembeli_user_id FK
        text nama_pembeli
        text no_wa_pembeli
        sumber_pesanan sumber
        status_pesanan status
        metode_bayar metode_bayar
        timestamptz waktu_ambil
        text catatan
        bigint total_perkiraan
        bigint total_final
        text kode_ambil
        integer percobaan_kode
        text token_lacak_hash UK
        text idempotency_key
        text alasan_batal
        pelaku_pesanan dibatalkan_oleh
        timestamptz dibuat_pada
        timestamptz diperbarui_pada
        timestamptz selesai_pada
    }
    pembayaran {
        uuid id PK
        uuid toko_id FK
        uuid pesanan_id FK
        kanal_bayar kanal
        status_bayar status
        bigint jumlah
        text penyedia
        text referensi_penyedia
        timestamptz dibayar_pada
        timestamptz dibuat_pada
    }
    produk {
        uuid id PK
        uuid toko_id FK
        text nama
        text kategori
        uuid kategori_id FK
        jenis_produk jenis
        text satuan
        text barcode
        boolean tembakau
        boolean lacak_stok
        boolean aktif
        boolean stok_tersedia
        integer urutan
        timestamptz dibuat_pada
    }
    produk_stok {
        uuid produk_id PK, FK
        uuid toko_id FK
        decimal_12_3 stok
        decimal_12_3 stok_minimum
        bigint nilai_stok
    }
    stok_mutasi {
        uuid id PK
        uuid toko_id FK
        uuid produk_id FK
        jenis_mutasi_stok jenis
        decimal_12_3 jumlah
        bigint nilai
        uuid item_pesanan_id FK
        uuid opname_id
        text alasan
        uuid dicatat_oleh FK
        text idempotency_key
        timestamptz dibuat_pada
    }
    kategori {
        uuid id PK
        uuid toko_id FK
        text nama
        integer urutan
        boolean tembakau
        timestamptz dibuat_pada
    }
    produk_satuan {
        uuid id PK
        uuid toko_id FK
        uuid produk_id FK
        text nama
        decimal_12_3 isi
        bigint harga
        bigint harga_grosir
        decimal_10_3 min_grosir
        boolean dasar
        boolean aktif
        timestamptz dibuat_pada
    }
    pelanggan {
        uuid id PK
        uuid toko_id FK
        text nama "unik per toko"
        text no_wa "boleh kosong, unik per toko"
        bigint batas_bon "boleh kosong"
        boolean pengingat_aktif
        boolean aktif
        timestamptz dibuat_pada
    }
    pengingat_bon {
        uuid id PK
        uuid toko_id FK
        uuid pelanggan_id FK
        timestamptz siklus_mulai
        int urutan "1 sampai 3"
        text hasil "terkirim atau gagal"
        timestamptz dikirim_pada
    }
    piutang {
        uuid id PK
        uuid toko_id FK
        uuid pelanggan_id FK
        uuid pelanggan_user_id FK
        jenis_piutang jenis
        bigint jumlah
        uuid pesanan_id FK
        uuid membalik_id FK, UK
        text catatan
        uuid dicatat_oleh FK
        timestamptz dibuat_pada
    }
    sesi {
        uuid id PK
        uuid user_id FK
        text token_hash UK
        timestamptz kedaluwarsa_pada
        timestamptz dicabut_pada
        timestamptz dibuat_pada
    }
    rekening_toko {
        uuid toko_id PK, FK
        text bank
        text nomor_rekening
        text nama_pemilik
        text akun_gateway_id
        timestamptz diubah_pada
    }
    toko {
        uuid id PK
        text slug UK
        text nama
        uuid pasar_id FK
        text los
        jenis_dagangan jenis_dagangan
        status_toko status
        text no_wa
        boolean terima_pesanan_online
        boolean terima_otomatis
        jsonb jam_buka
        text zona_waktu
        uuid induk_id FK "lapak utama; kosong bila lapak utama"
        timestamptz dibuat_pada
    }
    langganan {
        uuid toko_id PK, FK
        paket paket
        siklus_tagihan siklus
        timestamptz uji_coba_sampai
        timestamptz periode_berakhir
        timestamptz dibuat_pada
    }
    akses_support {
        uuid id PK
        uuid admin_user_id FK
        uuid toko_id FK
        text nomor_tiket
        text alasan
        timestamptz kedaluwarsa_pada
        timestamptz dibuat_pada
    }
    pengguna {
        uuid id PK
        text nama
        text no_wa UK
        boolean admin_platform
        timestamptz dibuat_pada
    }
    webhook_event {
        text penyedia PK
        text event_id PK
        timestamptz diterima_pada
    }
```

`produk.satuan` adalah satuan dasar; database membuat dan mengganti nama baris `produk_satuan` dasarnya. `produk.kategori` (teks) adalah kolom lama sebelum CR-01.

`stok_mutasi` append-only; `produk_stok` hanya berubah lewat trigger darinya.

Barang pengganti adalah baris `item_pesanan` baru; pembeli menjawabnya lewat fungsi `jawab_pengganti`. Katalog publik menanyakan ketersediaan lewat `ketersediaan_produk` (ya/tidak, tanpa angka).

**Tembakau:** produk di kategori tembakau otomatis ditandai dan penandanya tidak bisa dimatikan. Database menyembunyikannya dari publik, menolak baris pesanan selain dari kasir, dan hanya mengizinkan satuan `bungkus`, `slop`, `dus`. **Terima otomatis** dijalankan fungsi `terima_otomatis_pesanan`.

**Kuota pesanan:** saat pembeli memesan, `toko_bisa_terima_pesanan` hanya menjawab ya/tidak (tanpa membuka langganan atau jumlah pesanan). Dihitung per bulan di zona waktu toko; pesanan batal dan penjualan kasir tidak dihitung. Fungsi mengunci per toko sampai transaksi selesai, jadi harus dipanggil dalam transaksi yang sama dengan penyimpanan pesanan.

`webhook_event` berdiri sendiri (kunci idempotensi webhook). `audit_log.objek_id` sengaja tanpa FK.

**Pekerja dan absensi (migrasi 0062):** `pekerja` (satu baris per orang yang bekerja di lapak, boleh tanpa akun; `user_id` opsional dan unik per lapak; `hari_kerja` hari ISO 1-7; `aktif`) dan `absensi` (satu baris per pekerja per `tanggal`, status `hadir`/`izin`/`sakit`/`alpa`/`libur`, `jam_masuk`/`jam_pulang`, `sumber` `pemilik`/`mandiri`). FK gabungan `(pekerja_id, toko_id)`. Keduanya tanpa DELETE.

## Siapa boleh melihat apa (Row-Level Security)

| Tabel | Publik / pembeli | Staf toko | Pemilik | Admin platform | Koordinator |
|---|---|---|---|---|---|
| toko, produk, harga_harian | baca (toko aktif; tanpa produk tembakau) | baca, ubah produk & harga | + ubah toko | baca toko | seperti publik |
| kategori, produk_satuan | baca (toko aktif; kategori tembakau tersembunyi) | baca, tambah, ubah | = | seperti publik | seperti publik |
| produk_stok, stok_mutasi | - | baca, catat mutasi, atur stok minimum (saldo tidak bisa diedit) | = | - | - |
| item_pesanan_modal | - | baca, tambah | = | - | - |
| pesanan, item_pesanan, riwayat_pesanan | pesanan sendiri (link rahasia / akun) | baca, ubah | = | hanya via akses_support (baca pesanan) | - |
| pembayaran | milik pesanannya | baca, tulis | = | akses_support | - |
| pengeluaran, kas | - | baca, tulis | = | akses_support | - |
| piutang | bon miliknya | baca, tulis | = | akses_support | - |
| rekening_toko | - | - | baca, ubah | akses_support | - |
| anggota_toko | keanggotaan sendiri | baca | + kelola | baca | - |
| langganan / tagihan | - | baca langganan | + tagihan | baca; ubah `langganan` (paket, siklus, uji coba, akhir periode) dengan tiket dan alasan, tercatat di audit_log (W-07d, migrasi 0011); `tagihan` hanya baca | - |
| pekerja, absensi (migrasi 0062) | - | hanya miliknya sendiri: pekerja yang terhubung ke akunnya dan harinya; boleh mencatat Masuk sendiri dan mengisi Pulang sendiri (dijaga trigger `absensi_jaga`) | baca dan tulis semua pekerja dan hari tokonya (tanpa DELETE: pekerja dinonaktifkan) | - | - |
| audit_log | - | - | baca milik tokonya | baca | - |
| pengaturan_platform | baca | baca | baca | + ubah (tercatat di audit_log) | seperti publik |

"Staf toko" dan "Pemilik" selalu berarti: baris itu milik toko pada request **dan** pengguna terdaftar di toko tersebut. Izin yang lebih halus (mis. `kas.lihat_laporan`) ditegakkan di API lewat `hasPermission`.

Koordinator pasar belum punya akses khusus; layar "Pedagang saya" (fase 4) akan memakai fungsi yang hanya mengembalikan status dan aktivitas.

**Penggajian (migrasi 0063):** `aturan_gaji` (riwayat gaji per pekerja: `jenis` harian, mingguan, bulanan, bagi_hasil; `nominal` rupiah atau `persen_bp` basis poin; `izin_dibayar`, `sakit_dibayar`; berlaku dari `berlaku_dari`), `kasbon` (`jumlah`, `sisa` yang hanya berubah lewat slip), `slip_gaji` (angka beku saat dibayar; status `dibayar` atau `dibatalkan`; satu `dibayar` per pekerja per `periode_awal`; `pengeluaran_id` bila total > 0) dan `slip_gaji_baris` (rincian). Kategori pengeluaran `gaji`. RLS: pemilik penuh; pekerja berakun hanya membaca slip dibayar miliknya. Tanpa DELETE; trigger menjaga slip dan kasbon.

**Bahan baku dan resep (migrasi 0065):** `produk.bahan_baku` (wajib `lacak_stok`, tidak boleh tembakau; tidak dihitung dalam batas produk aktif) dan `resep_item` (menu `produk_id` memakai `jumlah` bahan `bahan_id` per 1 satuan dasar menu; FK gabungan ke `produk`, RLS staf toko, boleh diganti dan dihapus karena data kerja). Indeks `mutasi_sekali_per_item` kini per `(item_pesanan_id, produk_id)`: satu baris menu boleh mengeluarkan beberapa bahan, tidak pernah dua kali untuk bahan yang sama.

**Ringkasan stok menipis lewat WA (migrasi 0066):** `toko.ringkasan_stok_wa` (sakelar pemilik, bawaan mati) dan `toko.ringkasan_stok_terkirim` (hari toko terakhir yang dicoba; hanya fungsi `tandai_ringkasan_stok` milik worker yang menulisnya). Fungsi `stok_menipis_perlu_dikabari` menyaring toko yang jatuh tempo dan menyusun isi pesan; keduanya hanya bisa dijalankan peran worker.

**Tutup shift kasir (migrasi 0067):** `pengeluaran.kanal` (`tunai` bawaan, atau `non_tunai` untuk transfer atau QRIS; pengeluaran lama tetap `tunai`) dan tabel `shift_kasir` (`toko_id`, `kasir_id`, `dibuka_pada`, `ditutup_pada`, `ditutup_oleh`, `modal_awal`, `tunai_sistem`, `tunai_fisik`, `selisih`, `ringkasan_nontunai` jsonb `{qris, transfer, bon}`, `catatan`, `status` `buka` atau `tutup`, `idempotency_key`). Satu shift `buka` per lapak (indeks unik parsial), shift yang sudah `tutup` tidak bisa diubah dan tidak ada yang dihapus (trigger), selisih harus punya catatan, RLS staf toko dan akses support (baca), peran aplikasi hanya `SELECT`, `INSERT`, dan `UPDATE` kolom penutupan.

**Transfer stok antar lapak (migrasi 0068):** `transfer_stok` (`induk_toko_id` lapak utama grup, `dari_toko_id`, `ke_toko_id`, `nomor` urut per grup, `catatan`, `status` `selesai` atau `dibatalkan`, `dibuat_oleh`, `dibatalkan_pada/oleh`, `alasan_batal`, `idempotency_key`; CHECK asal ≠ tujuan, UNIQUE `(dari_toko_id, idempotency_key)`) dan `transfer_stok_item` (`transfer_id`, `dari/ke_toko_id`, `dari/ke_produk_id` dengan FK gabungan ke `produk (id, toko_id)`, `jumlah` > 0, `nilai_hpp` bigint). Kolom baru `stok_mutasi.transfer_id`. Catatan transfer hanya boleh diubah satu kali (jadi `dibatalkan`) dan tidak pernah dihapus (trigger); itemnya tidak berubah. RLS: peran aplikasi hanya `SELECT`, hanya untuk pemilik grup (`app_is_owner(induk_toko_id)`). Tulis hanya lewat fungsi SECURITY DEFINER `buat_transfer_stok` dan `batalkan_transfer_stok`, yang memeriksa pemanggil adalah `pemilik` kedua lapak, satu grup, kedua lapak aktif, satuan dasar sama, stok dilacak, tembakau sama, stok asal cukup; mengunci baris stok berurutan; memindahkan HPP rata-rata tertimbang (dibulatkan setengah naik) dari asal ke tujuan; menulis `stok_mutasi` keluar dan masuk serta `audit_log`. Buku kas tidak disentuh. Pembatalan hanya bila stok di tujuan masih cukup.
