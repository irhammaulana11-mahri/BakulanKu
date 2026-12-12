# Ringkasan Perubahan UI: Keamanan Pesanan, Tambahan Pesanan, dan Cari Pesanan

Branch: `feature/order-safety-ui`  
Peran: `BK-FE` (Frontend)  
Tanggal: 12 Desember 2026

## Ruang lingkup

Penataan ulang tampilan layar baru pada `apps/web` agar selaras dengan sistem desain di `apps/web/src/app/globals.css` dan `docs/UI-UX-REMEDIATION-PLAN.md`, tanpa mengubah perilaku, endpoint, `apps/api`, `packages/*`, atau spec e2e.

## Daftar perubahan per berkas

1. **`apps/web/src/components/buyer/confirm-phone.tsx`**
   - Menata kartu konfirmasi nomor dengan ikon `ShieldCheck` di dalam kotak `bg-primary-soft text-primary-strong`, hierarki judul dan penjelasan yang jelas, tombol `size="lg"` (`>= 48px`), serta kotak petunjuk khusus `bg-surface` saat `#c=` belum tersedia.
   - Mempertahankan `aria-label="Konfirmasi pesanan"`, teks `"batal sendiri dalam 60 menit"`, dan teks tombol `"Ya, ini pesanan saya"`.

2. **`apps/web/src/components/buyer/order-status-view.tsx`**
   - Merapikan blok `Tambahan pesanan` (`aria-label="Tambahan pesanan"`): header dengan ikon `ShoppingBag` dan garis pemisah, kotak informasi `order.parent` (`Ini tambahan untuk pesanan ...`), daftar `order.addOns` lengkap dengan badge status (`ORDER_STATUS_LABELS`) dan nominal `tabular-nums`, serta tombol `Tambah barang` memakai `<Button asChild variant="outline">` (`min-h-12`).

3. **`apps/web/src/components/buyer/cart-sheet.tsx`**
   - Menambahkan konteks visual mode tambahan (`addTo`) pada subjudul drawer, banner pengingat `Tambahan untuk pesanan {addTo.code}` di atas daftar keranjang, dan penyesuaian teks informasi di bawah daftar agar tidak menyebut langkah pengisian data pemesan.
   - Memperjelas status `done` ketika `!createdOrder.order.phoneConfirmed` dengan kotak terpisah `Satu langkah lagi: konfirmasi nomor Anda` agar pembeli langsung melihat instruksi membuka WhatsApp dan menekan `"Ya, ini pesanan saya"`.

4. **`apps/web/src/app/lacak/find-orders.tsx`**
   - Menata ulang kartu `Lupa kode pesanan?` dengan header berikon, indikator 3 langkah (`1. Nomor WA`, `2. Kode 6 angka`, `3. Daftar pesanan`), pengamanan input nomor dan kode 6 angka, keadaan kosong memakai `StatusBlock`, daftar pesanan dengan badge status, tombol `Buka` (`min-h-12`), tombol `Cari dengan nomor lain` / `Ganti nomor`, serta `FormError` yang jelas.

5. **`apps/web/src/components/merchant/orders/order-detail.tsx`**
   - Merapikan kotak `Menunggu pembeli` (`aria-label="Nomor belum dikonfirmasi"`): mengganti token non-standar `border-warning/40` menjadi `border-primary/40 bg-primary-soft/35`, menambahkan ikon `Clock`, serta mempertahankan teks `"Pesanan belum bisa diterima"` dan `<BlockNumberButton>`.
   - Menambahkan kartu `Pesanan Tambahan` (`aria-label="Tambahan pesanan"`) di panel kanan untuk menampilkan `Tambahan untuk {order.parent.code}` (dengan tautan ke pesanan induk) dan daftar `order.addOns` (dengan badge status, nominal, dan tautan ke masing-masing pesanan tambahan).

6. **`apps/web/src/components/merchant/orders/order-board.tsx`**
   - Menampilkan informasi pesanan tambahan dari `order.parent` (`Tambahan untuk BK-xxx`) dan `order.addOns` (`{n} tambahan`) pada kartu mobile (`OrderCard`), baris tabel desktop (`OrderRow`), serta daftar tautan di `PreviewDrawer`.
   - `apps/web/src/lib/orders/board.ts` tetap mempertahankan chip `Belum dikonfirmasi pembeli` (`tone: 'warning'`).

7. **`apps/web/src/components/merchant/orders/cancel-sheet.tsx`**
   - Menambahkan kotak centang visual dengan ikon `Check` dan ring fokus keyboard pada opsi `Pembeli tidak datang mengambil`, serta tombol `Kembali` di footer berdampingan dengan `Ya, batalkan pesanan`.

8. **`apps/web/src/components/merchant/orders/block-number-button.tsx`**
   - Menyeragamkan tampilan galat memakai `FormError` dan mempertahankan label tombol `"Blokir nomor ini"` dan `"Nomor sudah diblokir"`.

9. **`apps/web/src/components/merchant/settings/blocked-numbers.tsx`**
   - Menyeragamkan input nomor dengan `PhoneField`, tombol `Blokir nomor` responsif, keadaan kosong dengan kotak `border-dashed bg-surface/60`, serta tombol buka blokir `size="icon"` (`48×48px`) dengan `aria-label` yang sama.

## Pemeriksaan aturan desain & produk

- **Token & warna**: seluruh komponen memakai token semantik dari `apps/web/src/app/globals.css` (`bg-card`, `bg-surface`, `bg-primary-soft`, `text-primary-strong`, `text-foreground`, `text-muted-foreground`, `border-border`, `bg-success-soft`, `text-success-strong`). Tidak ada kode warna hex di komponen.
- **Kontras & target sentuh**: teks di atas latar krem/lembut memakai `text-foreground` / `text-primary-strong` / `text-muted-foreground`; seluruh tombol dan tautan aksi memakai `Button` (`min-h-12` / `size-12`, `>= 48px`).
- **Bahasa & klaim (Aturan 16)**: seluruh teks memakai Bahasa Indonesia sehari-hari dengan sapaan `"Anda"`, tanpa klaim fitur yang belum tersedia atau transaksi offline.
- **Pemeriksaan otomatis (`pnpm check` / e2e)**: belum dijalankan oleh agen karena mode kerja hanya baca/tulis berkas; diserahkan kepada integrator/PO untuk verifikasi `pnpm --filter @bakulanku/web lint`, `typecheck`, `build`, dan e2e.
