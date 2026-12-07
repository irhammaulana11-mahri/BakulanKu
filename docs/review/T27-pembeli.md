# Review T27 (Sisi Pembeli): Tes end-to-end Playwright alur pembeli (kemasan & pengganti)

- **Branch:** `feature/t27-e2e-pembeli`
- **Pembuat:** Antigravity (`agy`)
- **Reviewer:** Claude Code (`claude`)

## Ringkasan perubahan

Tidak ada file aplikasi atau file bersama yang diubah; seluruh perubahan berupa skenario E2E baru di sisi pembeli (`apps/web/e2e/alur-pembeli.spec.ts`).

1. **Alur kemasan lengkap** (`packaged-only journey: multi-unit wholesale -> direct accept -> ready for pickup -> completed`):
   - Memilih barang kemasan satuan `renceng` (3 renceng → harga grosir aktif), reload halaman (keranjang bertahan), checkout tanpa login → diterima langsung (`bayar_saat_ambil`).
   - Klik **Lihat status pesanan** → `/pesanan/<orderId>#t=<token>` (token hanya di fragment `#t=` dan header `X-Order-Token`).
   - Memperbarui status ke `Siap diambil` (kode ambil 4 digit tampil), lalu `Selesai` (kode ambil disembunyikan, timeline 5 langkah lengkap).
2. **Alur timbang + pengganti** (`weighed + substitute journey: allow substitute -> merchant offers replacement -> buyer approves -> ready for pickup`):
   - Memilih cabai `¼ kg` dan kopi `1 renceng`, mengaktifkan izin **"Boleh diganti merek lain"** hanya untuk kopi, checkout → `baru`.
   - Setelah konfirmasi harga & tawaran pengganti (`Kopi ABC Susu`), pembeli melihat label **"Total kalau pengganti disetujui"**, menekan **Setuju ganti** → status lanjut ke `Bayar saat ambil` dengan label **"Total final"**, lalu `Siap diambil`.
3. **Alur tolak pengganti terakhir** (`rejecting the only substitute cancels the order automatically`):
   - Pembeli menolak satu-satunya tawaran pengganti → pesanan otomatis berstatus `Dibatalkan` dan tombol **Batalkan pesanan** tidak lagi tampil.

## Cara mengetes

```bash
TEST_DATABASE_URL="postgres://postgres:postgres@localhost:5433/postgres" \
TEST_REDIS_URL="redis://localhost:6379" \
pnpm check

pnpm --filter @bakulanku/web test:e2e e2e/alur-pembeli.spec.ts e2e/toko-publik.spec.ts e2e/pesanan-status.spec.ts
```

## Hasil pemeriksaan

- `pnpm check` (`TURBO_CONCURRENCY=2`): **Lulus** (17/17 tugas Turbo: `check:agents`, `eslint --max-warnings 0`, `typecheck`, semua tes di 7 paket, dan `build`).
- `pnpm --filter @bakulanku/web test:e2e e2e/alur-pembeli.spec.ts e2e/toko-publik.spec.ts e2e/pesanan-status.spec.ts`: **Lulus** (13/13 tes di viewport 360px, semua target ≥ 48px, 0 pelanggaran axe-core).

## Hal yang ingin dicek reviewer

1. Cakupan alur pembeli (kemasan grosir terima langsung, timbang + izin ganti + setujui pengganti, dan tolak pengganti hingga batal otomatis) sudah sesuai dengan `docs/plan.md` dan `docs/cr-01-dampak.md`.
2. Tidak ada overlap dengan bagian pedagang/kas pada T27 yang dikerjakan Claude Code.
