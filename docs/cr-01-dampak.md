# CR-01: barang kelontong — analisis dampak

Keputusan di bagian 0 sudah disetujui. Acuan: PRD v0.3 (`docs/BakulanKu-Rencana-Project.md`) §3, §3a, "Fitur per paket", §10, §11. Basis kode: commit fondasi `63e13b4`. Belum ada kode yang diubah.

**Ukuran dampak: besar.** Menyentuh skema, state machine, hampir semua endpoint produk dan pesanan, dan menambah satu jenis buku yang tidak bisa diedit (stok). Waktunya tepat karena belum ada handler API maupun data produksi.

## 0. Keputusan (disetujui product owner, 7 Des 2026)

| # | Pertanyaan | Keputusan |
|---|---|---|
| 1 | PRD §13 menaruh kasir, katalog induk, multi-satuan & grosir, kulakan/HPP, dan opname di **fase 3**. Apakah CR-01 memajukannya? | Tidak. Fase 1: 3 jenis produk, stok dasar, konfirmasi pintar, blokir rokok, **plus** skema & logika satuan/grosir (murah sekarang, mahal bila disusul). Sisanya fase 3. |
| 2 | PRD §3a: barang **satuan/ikat** perlu konfirmasi "hanya jika habis". CR-01: hanya pesanan **semua kemasan** yang boleh langsung Terima. Mana yang berlaku? | Ikut CR-01 (lebih hati-hati). |
| 3 | Arti **"boleh diganti merek lain"**: persetujuan di muka, atau hanya izin menawarkan? | Hanya izin menawarkan; tiap pengganti tetap harus disetujui. Tanpa izin, pedagang hanya bisa menandai habis. |
| 4 | **HPP** diminta di `item_pesanan`. Pembeli bisa membaca barisnya sendiri, dan RLS tidak bisa menyembunyikan kolom. | HPP disimpan di tabel samping `item_pesanan_modal` (1:1, khusus staf). Tetap tersimpan per item saat transaksi. |
| 5 | Stok opname mulai paket Pedagang. Bagaimana **Pemula** memperbaiki stok yang salah, padahal barang kemasan wajib dilacak? | Pemula boleh koreksi stok **satu produk**; opname banyak produk sekaligus dan peringatan stok menipis mulai Pedagang. |
| 6 | Catatan stok habis, tapi barangnya ada dan sedang diserahkan. Transaksi ditolak? | Tidak ditolak. Stok boleh minus, ditandai agar diopname. Stok hanya membatasi tombol **Terima**. |
| 7 | CR-01: tidak ada satuan "batang" untuk rokok. Daftar larangan mudah diakali ("btg", "ketengan", "biji"). | Pakai daftar yang **diizinkan** untuk produk tembakau: `bungkus`, `slop`, `dus`. "Batang" tetap boleh untuk barang lain (mis. serai). |

## 1. Perubahan skema

Semua lewat migrasi **baru** (`0002` dan seterusnya). `0000` dan `0001` tidak disentuh; policy dan fungsi lama diganti dengan `DROP/CREATE` di migrasi baru.

### Tabel baru

| Tabel | Isi utama | Akses | Fase |
|---|---|---|---|
| `kategori` | `toko_id`, nama, urutan, `tembakau` (tidak bisa dimatikan pedagang) | publik baca (kecuali tembakau), staf tulis | 1 |
| `produk_satuan` | `produk_id`, `toko_id`, nama, `isi` DECIMAL(12,3), `harga`, `harga_grosir`, `min_grosir`, `dasar`, aktif | ikut visibilitas produk | 1 |
| `produk_stok` | `produk_id`, `stok` DECIMAL(12,3), `stok_minimum`, `nilai_stok` BIGINT | **staf saja** | 1 |
| `stok_mutasi` | jenis (masuk, keluar, penyesuaian, rusak), jumlah bertanda, nilai modal, rujukan item pesanan/kulakan, alasan, `opname_id` | staf; append-only | 1 |
| `item_pesanan_modal` | `item_pesanan_id`, `hpp` BIGINT (kosong = belum diketahui) | **staf saja** | 1 |
| `katalog_induk` | nama, merek, ukuran, barcode unik, foto, `tembakau` | staf baca, admin tulis | 3 |
| `pemasok` | nama, no WA | staf | 3 |
| `pembelian` | pemasok, tanggal, total, rujukan `pengeluaran` | staf; koreksi lewat pembalik | 3 |
| `item_pembelian` | produk, satuan, isi, jumlah, harga beli, kedaluwarsa | staf | 3 |

