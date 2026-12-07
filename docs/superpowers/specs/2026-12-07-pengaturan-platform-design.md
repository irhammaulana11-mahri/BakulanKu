# T31: Pengaturan platform (nomor WhatsApp bantuan)

Disetujui product owner pada 7 Desember 2026, termasuk tabel database baru.

## Tujuan

Calon pedagang bisa memilih "Daftar lewat WhatsApp" di `/daftar` (temuan saran no. 6 di `docs/review/T08-T10.md`). Nomor tujuannya diisi admin platform lewat menu Pengaturan tersendiri, tanpa mengubah kode.

## Bukan tujuan

- Pengaturan toko milik pedagang (itu T14).
- Pengaturan sistem lain, template pesan WA, jam layanan.
- Pendaftaran otomatis lewat chat: tombol hanya membuka WhatsApp.

## Pendekatan

- **Tabel database (dipilih):** bisa diubah dari menu, perubahan tercatat.
- Variabel `.env`: lebih sederhana, tetapi perlu deploy ulang dan tidak bisa lewat menu.

## Rancangan

- **Database:** tabel `pengaturan_platform`, tepat satu baris: nomor WA bantuan (boleh kosong), waktu diubah, pengubah. Semua konteks boleh membaca; hanya admin platform boleh mengubah (RLS). Setiap perubahan menulis `audit_log`.
- **API:** satu endpoint publik untuk membaca nomor; endpoint admin untuk membaca dan menyimpan. Input divalidasi dengan skema nomor Indonesia di `packages/shared`; kosong berarti dihapus.
- **Admin:** menu "Verifikasi pedagang" dan "Pengaturan" (`/admin/pengaturan`), satu kolom nomor WhatsApp.
- **`/daftar`:** tombol "Daftar lewat WhatsApp" membuka `wa.me` dengan pesan "Halo, saya mau mendaftarkan lapak di BakulanKu." Tidak tampil bila nomor kosong atau gagal dimuat; form daftar tetap jalan.
- **Bantuan dan Kebijakan Privasi:** nomor yang sama menggantikan tulisan pengganti `supportWhatsApp`; bila kosong, tulisan pengganti tetap tampil.

## Batasan

Aturan `CLAUDE.md` berlaku: teks Bahasa Indonesia, tombol ≥ 48px, tanpa hex di komponen, semua query lewat `withContext`.

## Diserahkan ke pelaksana

Nama endpoint, bentuk kolom, cara halaman statis mengambil nomor, dan letak menu admin.
