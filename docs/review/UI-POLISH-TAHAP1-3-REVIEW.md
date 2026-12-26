# Review Lintas Agen: UI Polish Tahap 1–3

Branch: `feat/ui-polish-tahap1` (3 commit: `801c03f`, `e188550`, `2fcf9f0`)
Tanggal review: 27 Desember 2026
Pembuat: Antigravity (`BK-FE`) · Reviewer: Claude Code (read-only)
Acuan: `docs/review/UI-POLISH-TAHAP1-3.md`

## Verdict

**Belum boleh digabung.** Ada 2 temuan penting dan 3 konflik merge. Perbaikan dikerjakan pembuat branch (satu tugas, satu implementer), lalu rebase ke `main`, jalankan gerbang lokal, dan minta review ulang.

Cakupan review: membaca diff dan simulasi merge (`git merge-tree`). Tes, build, dan e2e **tidak** dijalankan ulang; klaim di dokumen pembuat belum diverifikasi reviewer.

## Yang sudah baik

- Perubahan hanya di `apps/web` dan satu dokumen. Tidak ada API, kontrak, skema, atau auth.
- Tidak ada hex di komponen; token (`chip`, `foreground`, `background`) ada di `globals.css`.
- Target ketuk baru memakai `min-h-12` atau `size-12`. Teks tab aktif putih di atas terakota sekitar 4,85:1.
- Teks baru memakai sapaan "Anda".

## Temuan penting

1. **Stepper pesanan menyesatkan pembeli** (`components/buyer/order-status-view.tsx`).
   `menunggu_bayar` dan `bayar_saat_ambil` dipetakan ke tahap "Disiapkan – Tahap saat ini". Menurut `packages/shared/src/order-status.ts`, kedua status itu berarti pedagang belum mulai menyiapkan; untuk bayar di muka, pesanan baru disiapkan setelah bukti bayar diterima. Pembeli diberi tahu barang sedang disiapkan padahal belum (aturan 16: klaim jujur).
   Saran: kedua status tetap di tahap "Pesanan Masuk" dengan keterangan "Menunggu pembayaran" atau "Menunggu pedagang". Tambahkan tes untuk pemetaan status ke tahap.
2. **Label "WIB" tertulis tetap** (`components/merchant/team/my-attendance.tsx`).
   Jam memakai `data.timeZone` milik lapak, tetapi labelnya selalu `WIB`. Lapak WITA/WIT mendapat label salah.
   Saran: ambil singkatan dari `Intl.DateTimeFormat` dengan `timeZoneName: 'short'`, atau hapus label.
3. **Tiga konflik merge** karena branch berangkat sebelum pemecahan layar:
   - `app/page.tsx` → pindahkan perubahan hero ke `components/landing/landing-hero.tsx`.
   - `merchant/dashboard/dashboard-screen.tsx` → jadikan Quick Actions komponen sendiri (mis. `dashboard-quick-actions.tsx`).
   - `merchant/stock-report/stock-report-screen.tsx` → pindahkan tombol hapus pencarian (`pr-12`, `size-12`) ke `stock-report-toolbar.tsx`.

## Catatan kecil

- `products/product-list-filters.tsx`: kategori kini punya dropdown **dan** rail underline. Pilih satu, atau rail hanya di HP. Rail memakai `role="tab"` tanpa `tabpanel`; `role="radiogroup"` seperti di Kasir lebih tepat.
- Strip Quick Actions dashboard mengulang tautan panel akses cepat. "Harga Hari Ini" dan "Cek Pesanan" tidak dibatasi izin; karyawan tanpa izin melihat tombol yang berujung halaman ditolak (API tetap menegakkan).
- Kartu pesanan dibatalkan memakai teks tetap "Pesanan dibatalkan dan tidak dilanjutkan."; periksa bahwa tidak dobel dengan alasan pembatalan.
- Hero landing: empat pil kategori tampil seperti tab dan "Kelontong" menyala, sehingga terbaca sebagai pilihan yang bisa diklik padahal hiasan. Beri gaya seragam atau jadikan jelas non-interaktif.
- Stepper: tambahkan `aria-current="step"` pada tahap aktif; hindari IIFE di dalam JSX.
- `admin/tabs.tsx` dipakai di papan pesanan, pembelian, dan admin; periksa tampilan di semua pemakainya, bukan hanya layar yang disebut di dokumen.

## Langkah berikutnya

1. Pembuat memperbaiki temuan 1–2 dan catatan yang disetujui PO.
2. Rebase ke `main` terbaru, selesaikan 3 konflik ke berkas hasil pecahan.
3. `scripts/check-local.sh --record` lulus; catat hasilnya.
4. Review ulang oleh Claude Code, lalu gabung atas persetujuan PO.
