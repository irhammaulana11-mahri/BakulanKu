# Review foto produk (11 Des 2026)

Reviewer: Antigravity (`agy`, read-only), branch `feature/product-photo`.

Putusan awal: perlu perbaikan (1 temuan wajib). Setelah perbaikan: siap merge.

| # | Temuan | Tindakan |
|---|---|---|
| 1 (wajib) | "Pasang foto lagi" di halaman ubah barang menaut ke halaman yang sama, jadi tidak berbuat apa-apa. | Di halaman ubah, tombolnya "Coba lagi" dan mengembalikan formulir. Tes e2e ditambahkan. |
| 2 | `.part` tertinggal bila tulis/rename gagal. | `save()` menghapus `.part` lalu melempar ulang galatnya. |
| 3 | `restore.sh` bisa mengubah mode folder foto menjadi 700. | `chmod 750` sesudah `cp -a`. |
| 4 | Cache publik 24 jam menunda pencabutan foto. | `max-age` publik diturunkan ke 1 jam. |

Sudah benar menurut reviewer: pemeriksaan byte dan tipe, tanpa path traversal, header penyajian, izin dan RLS, penguncian baris produk, urutan hapus berkas lama setelah commit, rate limit, `backup.sh`, kompresi di HP.
