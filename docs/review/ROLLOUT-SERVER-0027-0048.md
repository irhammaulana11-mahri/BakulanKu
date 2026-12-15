# Rilis ke staging/produksi: migrasi 0027–0048

Disetujui PO (15 Des 2026). Agen tidak punya akses ke server (aturan 8), jadi langkah ini dijalankan oleh pemilik server. Urutan di bawah memakai `deploy/update.sh`, yang sudah membuat cadangan sebelum migrasi.

## 1. Sebelum mulai (hanya baca)

1. Cadangan terakhir yang berhasil ada dan baru (`ls -lt /srv/data/backups | head`).
2. Cek nama toko kembar, karena migrasi 0044 berhenti bila ada. Jalankan lewat `psql` sebagai role migrasi:

```sql
SELECT lower(regexp_replace(btrim(nama), '\s+', ' ', 'g')) AS nama, count(*) AS jumlah, array_agg(id) AS id_toko
FROM toko
GROUP BY 1 HAVING count(*) > 1;
```

Bila ada baris: ubah nama salah satu toko lewat admin atau `UPDATE toko SET nama = ... WHERE id = ...`, lalu ulangi sampai kosong.

3. Pastikan `git log origin/main` di server berisi `de0a3a0` atau lebih baru.

## 2. Rilis

```bash
sudo git -C /var/www/bakulanku/src pull --ff-only
sudo /var/www/bakulanku/src/deploy/update.sh
```

`update.sh` menjalankan: cadangan jenis `sebelum_migrasi`, migrasi 0027–0048, membangun rilis, memasang unit systemd baru (`bakulanku-backup-request.service/.timer`), menyalakan timernya, dan me-restart `bakulanku-api`, `bakulanku-web`, `bakulanku-worker`. Restart worker sudah termasuk.

## 3. Sesudah rilis

- `sudo /var/www/bakulanku/src/deploy/check.sh` lulus.
- `systemctl list-timers | grep bakulanku-backup` menunjukkan timer permintaan cadangan (tiap menit) dan timer cadangan harian.
- Masuk admin, buka **Pencadangan**: ada baris `sebelum_migrasi` berstatus berhasil. Tekan "Cadangkan sekarang": dalam sekitar semenit berubah ke berhasil.
- Buka landing dan Bantuan: harga paket mengikuti setelan admin (bila belum diisi tampil "Harga belum diumumkan"). Isi harga di `/admin/pengaturan` bila perlu.
- Buka `/bantuan`, `/syarat`, `/privasi`: tidak ada tanda draf.

## 4. Bila gagal

Migrasi berhenti di tengah: baca pesan galatnya (0044 menyebut nama kembar). Pulihkan dari cadangan `sebelum_migrasi` dengan `deploy/restore.sh` (lihat bagian "Kalau ada masalah" di `deploy/README.md`) hanya bila data sudah rusak; migrasi yang gagal berjalan dalam transaksi per berkas.
