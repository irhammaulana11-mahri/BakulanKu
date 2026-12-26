# Audit Lanjutan Delta BakulanKu — 26 Desember 2026

> **Catatan:** laporan ini mengaudit cabang lama `4894af3`, dan kedua temuannya sudah diperbaiki di `main`. Baca [CATATAN-KOREKSI.md](./CATATAN-KOREKSI.md) lebih dulu.

## Ringkasan

- Repository: `/media/data/PROJECT/BakulanKu`
- Branch: `feat/umkm-laundry`
- HEAD: `4894af3cde5910fe75aaac50684bfa45b5600178` (`4894af3`)
- Waktu audit: 26 Desember 2026, Asia/Jakarta
- Working tree: bersih sebelum laporan dibuat; `CLAUDE.md` dan `AGENTS.md` identik.
- Remote yang tersedia: `origin/main`; HEAD memiliki 7 commit yang tidak ada di `origin/main`, sedangkan `origin/main` memiliki 37 commit yang tidak ada di HEAD. Audit ini hanya berlaku untuk HEAD tersebut.

Audit ini adalah delta audit read-only terhadap perubahan setelah baseline 15 Desember 2026. Fokus utama: fitur laundry, laporan barang terlaris, shift kasir, transfer stok, pekerja/penggajian, resep/bahan baku, penghapusan koordinator, migrasi 0062–0070, serta rekonsiliasi temuan lama.

## Temuan baru

| Prioritas | ID | Area | Ringkasan |
|---|---|---|---|
| P1 | DA-BE-001 | Backend/API | Error database non-`Refused` pada agregasi barang terlaris tertelan oleh `return null` yang membuat `throw error` tidak pernah tercapai. |
| P1 | DA-BE-002 | Backend/API/Laundry | `pickupAt` dapat tetap memakai estimasi lama setelah item bill ditambah/dibatalkan atau produk pesanan diganti dengan durasi lebih panjang. |

Temuan ini bukan duplikasi temuan lama. Rincian, bukti, dan kriteria penerimaan ada di [BACKEND-FINDINGS.md](./BACKEND-FINDINGS.md).

## Kesimpulan audit

Dua temuan baru perlu diperbaiki dan diuji sebelum fitur terkait dianggap siap. Gerbang lokal tidak menghasilkan verdict penuh karena sandbox menolak listener localhost dalam suite WhatsApp. Bukti staging, restore terbaru untuk commit ini, pentest independen, uji perangkat Android murah, dan persetujuan Product Owner tetap bukan bagian yang dapat dinyatakan selesai dari audit ini.

Laporan terkait:

- [Register temuan lama](./PREVIOUS-FINDINGS-REGISTER.md)
- [Temuan backend](./BACKEND-FINDINGS.md)
- [Temuan frontend](./FRONTEND-FINDINGS.md)
- [Temuan database](./DATABASE-FINDINGS.md)
- [Temuan keamanan](./SECURITY-FINDINGS.md)
- [Status dokumentasi](./DOCUMENTATION-STATUS.md)
- [Backlog perbaikan](./REMEDIATION-BACKLOG.md)
- [Tes dan bukti](./TEST-AND-EVIDENCE.md)

Audit ini tidak menyatakan sistem aman, siap produksi, atau siap pilot.
