# Ringkasan Implementasi: Backup Terjadwal & Verifikasi UI (`feature/backup-ui-pengaturan`)

## Perubahan yang Dilakukan

1. **Helper format, status, dan validasi (`apps/web/src/components/admin/backup-format.ts`)**:
   - Menambahkan tipe dari kontrak beku (`BackupSummary`, `BackupVerification`, `BackupSettings`, `BackupSettingsBody`).
   - Menambahkan label dan tone status verifikasi (`VERIFICATION_STATUS_LABELS`, `VERIFICATION_STATUS_TONES`).
   - Menambahkan helper `hasRunningVerification`, `canVerifyBackup`, `schedulerWarningMessage`, `formatScheduleTimes`, `formatRetentionSummary`, `settingsToDraft`, `isSettingsDirty`, dan `validateBackupSettings` (memvalidasi terhadap `apiSchema.backupSettingsBody` dengan pesan error Bahasa Indonesia).

2. **Panel pengaturan jadwal & batas simpan (`apps/web/src/components/admin/backup-settings-card.tsx`)**:
   - Memuat dan menyimpan pengaturan lewat `getAdminBackupSettings` dan `saveAdminBackupSettings`.
   - Kontrol saklar `SwitchField` untuk mengaktifkan/mematikan jadwal otomatis, daftar 1–6 jam WIB (`input type="time"`, tombol tambah & hapus >= 48px), serta 4 kolom batas simpan (`keepAllDays`, `keepDailyDays`, `keepWeeklyDays`, `keepLatest`) lengkap dengan penjelasan akibat dalam bahasa sehari-hari dan ringkasan aturan langsung.
   - Menangani keadaan memuat, gagal muat + coba lagi, validasi sisi klien sesuai `backupSettingsBody`, pesan galat API (`FormError`), pemberitahuan berhasil, tombol `Reset` & `Simpan Pengaturan`, serta kehilangan akses admin (`isAccessLost`).

3. **Panel utama pencadangan (`apps/web/src/components/admin/backup-panel.tsx`)**:
   - Kartu ringkasan dari `summary`: **Ukuran Tersimpan** (`storedBytes`), **Backup Terakhir**, **Jadwal Berikutnya** (`nextRunAt` + `scheduleEnabled`), dan **Disk Bebas & Database** (`diskFreeBytes`, `databaseSizeBytes`).
   - Peringatan `role="alert"` saat `summary.schedulerAlive` bernilai `false` (menampilkan waktu lapor terakhir bila ada).
   - Kartu informasi **Backup Otomatis & Lokasi Server** mengganti teks jadwal dan retensi tetap menjadi dinamis dari pengaturan (`times`, `enabled`, `keep*`), tanpa klaim fitur pemulihan/unduh/unggah.
   - Riwayat pencadangan (tabel desktop & kartu mobile): menandai baris `fileRemoved` dengan lencana `Berkas sudah dihapus`, menampilkan status `verification` (`Menunggu periksa`, `Sedang diperiksa`, `Lolos`, `Gagal periksa`, waktu cek, catatan), serta tombol **Periksa** (>= 48px) hanya pada baris yang berkasnya masih ada (`status === 'berhasil' && !fileRemoved && fileName !== null`).
   - Polling otomatis setiap 10 detik saat ada cadangan atau verifikasi berstatus `diminta`/`berjalan`, berhenti saat tab tersembunyi (`visibilitychange`) atau selesai; menangani `409` dari `verifyAdminBackup` dengan menampilkan pesan API apa adanya.

4. **Tes unit & E2E**:
   - `apps/web/test/backup-format.test.ts`: menambah tes unit untuk status verifikasi, `canVerifyBackup`, `schedulerWarningMessage`, `formatScheduleTimes`, `formatRetentionSummary`, `isSettingsDirty`, dan `validateBackupSettings`.
   - `apps/web/e2e/admin-pencadangan.spec.ts`: memperbarui fixture `GET /v1/admin/backups/settings` dan menambahkan skenario e2e untuk ringkasan `summary`, peringatan `schedulerAlive: false`, tanda `fileRemoved`, validasi & simpan pengaturan (termasuk galat API), tombol **Periksa** + polling verifikasi + penanganan `409`.

## Cara Mengetes (untuk dijalankan Claude Code)

```bash
pnpm --filter @bakulanku/web test test/backup-format.test.ts
pnpm --filter @bakulanku/web typecheck
npx eslint apps/web/src/components/admin/backup-format.ts apps/web/src/components/admin/backup-settings-card.tsx apps/web/src/components/admin/backup-panel.tsx apps/web/test/backup-format.test.ts apps/web/e2e/admin-pencadangan.spec.ts --max-warnings 0
pnpm --filter @bakulanku/web build
pnpm --filter @bakulanku/web test:e2e -- e2e/admin-pencadangan.spec.ts
```

## Status Pemeriksaan

- Perintah shell tidak dijalankan pada sesi ini (sesuai batasan tugas: tes dijalankan oleh Claude Code).
- Kontrak beku (`packages/shared`, `apps/api`, `packages/db`, `docs/openapi.json`, `deploy/`) tidak diubah.

## Review oleh Claude Code (17 Des 2026)

- Sesuai kontrak beku dan perilaku `backup-scheduled.sh`/`rotate-backups.sh`; tidak ada perubahan di API, skema, atau deploy; tidak ada klaim pemulihan/unduh/unggah.
- **Wajib (sudah diperbaiki):** e2e gagal typecheck (`historyItems[0]` tanpa `!`) dan dua skenario gagal karena pemilih teks ambigu (`Harian` dan lainnya).
- Kecil (belum diubah): tombol "Segarkan" memuat ulang pengaturan juga, sehingga isian yang belum disimpan ikut hilang.
- Terverifikasi: lint, typecheck, unit test web, build, `admin-pencadangan.spec.ts` 9/9.