`stok` dan `nilai_stok` sengaja **tidak** diletakkan di `produk`, karena `produk` bisa dibaca publik dan modal pedagang akan ikut terbuka. `stok` hanya diubah oleh trigger dari `stok_mutasi`; aplikasi tidak punya hak UPDATE.

**HPP rata-rata tertimbang tanpa pecahan rupiah:** simpan `nilai_stok` (total modal persediaan) dan `stok`. HPP satu baris = `nilai_stok × jumlah ÷ stok`, dibulatkan ke rupiah. Rata-rata per satuan tidak pernah disimpan sebagai angka desimal. Saat stok ≤ 0, dipakai modal kulakan terakhir.

**Stok dicadangkan** tidak disimpan. Dihitung dari item pada pesanan berstatus `menunggu_bayar`, `bayar_saat_ambil`, `disiapkan`, `siap_diambil`. Pembatalan otomatis melepas cadangan, dan tidak ada angka kedua yang bisa melenceng.

### Tabel yang berubah

| Tabel | Perubahan |
|---|---|
| `produk` | + `jenis` (timbang/satuan/kemasan), `kategori_id`, `barcode` (unik per toko), `tembakau`, `lacak_stok` (wajib untuk kemasan), `katalog_id` (fase 3). `satuan` menjadi **satuan dasar**, tipe enum → teks. `kategori` (teks) tidak lagi wajib, dihapus belakangan |
| `item_pesanan` | + `produk_satuan_id`, `isi_dasar` (salinan konversi saat transaksi), `boleh_diganti`, `menggantikan_item_id`, `persetujuan` (menunggu/disetujui/ditolak). `satuan` enum → teks |
| `toko` | + `terima_otomatis` (default mati) |
| `harga_harian` | struktur tetap; hanya untuk satuan dasar produk timbang dan satuan |

Pengganti menjadi **baris baru** yang menunjuk baris asli, sehingga permintaan pembeli tidak tertimpa.

**Sumber harga (satu aturan):** satuan dasar produk timbang/satuan → `harga_harian`. Semua satuan lain dan semua barang kemasan → `produk_satuan.harga`.

**Grosir:** berlaku bila jumlah pada satu baris ≥ `min_grosir` dalam satuan itu, dan hanya bila lebih murah dari harga normal hari itu. Tidak digabung antar satuan atau baris. Untuk barang timbang, dinilai dari berat **final**.

**Pembulatan:** saat ini `lineTotal` membulatkan ke Rp100 bila satuannya `kg`. Diubah: bergantung pada apakah baris itu **ditimbang** (produk timbang, dijual per satuan dasar). "Beras 5 kg" kemasan tidak dibulatkan.

## 2. State machine pesanan

Status tidak bertambah. Yang bertambah jalurnya.

| Transisi | Pelaku | Syarat |
|---|---|---|
| `baru` → `bayar_saat_ambil` / `menunggu_bayar` (**baru**) | pedagang (tombol Terima), sistem (terima otomatis) | semua item kemasan **dan** stok tersedia cukup |
| `baru` → `konfirmasi_harga` | pedagang | ada barang timbang/satuan atau stok kurang |
| `konfirmasi_harga` → `bayar_saat_ambil` | sistem | tidak ada pengganti yang menunggu jawaban |
| `konfirmasi_harga` → `bayar_saat_ambil` | pembeli | setelah menjawab semua pengganti |
| `konfirmasi_harga` → `dibatalkan` | + sistem (**baru**) | semua barang habis/ditolak |

