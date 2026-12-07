# T31 Pengaturan Platform Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Admin platform mengisi nomor WhatsApp bantuan di `/admin/pengaturan`; nomor itu memunculkan "Daftar lewat WhatsApp" di `/daftar` dan mengisi landing, Bantuan, dan Kebijakan Privasi.

**Architecture:** Tabel satu baris `pengaturan_platform` (RLS + trigger audit), tiga endpoint di kontrak, halaman web tetap statis dan mengambil nomor di browser.

**Tech Stack:** Drizzle + migrasi SQL, Fastify + zod, Next.js App Router, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-07-pengaturan-platform-design.md`

## Global Constraints

- Teks pengguna Bahasa Indonesia; kode dan komentar Inggris. Tombol ≥ 48px, tanpa hex, layar 360px.
- Semua query lewat `withContext`. Nomor tidak ditulis ke log.
- Pesan WA persis: `Halo, saya mau mendaftarkan lapak di BakulanKu.`
- Commit tanpa atribusi AI.

## Review Focus

- Admin mengetik `0812-3456 7890` → tersimpan dan tampil `+6281234567890` (Task 2).
- Nomor tidak valid (`021 555 1234`) → 400, nomor lama tidak berubah (Task 2).
- Nomor gagal dimuat → form daftar tetap jalan, tanpa tombol WA (Task 3).
- Nomor dikosongkan → `null`, tombol hilang (Task 2, 3).
- Sesi habis saat menyimpan → layar "Silakan masuk dulu" (Task 4).

---

### Task 1: Tabel `pengaturan_platform`

**Files:** Modify `packages/db/src/schema.ts`; Create `packages/db/migrations/0007_pengaturan_platform.sql` (`pnpm db:generate --name pengaturan_platform`, lalu tambah SQL keamanan); Test `packages/db/test/platform-settings.test.ts`

**Interfaces — Produces:** `platformSettings` = tabel `pengaturan_platform`: `id: boolean` (PK, default true, check `id`), `supportPhone` → `no_wa_bantuan text` (null; check `~ '^\+628[0-9]{7,12}$'`), `updatedAt` → `diubah_pada timestamptz not null default now()`, `updatedBy` → `diubah_oleh uuid` FK `pengguna`.

SQL tambahan: `INSERT` satu baris; `GRANT SELECT` dan `GRANT UPDATE (no_wa_bantuan, diubah_pada, diubah_oleh)` ke `bakulanku_app` (tanpa INSERT/DELETE); RLS: baca `USING (true)`, ubah `USING (app_is_admin()) WITH CHECK (app_is_admin() AND diubah_oleh = app_user_id())`; trigger `AFTER UPDATE` bila nomor berubah menulis `audit_log` (`aksi='platform.nomor_bantuan_diubah'`, `kategori='pengaturan'`, `peran_pelaku='admin_platform'`, `objek_tipe='pengaturan_platform'`, `detail={sebelum,sesudah}`).

- [ ] Tes dulu: konteks `{}` melihat satu baris bernomor null; update oleh non-admin (pemilik toko, anonim) mengubah 0 baris; insert dan delete oleh role aplikasi ditolak; update admin berhasil dan menambah tepat satu `audit_log`; menyimpan nomor yang sama tidak menambah audit; `'021555'` ditolak oleh check.
- [ ] Jalankan, pastikan gagal: `pnpm --filter @bakulanku/db test platform-settings`
- [ ] Implementasi, jalankan `pnpm --filter @bakulanku/db test` (termasuk `rls.test.ts`) sampai lulus.
- [ ] Commit `feat(db): platform settings table for the support number (T31)`

### Task 2: Kontrak dan API

**Files:** Modify `packages/shared/src/api.ts`, `apps/api/src/routes/contract.ts`, `apps/api/src/app.ts`, `apps/web/src/lib/api/endpoints.ts`, `docs/openapi.json`, `docs/api.md` (`pnpm openapi`); Create `apps/api/src/routes/platform-settings.ts`; Test `apps/api/test/platform-settings.test.ts`

**Interfaces — Produces:**
- `supportContact = z.object({ phone: z.string().nullable() })`
- `platformSettings = z.object({ supportPhone: z.string().nullable(), updatedAt: dateTime })`
- `platformSettingsBody = z.strictObject({ supportPhone: phoneSchema.nullable() })`
- `GET /v1/support-contact` (public) → `supportContact`; `GET`/`PUT /v1/admin/settings` (admin) → `platformSettings`
- Endpoint web: `getSupportContact`, `getPlatformSettings`, `savePlatformSettings`
- `platformSettingsHandlers(deps: { db: Database; now: () => Date }): Record<string, Handler>`

- [ ] Tes dulu: publik tanpa sesi → `{phone:null}`; admin PUT `{supportPhone:'0812-3456 7890'}` → 200 `+6281234567890`, lalu publik membaca nomor itu; PUT `'021 555 1234'` → 400 dan nomor tetap; PUT `null` → publik `null`; GET/PUT admin oleh anonim → 401, pemilik/karyawan → 403; PUT dengan `Origin` asing → 403; jawaban publik hanya berkunci `phone`.
- [ ] Jalankan, pastikan gagal: `pnpm --filter @bakulanku/api test platform-settings`
- [ ] Implementasi, `pnpm openapi`, `pnpm --filter @bakulanku/api test` dan `pnpm --filter @bakulanku/web test api-endpoints` lulus.
- [ ] Commit `feat(api): read and set the support WhatsApp number (T31)`

### Task 3: Nomor di halaman publik

**Files:** Create `apps/web/src/components/support/support-contact.tsx`; Modify `apps/web/src/lib/info.ts`, `app/daftar/page.tsx`, `app/page.tsx`, `content/help.tsx`, `content/privacy.tsx`, `content/facts.ts` (komentar: nomor diisi di `/admin/pengaturan`, nilai tetap null); Test `apps/web/test/info.test.ts`, `apps/web/test/info-content.test.ts`, `apps/web/e2e/support-contact.spec.ts`

**Interfaces — Produces:** `whatsAppUrl(number: string | null, text?: string): string | null`; komponen `SignUpByWhatsApp({ className? })`, `SupportChatButton()`, `SupportPhone()`. Ketiganya memakai satu hook `useSupportPhone(): string | null` (gagal → null). Tanpa nomor: tombol daftar tidak tampil; Bantuan dan Privasi tetap menampilkan `<Fact name="supportWhatsApp" />`.

- [ ] Tes dulu: `whatsAppUrl('081234567890', 'Halo, saya')` → `https://wa.me/6281234567890?text=Halo%2C%20saya`; e2e: `/daftar` dan `/` menampilkan link "Daftar lewat WhatsApp" ber-`href` dengan pesan persis; `{phone:null}` dan jawaban 500 → tidak ada link, form daftar tetap tampil; `/bantuan` menampilkan "Chat bantuan di WhatsApp"; `/kebijakan-privasi` menampilkan `+6281234567890`; `checkScreen(page)` di `/daftar`.
- [ ] Jalankan, pastikan gagal.
- [ ] Implementasi; tes unit web dan e2e lulus (build dulu).
- [ ] Commit `feat(web): sign up and ask for help over WhatsApp (T31)`

