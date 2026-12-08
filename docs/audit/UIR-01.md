# UIR-01: tinjauan design system dan nasib `feature/ui-styling-polish`

Status: dokumen saja. Tidak ada kode, token, atau komponen yang diubah. Tanggal: 8 Desember 2026.

## 1. Peta token (`apps/web/src/app/globals.css`)

| Kelompok | Token | Catatan |
|---|---|---|
| Warna dasar | `background`, `foreground`, `card`, `popover`, `muted(-foreground)`, `border`, `input`, `ring` | mengikuti palet krem dan terakota di `CLAUDE.md` |
| Aksen | `primary`, `primary-strong` (terakota gelap), `primary-soft`, `accent(-foreground)`, `secondary` | `primary-strong` untuk **teks** di atas krem (4,29:1 untuk terakota biasa) |
| Status | `success`, `success-soft`, `success-strong`, `destructive`, `chip` | hijau zaitun untuk lunas/sukses |
| Bentuk | `--radius: 0.75rem`; `radius-sm/md/lg` diturunkan | |
| Font | Plus Jakarta Sans | |

Pemeriksaan: tidak ada hex di komponen. Satu-satunya hex di luar `globals.css` adalah `themeColor` di `app/layout.tsx` (diwajibkan oleh API viewport Next.js, nilainya sama dengan terakota). Metrik UIR-00 (265 tangkapan layar, lebar 360 dan 1365) tanpa overflow dan tanpa target di bawah 48px.

## 2. Peta komponen

`components/ui/`: `badge`, `button`, `card`, `form-controls`, `quantity-stepper`, `rupiah-amount`, `select-field`, `sheet`, `status-block`, `text-area-field`, `text-field`.
Komponen bersama: `bottom-nav`, `placeholder`, `error-block`, `feature-gate`, `connection-banner`, `site-footer`. Per area: `buyer/`, `merchant/`, `auth/`, `landing/`, `signup/`, `support/`, `info/`.

Celah yang terlihat: tidak ada komponen tabel/sidebar untuk Admin (kebutuhan W-06) dan tidak ada komponen "daftar dengan aksi" yang dipakai bersama pembeli dan pedagang.

## 3. Isi `feature/ui-styling-polish`

Delapan berkas, kosmetik murni, tanpa perubahan perilaku atau API:

| Berkas | Perubahan | Bentrok dengan |
|---|---|---|
| `components/ui/card.tsx` | bayangan dan sudut Card | **seluruh aplikasi** (komponen dasar) |
| `components/bottom-nav.tsx` + `bottom-nav-link.tsx` (baru) | penanda tab aktif, blur | **W-05** (menu disembunyikan/dikurangi) |
| `app/page.tsx` | hero baru, dua kartu ringkas, ikon dalam kartu | **W-01** (blok Dalam Pengembangan) |
| `buyer/store-front.tsx`, `buyer/product-card.tsx`, `buyer/order-status-view.tsx`, `merchant/orders/order-board.tsx` | ikon, garis waktu, sorotan | tidak bentrok |

Semua kelas memakai token yang sudah ada (`primary-soft`, `success-soft`, `border`), tanpa hex.

## 4. Keputusan yang direkomendasikan

Jangan merge cabangnya apa adanya. Integrasikan per bagian, berurutan:

1. **Setelah W-01 dan W-05 di-merge:** buat PR "polish buyer/merchant view" berisi empat berkas yang tidak bentrok (`store-front`, `product-card`, `order-status-view`, `order-board`). Risiko rendah; wajib e2e pembeli dan pedagang serta pemeriksaan 360px/48px.
2. **`bottom-nav-link` (tab aktif):** terapkan di atas versi W-05. Dengan menu pembeli kosong, hanya menu pedagang yang terdampak.
3. **`app/page.tsx` (hero):** terapkan ulang di atas W-01, tanpa mengubah blok Dalam Pengembangan. Kartu "100 pesanan/bln" dan "Uji coba 30 hari" dicek terhadap `plans.ts` supaya klaim tidak melenceng (aturan 16).
4. **`card.tsx`:** PR desain tersendiri (`components/ui/**` hanya lewat PR desain). Butuh persetujuan PO karena mengubah tampilan seluruh aplikasi.
5. Tidak ada redesign massal. `review/cabang-antigravity` tidak diintegrasikan terpisah (isinya sama dengan t27 ditambah cabang ini).

## 5. Rekomendasi tambahan

- Tambahkan token bayangan (`--shadow-card`) bila PO setuju dengan #4, supaya Card tidak memakai nilai langsung.
- Komponen Admin (W-06) dibuat di `components/admin/` dan tidak menyentuh `components/ui/**` atau `globals.css`.
- Teks sekunder di permukaan kartu tetap `#5A4632` (token `muted-foreground`); jangan memakai `muted-foreground/50` untuk teks.

## 6. Keputusan PO (8 Desember 2026): disetujui

1. Setuju integrasi bertahap seperti §4 (bukan merge utuh)?
2. Setuju perubahan Card (bayangan, sudut lebih besar) sebagai PR desain tersendiri?

Disetujui: (1) integrasi bertahap seperti §4, (2) perubahan Card sebagai PR desain tersendiri. Urutan tetap: W-01 dan W-05 di-merge lebih dulu, baru PR polish.