- Tabel transisi saja tidak cukup; ditambah fungsi `canAcceptDirectly(items, stok)` di `packages/shared`.
- "Stok cukup" menjumlahkan semua baris produk yang sama dalam satuan dasar, dikurangi cadangan pesanan lain. Baris `produk_stok` dikunci berurutan agar dua Terima bersamaan tidak sama-sama lolos.
- Total final saat Terima = harga yang tersimpan saat pesanan dibuat.
- Pengganti ditolak → baris dianggap habis, total dihitung ulang, pembeli masih bisa membatalkan seluruh pesanan. Pembeli tidak menjawab → pedagang bisa menarik tawaran (jadi habis) lalu lanjut.
- Pembeli tidak punya hak UPDATE, jadi jawaban pengganti lewat fungsi database `jawab_pengganti` yang menghitung ulang total dan mengubah status dalam satu transaksi.
- Ini mengubah asumsi lama (`docs/pertanyaan.md` no. 1): pesanan **berpengganti** kini menunggu pembeli.

### Transaksi tunggal saat selesai / kasir

`kunci pesanan → pembayaran → kas → stok_mutasi keluar + HPP per item → status selesai`. Gagal di langkah mana pun = semuanya batal. Indeks unik per item mencegah stok terpotong dua kali bila dikirim ulang.

## 3. API

Handler belum ada (semua 501), jadi perubahan bentuk tidak merusak klien mana pun.

### Berubah

| Endpoint | Perubahan |
|---|---|
| `GET /v1/stores/{slug}/products` | + jenis, kategori, daftar satuan & harga grosir, tersedia ya/tidak (**tanpa angka stok**); tembakau tidak ikut |
| `POST /v1/stores/{slug}/orders` | item: + `unitId`, `allowSubstitute`; produk tembakau ditolak |
| `GET /v1/orders/{orderId}` | + pengganti dan status persetujuannya |
| `GET .../merchant/.../orders[/{id}]` | + `canAcceptDirectly`, info stok per baris |
| `POST .../orders/{orderId}/confirm-price` | pengganti memakai `unitId`; hasilnya bisa tetap menunggu pembeli |
| `POST .../pickups` | bentuk tetap; kini juga memotong stok |
| `POST`, `PATCH`, `GET .../products` | jenis, kategori, satuan dasar, daftar satuan, barcode, stok awal, stok minimum |
| `GET`, `PUT .../daily-prices` | hanya produk timbang/satuan |

### Baru

| Endpoint | Izin / paket | Fase |
|---|---|---|
| `POST /v1/merchant/stores/{storeId}/orders/{orderId}/accept` | `pesanan.proses` | 1 |
| `POST /v1/orders/{orderId}/substitutions` | link pesanan / login | 1 |
| `GET`, `POST`, `PATCH .../categories` | `produk.ubah` untuk tulis | 1 |
| `GET .../products/{productId}/stock-movements` | `stok.lihat` | 1 |
| `POST .../stock-adjustments` (satu produk) | `stok.opname` | 1 |
| `PATCH .../settings` (terima otomatis; bagian T14) | `toko.pengaturan` | 1 |
| `GET /v1/catalog?barcode=&q=`, CRUD admin | staf / admin | 3 |
| `.../suppliers`, `.../purchases` (+ batalkan) | `produk.ubah` + `pengeluaran.catat`; paket Pedagang | 3 |
| `POST .../stock-opname`, `GET .../low-stock` | `stok.opname`; paket Pedagang | 3 |
| `POST .../pos-sales` (kasir; belum ada di kontrak) | `kasir.transaksi` | 3 |
| Laporan untung per produk & nilai stok | `kas.lihat_laporan` | 3 |

**Tambahan saat menulis kontrak (C08):** `POST .../orders/{orderId}/items/{itemId}/withdraw-substitute` (menarik tawaran, §2 mensyaratkannya); `GET .../settings`; `stock-adjustments` menerima `masuk` dan `rusak` selain hitung ulang, karena kulakan baru ada di fase 3.

**Izin baru:** `stok.lihat` (bawaan karyawan) dan `stok.opname` (khusus pemilik, diaudit, karena merupakan koreksi). HPP hanya tampil untuk `kas.lihat_laporan`.