### Task 4: Menu Pengaturan admin

**Files:** Modify `app/(admin)/admin/admin-screen.tsx`, `lib/login.ts` hanya bila perlu; Create `app/(admin)/admin/pengaturan/page.tsx`, `app/(admin)/admin/settings-form.tsx`; Test `apps/web/e2e/admin-settings.spec.ts`

**Interfaces:** `AdminScreen({ section }: { section: 'registrations' | 'settings' })`; menu dua link "Verifikasi pedagang" (`/admin`) dan "Pengaturan" (`/admin/pengaturan`) dengan `aria-current`; link masuk memakai `next` halaman yang sedang dibuka. `SettingsForm({ onSignedOut }: { onSignedOut: () => void })`: `PhoneField` "Nomor WhatsApp bantuan", tombol "Simpan", kosong → `null`, pesan sukses "Tersimpan.".

- [ ] Tes dulu: menu berpindah ke Pengaturan; nomor tersimpan tampil di kolom; menyimpan mengirim `+62…`; kosong mengirim `{supportPhone:null}`; nomor salah menampilkan "Nomor WhatsApp tidak valid" tanpa memanggil API; PUT 401 → "Silakan masuk dulu"; bukan admin tidak melihat kolom; `checkScreen(page)`.
- [ ] Jalankan, pastikan gagal.
- [ ] Implementasi; `e2e/admin.spec.ts` tetap lulus.
- [ ] Commit `feat(web): admin settings menu (T31)`

### Task 5: Catatan dan cek akhir

**Files:** Create `docs/review/T31.md`; Modify `docs/handoff.md`, `docs/erd.md`, `docs/review/T08-T10.md` (saran no. 6 dijawab oleh T31)

- [ ] `pnpm check` dan `pnpm --filter @bakulanku/web test:e2e` lulus.
- [ ] Commit `docs(T31): review summary and handoff`
