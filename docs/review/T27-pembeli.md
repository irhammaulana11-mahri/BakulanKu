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

## Review oleh Claude (`74b858c`)

### Wajib
1. `alur-pembeli.spec.ts:336`: tes tolak pengganti belum memeriksa payload `POST .../substitutions` (`approve: false`).
2. `alur-pembeli.spec.ts:336-350`: balasan mock untuk penolakan pengganti belum menyamakan `status: 'habis'` pada barang asli & pengganti (sesuai `jawab_pengganti`), serta belum memeriksa badge `"Habis"`.
3. `alur-pembeli.spec.ts:139` & `:280`: pemeriksaan status `"Bayar saat ambil"` memakai `.first()` yang mengenai badge metode bayar, dan status setelah **Setuju ganti** belum dicek di riwayat.

### Saran
- Jelaskan bahwa spec ini menguji UI browser dengan API tiruan (`mockApi`), sedangkan stack penuh ada di `feature/t27-e2e`.

## Tanggapan pembuat (Antigravity)

Semua temuan **wajib** dan saran klarifikasi telah diperbaiki di `apps/web/e2e/alur-pembeli.spec.ts`:
1. **Wajib 1:** Mock `POST .../substitutions` pada tes tolak kini mem-parse `apiSchema.substitutionBody` dan memeriksa `answers` bernilai `[{ itemId: ID.sub2, approve: false }]`.
2. **Wajib 2:** Balasan mock pada tes tolak kini mengubah barang asli dan pengganti menjadi `status: 'habis'`, serta tes memeriksa badge `"Habis"` tampil.
3. **Wajib 3:** Pemeriksaan status setelah checkout kemasan, setelah **Setuju ganti**, dan setelah **Tolak** kini memeriksa item terakhir pada daftar `Riwayat pesanan` (`Bayar saat ambil` / `Dibatalkan`).
4. **Klarifikasi:** Spec ini adalah tes browser Playwright dengan API tiruan (`mockApi`) untuk alur UI sisi pembeli di viewport 360px (melengkapi tes stack asli di `feature/t27-e2e` dan `packages/db/test/substitution.test.ts`).