**`canUse` baru:** `multi_unit`, `wholesale_price`, `purchasing` (kulakan, pemasok, HPP), `stock_opname`, `low_stock_alert` — mulai Pedagang. Batas produk aktif: Pemula 100, lainnya tak terbatas.

**Turun paket** (default): data tidak dihapus; satuan tambahan dan harga grosir berhenti dipakai; produk di atas 100 tetap ada, hanya tidak bisa menambah.

## 4. Rokok / tembakau

Kategori bisa diubah pedagang, jadi nama kategori tidak bisa dijadikan penjaga.

1. `produk.tembakau` diisi otomatis dari kategori tembakau atau katalog induk. Sekali aktif, trigger menolak mematikannya.
2. Policy publik `produk`, `produk_satuan`, `harga_harian` menyembunyikannya.
3. API pesanan online menolaknya.
4. Trigger `item_pesanan` menolak produk tembakau bila sumber pesanan bukan `kasir` (termasuk pesanan WA yang diketik staf, dan pengganti).
5. Pembeli wajib mengirim `produk_id`. **Celah yang ada sekarang:** policy fondasi masih mengizinkan baris pesanan publik tanpa `produk_id` (nama bebas). API tidak menerima bentuk itu, tapi akan saya tutup di database.
6. Satuan tembakau dibatasi daftar yang diizinkan (pertanyaan 7).

**Sisa risiko:** pedagang bisa mendaftarkan rokok sebagai "Lainnya" dengan nama samaran. Ini hanya bisa ditangani lewat syarat layanan dan pemeriksaan admin. Selama kasir belum ada (fase 3), rokok **tidak bisa dijual sama sekali** lewat BakulanKu. Kewajiban batas umur 21 tahun di kasir perlu pengingat di layar; tafsir hukumnya sebaiknya ditinjau orang yang paham.

## 5. Layar terdampak

| Layar (mockup) | Perubahan | Fase |
|---|---|---|
| Pembeli: Halaman toko | filter kategori, pilih satuan, harga grosir, habis | 1 |
| Pembeli: Keranjang | izin ganti per barang, satuan | 1 |
| Pembeli: Status | setujui/tolak pengganti | 1 |
| Pedagang: Papan pesanan | tombol **Terima** vs Konfirmasi | 1 |
| Pedagang: Konfirmasi harga | stok kurang, tawarkan pengganti | 1 |
| Pedagang: Harga harian → Produk & stok | jenis, kategori, satuan, stok | 1 |
| Pedagang: Onboarding 5 produk | pilih jenis dan stok awal | 1 |
| Pedagang: Pengaturan toko | terima otomatis | 1 |
| Landing page | tabel fitur per paket diperbarui | 1 |
| Pedagang: Kasir | scan barcode, satuan, grosir | 3 |
| Pedagang: Laporan untung rugi | HPP, untung per produk, nilai stok | 3 |
| Baru: kulakan & pemasok, stok opname, riwayat mutasi; admin: katalog induk | | 3 |

PRD §14 menyatakan **layar kelontong belum ada mockup**. Layar fase 1 (pengganti, pemilih satuan, stok) sebaiknya dibuatkan mockup sebelum tugas web dikerjakan.

"Belanja rutin" dan daftar belanja tersimpan (PRD §3a) tidak disebut di CR-01, jadi **tidak** masuk rencana ini.

## 6. Tes

### Tes lama yang berubah

| File | Perubahan |
|---|---|
| `packages/shared/test/order-status.test.ts` | daftar transisi sah bertambah (Terima, batal oleh sistem) |
| `packages/shared/test/money-quantity.test.ts` | `lineTotal` berubah tanda tangan (ditimbang vs tidak); satuan bukan lagi daftar tetap |
| `packages/shared/test/plans.test.ts` | fitur baru; bentuk `limitsFor` bertambah batas produk |
| `packages/shared/test/permissions.test.ts` | `stok.lihat`, `stok.opname` |
| `packages/db/test/fixtures.ts`, `rls.test.ts` | produk butuh jenis & kategori; tabel baru masuk daftar isolasi; `stok_mutasi` masuk daftar append-only; persetujuan pendaftaran juga membuat kategori |
| `apps/api/test/contract.test.ts` | cakupan endpoint; contoh payload pesanan; `docs/openapi.json` & `api.md` dibuat ulang |

### Tes wajib baru

| Permintaanmu | Yang diuji | Tugas |
|---|---|---|
| Konversi satuan | renceng 10, dus 40, sak 25 kg; pecahan yang tidak sah ditolak; hasil tidak muat 3 desimal ditolak | C01 |
| Harga grosir | tepat di batas, di bawah batas, grosir lebih mahal dari harga hari ini | C01 |
| Stok cukup vs kurang | termasuk dua satuan produk sama, cadangan pesanan lain, dua Terima bersamaan | C03, C13 |
| Pengganti disetujui vs ditolak | total, status, pembeli lain tidak bisa menjawab | C06, C14 |
| Gagal di tengah transaksi | galat disuntikkan setelah kas dan setelah stok; tidak ada baris tersisa, status tetap | C15 |
| Rokok ditolak | endpoint pesanan online 4xx; katalog publik kosong dari tembakau; sisipan langsung ke DB ditolak | C07, C12 |

Tambahan: **tes migrasi** — terapkan `0000`+`0001`, isi data lama, terapkan migrasi baru, periksa jenis, satuan dasar, kategori, dan total pesanan lama.

## 7. Migrasi data dan risiko

### Urutan backfill (dalam satu migrasi)

1. Tambah kolom baru **boleh kosong**.
2. `satuan` (produk, item_pesanan): `ALTER COLUMN ... TYPE text`. Menambah nilai enum tidak bisa dipakai karena Drizzle menjalankan semua migrasi tertunda dalam satu transaksi, dan nilai enum baru tidak boleh dipakai di transaksi yang sama.
3. `jenis`: satuan `kg` → `timbang`, lainnya → `satuan`.
4. Buat kategori bawaan untuk tiap toko; teks `kategori` lama dipetakan, yang tidak cocok dibuat sebagai kategori baru. Produk lama yang nama atau kategorinya mengandung "rokok" masuk kategori Rokok dan dicantumkan dalam hasil migrasi untuk kamu periksa.
5. Tiap produk mendapat satu `produk_satuan` dasar (`isi` 1, `harga` kosong karena memakai harga harian).
6. `item_pesanan` lama: `isi_dasar` 1.
7. Baru kemudian `NOT NULL` dan constraint.

Kolom lama tidak dihapus di CR ini, sehingga kode lama masih bisa **membaca** data. Kode lama tidak bisa menambah produk, karena `jenis` wajib diisi. Saat ini satu-satunya data adalah data contoh dev.

### Risiko

| Risiko | Penanganan |
|---|---|
| Pesanan iseng menahan stok (terutama terima otomatis) | Terima otomatis mati secara bawaan; batas pesanan per nomor/IP; tampilkan pesanan tertahan lama |
| Pembeli tidak datang, stok tetap tercadang | Pemilik membatalkan; pengingat otomatis dipertimbangkan setelah uji coba |
| Stok di sistem melenceng dari rak (jualan tanpa dicatat) | Stok tidak pernah menolak penyerahan barang; koreksi mudah; uji di lapak sebelum diandalkan |
| Belanja kulakan terhitung dua kali (kulakan + catat pengeluaran manual) | Pengeluaran dari kulakan terkunci ke pembeliannya; layar pengeluaran mengarahkan ke kulakan |
| Untung rugi salah karena kulakan dikurangkan dua kali | Laporan: penjualan − HPP − pengeluaran **selain** kulakan; untuk toko tanpa HPP tetap memakai kas. Diputuskan sebelum fase 3 |
| Isi satuan diubah setelah ada penjualan | `isi_dasar` disalin ke item, riwayat tidak berubah |
| Beban input pedagang kelontong (ratusan barang) tanpa katalog induk di fase 1 | Uji coba fase 1 dengan pedagang berbarang sedikit, atau majukan C19 |
| MVP membesar | Lihat pertanyaan 1; ada 18 tugas CR-01 di fase 1 (sebagian menggantikan tugas lama) |
