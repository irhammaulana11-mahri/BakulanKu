/** Admin database backups screen (/admin/pencadangan): summary, settings, verification, polling, and 409. */
import { expect, test, type Page } from '@playwright/test';
import { apiSchema } from '@bakulanku/shared';
import { SCREENSHOTS, checkA11y, pageWidth, targetSizes } from './checks';
import { mockApi, ok, refused, uuid, type Responder } from './mock-api';

test.use({ serviceWorkers: 'block' });

const admin = { id: uuid(1), name: 'Admin', phone: '+6281200000001', isPlatformAdmin: true };
const summary = {
  generatedAt: '2026-12-15T01:00:00.000Z',
  timezone: 'Asia/Jakarta' as const,
  stores: { total: 5, active: 5, inactive: 0, byPlan: { pemula: 3, pedagang: 1, juragan: 1 }, trialsEndingIn7Days: 0 },
  registrations: { waiting: 0, waitingForCode: 0, oldestWaitingAt: null, decidedToday: { approved: 0, rejected: 0 }, receivedToday: 0 },
  users: { total: 10 },
  audit: { refusedToday: 0 },
  whatsapp: { state: 'ok' as const, since: null, sentToday: 2, failedToday: 0 },
  dailyActivity: [],
};

const backupSummary = {
  scheduleEnabled: true,
  nextRunAt: '2026-12-15T04:30:00.000Z',
  storedBytes: 3_145_728,
  diskFreeBytes: 120_000_000_000,
  databaseSizeBytes: 40_000_000,
  schedulerSeenAt: '2026-12-15T00:59:30.000Z',
  schedulerAlive: true,
};

const defaultSettings = {
  enabled: true,
  times: ['01:30', '11:30', '18:30'],
  keepAllDays: 3,
  keepDailyDays: 17,
  keepWeeklyDays: 73,
  keepLatest: 2,
  changedAt: '2026-12-14T00:00:00.000Z',
};

const base = {
  'GET /v1/me': (() => ok(apiSchema.meResponse, { user: admin, stores: [] })) as Responder,
  'GET /v1/admin/totp': (() => ok(apiSchema.totpState, { verified: true })) as Responder,
  'GET /v1/admin/summary': (() => ok(apiSchema.adminSummary, summary)) as Responder,
  'GET /v1/admin/plan-requests': (() => ok(apiSchema.adminPlanRequestList, { pending: 0, items: [] })) as Responder,
  'GET /v1/admin/backups/settings': (() => ok(apiSchema.backupSettings, defaultSettings)) as Responder,
};

const historyItems = [
  {
    id: uuid(10),
    kind: 'harian' as const,
    status: 'berhasil' as const,
    requestedAt: '2026-12-14T20:00:00.000Z',
    startedAt: '2026-12-14T20:00:05.000Z',
    finishedAt: '2026-12-14T20:00:45.000Z',
    sizeBytes: 2_621_440,
    fileName: 'bakulanku-20261214-200000.dump',
    error: null,
    fileRemoved: false,
    verification: {
      status: 'lolos' as const,
      checkedAt: '2026-12-14T20:05:00.000Z',
      note: 'Checksum dan isi dump cocok.',
    },
  },
  {
    id: uuid(11),
    kind: 'manual' as const,
    status: 'gagal' as const,
    requestedAt: '2026-12-14T10:00:00.000Z',
    startedAt: '2026-12-14T10:00:05.000Z',
    finishedAt: '2026-12-14T10:00:12.000Z',
    sizeBytes: null,
    fileName: null,
    error: 'pg_dump gagal: ruang disk penuh',
    fileRemoved: false,
    verification: null,
  },
  {
    id: uuid(12),
    kind: 'sebelum_migrasi' as const,
    status: 'berhasil' as const,
    requestedAt: '2026-12-13T15:00:00.000Z',
    startedAt: '2026-12-13T15:00:02.000Z',
    finishedAt: '2026-12-13T15:00:35.000Z',
    sizeBytes: 524_288,
    fileName: 'bakulanku-pre-0044.dump',
    error: null,
    fileRemoved: true,
    verification: null,
  },
];

async function layout(page: Page, width: number) {
  expect(await pageWidth(page)).toBeLessThanOrEqual(width);
  expect((await targetSizes(page, 'main')).filter((s) => s.height < 48 || s.width < 48)).toEqual([]);
  await checkA11y(page);
}

for (const size of [{ width: 360, height: 740 }, { width: 1365, height: 800 }] as const) {
  const wide = size.width >= 1024;
  test.describe(`${size.width}px`, () => {
    test.use({ viewport: size });

    test('displays backup summary, settings, history with fileRemoved/verification, and passes layout/a11y', async ({ page }) => {
      await mockApi(page, {
        ...base,
        'GET /v1/admin/backups': (() => ok(apiSchema.databaseBackupList, {
          items: historyItems,
          lastSuccessAt: '2026-12-14T20:00:45.000Z',
          stale: false,
          summary: backupSummary,
        })) as Responder,
      });

      await page.goto('/admin/pencadangan');
      await expect(page.getByRole('heading', { level: 1, name: 'Pencadangan Database' })).toBeVisible();

      const summaryRegion = page.getByRole('region', { name: 'Ringkasan pencadangan' });
      await expect(summaryRegion.getByText('Ukuran Tersimpan')).toBeVisible();
      await expect(summaryRegion.getByText('3,0 MB')).toBeVisible();
      await expect(summaryRegion.getByText('Backup Terakhir')).toBeVisible();
      await expect(summaryRegion.getByText('Jadwal Berikutnya')).toBeVisible();
      await expect(summaryRegion.getByText('Pukul 11.30 WIB')).toBeVisible();
      await expect(summaryRegion.getByText('Disk Bebas & Database')).toBeVisible();
      await expect(summaryRegion.getByText('111,76 GB')).toBeVisible();
      await expect(summaryRegion.getByText('Ukuran DB: 38,1 MB')).toBeVisible();

      // Honest note without any download/restore/upload claim.
      await expect(page.getByText('/srv/data/bakulanku/backup/db')).toBeVisible();
      await expect(page.getByText('3× setiap hari')).toBeVisible();
      await expect(page.getByText('01.30, 11.30, 18.30 WIB').first()).toBeVisible();
      await expect(page.locator('main').getByRole('button', { name: /unduh|pulihkan|unggah/i })).toHaveCount(0);
      await expect(page.locator('main').getByRole('link', { name: /unduh|pulihkan|unggah/i })).toHaveCount(0);

      // History items, verification status, and fileRemoved marker.
      await expect(page.getByText('Harian', { exact: true })).toBeVisible();
      await expect(page.getByText('Atas permintaan', { exact: true })).toBeVisible();
      await expect(page.getByText('Sebelum pembaruan', { exact: true })).toBeVisible();
      await expect(page.getByText('bakulanku-20261214-200000.dump')).toBeVisible();
      await expect(page.getByText('Lolos', { exact: true })).toBeVisible();
      await expect(page.getByText('Checksum dan isi dump cocok.')).toBeVisible();
      await expect(page.getByText('Berkas sudah dihapus')).toBeVisible();
      await expect(page.getByText('pg_dump gagal: ruang disk penuh')).toBeVisible();

      // "Periksa" is only for a backup that exists and was not checked yet. This file already passed, so there is none.
      await expect(page.getByRole('button', { name: /Periksa cadangan/i })).toHaveCount(0);

      if (wide) {
        await expect(page.getByRole('link', { name: 'Pencadangan', exact: true })).toHaveAttribute('href', '/admin/pencadangan');
        await expect(page.getByRole('table', { name: 'Riwayat pencadangan database' })).toBeVisible();
        await expect(page.getByRole('columnheader')).toHaveText([
          'Waktu', 'Jenis', 'Berkas', 'Ukuran', 'Status', 'Verifikasi', 'Keterangan', 'Aksi',
        ]);
      } else {
        await expect(page.getByRole('table')).toHaveCount(0);
      }

      await layout(page, size.width);
      await page.screenshot({ path: `${SCREENSHOTS}/admin-pencadangan-${size.width}.png`, fullPage: true });
    });
  });
}

test('shows stale warning and schedulerAlive false warning', async ({ page }) => {
  await mockApi(page, {
    ...base,
    'GET /v1/admin/backups': (() => ok(apiSchema.databaseBackupList, {
      items: historyItems,
      lastSuccessAt: '2026-12-12T01:00:00.000Z',
      stale: true,
      summary: { ...backupSummary, schedulerAlive: false },
    })) as Responder,
  });

  await page.goto('/admin/pencadangan');
  const alerts = page.locator('main').getByRole('alert');
  await expect(alerts.nth(0)).toContainText('Penjadwal backup otomatis di server belum merespons lebih dari 5 menit. Periksa server.');
  await expect(alerts.nth(1)).toContainText('Belum ada cadangan berhasil dalam 36 jam terakhir. Periksa server.');
});

test('shows empty state and never-backed-up warning when lastSuccessAt is null', async ({ page }) => {
  await mockApi(page, {
    ...base,
    'GET /v1/admin/backups': (() => ok(apiSchema.databaseBackupList, {
      items: [],
      lastSuccessAt: null,
      stale: true,
      summary: backupSummary,
    })) as Responder,
  });

  await page.goto('/admin/pencadangan');
  await expect(page.locator('main').getByRole('alert')).toContainText('Belum pernah ada cadangan');
  await expect(page.getByText('Belum ada riwayat', { exact: true })).toBeVisible();
});

test('validates, saves backup settings, and shows API error when save fails', async ({ page }) => {
  let currentSettings = { ...defaultSettings };
  let failNextPut = true;

  await mockApi(page, {
    ...base,
    'GET /v1/admin/backups': (() => ok(apiSchema.databaseBackupList, {
      items: historyItems,
      lastSuccessAt: '2026-12-14T20:00:45.000Z',
      stale: false,
      summary: { ...backupSummary, scheduleEnabled: currentSettings.enabled },
    })) as Responder,
    'GET /v1/admin/backups/settings': (() => ok(apiSchema.backupSettings, currentSettings)) as Responder,
    'PUT /v1/admin/backups/settings': ((req) => {
      if (failNextPut) {
        failNextPut = false;
        return refused(400, 'input_tidak_valid', 'Pengaturan ditolak oleh server.');
      }
      const body = req.postDataJSON() as typeof defaultSettings;
      currentSettings = { ...body, changedAt: '2026-12-15T02:00:00.000Z' };
      return ok(apiSchema.backupSettings, currentSettings);
    }) as Responder,
  });

  await page.goto('/admin/pencadangan');
  await page.getByRole('button', { name: 'Pengaturan', exact: true }).click();
  const dialog = page.getByRole('dialog');

  // Client validation: keepDailyDays <= keepAllDays
  const keepAllInput = page.getByLabel('Simpan semua cadangan (hari)');
  const keepDailyInput = page.getByLabel('Simpan 1 per hari sampai hari ke-');
  await keepAllInput.fill('10');
  await keepDailyInput.fill('10');
  await page.getByRole('button', { name: 'Simpan Pengaturan' }).click();
  await expect(page.getByText('Batas simpan satu per hari harus lebih lama dari batas simpan semua.')).toBeVisible();

  // Fix values, first PUT returns API error
  await keepAllInput.fill('5');
  await keepDailyInput.fill('20');
  await page.getByRole('button', { name: 'Simpan Pengaturan' }).click();
  await expect(dialog.getByRole('alert')).toContainText('Pengaturan ditolak oleh server.');

  // Second PUT succeeds: the dialog closes and the page says so
  await page.getByRole('button', { name: 'Simpan Pengaturan' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText('Pengaturan jadwal dan batas simpan berhasil disimpan.')).toBeVisible();
  await expect(page.getByText('5 hr semua · 20 hr harian · 73 hr mingguan · min. 2 terbaru').first()).toBeVisible();
});

test('verifies a backup, polls while requested/running, and handles 409 conflict', async ({ page }) => {
  await page.clock.install();
  let getCalls = 0;
  const targetItem = { ...historyItems[0]!, verification: null };
  const requestedItem = {
    ...targetItem,
    verification: { status: 'diminta' as const, checkedAt: null, note: null },
  };
  const passedItem = {
    ...targetItem,
    verification: { status: 'lolos' as const, checkedAt: '2026-12-15T01:10:00.000Z', note: 'pg_restore cocok.' },
  };

  let failVerifyWith409 = true;

  await mockApi(page, {
    ...base,
    'GET /v1/admin/backups': (() => {
      getCalls += 1;
      if (getCalls === 1) {
        return ok(apiSchema.databaseBackupList, {
          items: [targetItem],
          lastSuccessAt: '2026-12-14T20:00:45.000Z',
          stale: false,
          summary: backupSummary,
        });
      }
      return ok(apiSchema.databaseBackupList, {
        items: [passedItem],
        lastSuccessAt: '2026-12-14T20:00:45.000Z',
        stale: false,
        summary: backupSummary,
      });
    }) as Responder,
    [`POST /v1/admin/backups/${targetItem.id}/verify`]: (() => {
      if (failVerifyWith409) {
        failVerifyWith409 = false;
        return refused(409, 'verifikasi_berjalan', 'Masih ada pemeriksaan cadangan yang sedang berjalan.');
      }
      return ok(apiSchema.databaseBackup, requestedItem, 202);
    }) as Responder,
  });

  await page.goto('/admin/pencadangan');
  const verifyBtn = page.getByRole('button', { name: `Periksa cadangan ${targetItem.fileName}` });

  // First click returns 409
  await verifyBtn.click();
  await expect(page.locator('main').getByRole('alert')).toContainText('Masih ada pemeriksaan cadangan yang sedang berjalan.');

  // Second click succeeds (202) -> status becomes 'Menunggu periksa' and polling starts
  await verifyBtn.click();
  await expect(page.getByText('Menunggu periksa')).toBeVisible();

  await page.clock.runFor(3_500);
  await expect(page.getByText('Lolos', { exact: true })).toBeVisible();
  await expect(page.getByText('pg_restore cocok.')).toBeVisible();
  expect(getCalls).toBe(2);

  // Polling stops after verification completes
  await page.clock.runFor(20_500);
  expect(getCalls).toBe(2);
});

test('requests manual backup, polls every 3s while running, and stops polling once finished', async ({ page }) => {
  await page.clock.install();
  let getCalls = 0;
  const queuedItem = {
    id: uuid(20),
    kind: 'manual' as const,
    status: 'diminta' as const,
    requestedAt: '2026-12-15T01:05:00.000Z',
    startedAt: null,
    finishedAt: null,
    sizeBytes: null,
    fileName: null,
    error: null,
    fileRemoved: false,
    verification: null,
  };
  const finishedItem = {
    ...queuedItem,
    status: 'berhasil' as const,
    startedAt: '2026-12-15T01:05:05.000Z',
    finishedAt: '2026-12-15T01:05:45.000Z',
    sizeBytes: 3_145_728,
    fileName: 'bakulanku-manual-20261215.dump',
  };

  await mockApi(page, {
    ...base,
    'GET /v1/admin/backups': (() => {
      getCalls += 1;
      if (getCalls === 1) {
        return ok(apiSchema.databaseBackupList, {
          items: historyItems,
          lastSuccessAt: '2026-12-14T20:00:45.000Z',
          stale: false,
          summary: backupSummary,
        });
      }
      return ok(apiSchema.databaseBackupList, {
        items: [finishedItem, ...historyItems],
        lastSuccessAt: finishedItem.finishedAt,
        stale: false,
        summary: backupSummary,
      });
    }) as Responder,
    'POST /v1/admin/backups': (() => ok(apiSchema.databaseBackup, queuedItem, 201)) as Responder,
  });

  await page.goto('/admin/pencadangan');
  const requestBtn = page.getByRole('button', { name: 'Backup Sekarang' });
  await expect(requestBtn).toBeEnabled();

  await requestBtn.click();
  await expect(page.getByRole('alertdialog')).toBeVisible();
  await page.getByRole('button', { name: 'Ya, cadangkan' }).click();

  await expect(page.locator('main').getByRole('status')).toContainText('Menunggu server membuat cadangan baru (sekitar 1 menit).');
  await expect(requestBtn).toBeDisabled();
  await expect(page.getByText('Proses berjalan')).toBeVisible();

  // Advance 3s to trigger the first poll; server answers with 'berhasil'.
  await page.clock.runFor(3_500);
  await expect(page.getByText('bakulanku-manual-20261215.dump')).toBeVisible();
  await expect(requestBtn).toBeEnabled();
  expect(getCalls).toBe(2);

  // Advancing another 20s must not poll again because no backup is running.
  await page.clock.runFor(20_500);
  expect(getCalls).toBe(2);
});

test('shows API 409 error message as-is when a backup is already running', async ({ page }) => {
  await mockApi(page, {
    ...base,
    'GET /v1/admin/backups': (() => ok(apiSchema.databaseBackupList, {
      items: historyItems,
      lastSuccessAt: '2026-12-14T20:00:45.000Z',
      stale: false,
      summary: backupSummary,
    })) as Responder,
    'POST /v1/admin/backups': (() => refused(409, 'cadangan_berjalan', 'Masih ada permintaan cadangan yang menunggu atau berjalan.')) as Responder,
  });

  await page.goto('/admin/pencadangan');
  await page.getByRole('button', { name: 'Backup Sekarang' }).click();
  await page.getByRole('button', { name: 'Ya, cadangkan' }).click();

  await expect(page.locator('main').getByRole('alert')).toContainText('Masih ada permintaan cadangan yang menunggu atau berjalan.');
});

test('offers retry when loading backup history fails', async ({ page }) => {
  let calls = 0;
  await mockApi(page, {
    ...base,
    'GET /v1/admin/backups': (() => (++calls === 1
      ? refused(500, 'galat', 'Gagal memuat daftar cadangan.')
      : ok(apiSchema.databaseBackupList, {
        items: historyItems,
        lastSuccessAt: '2026-12-14T20:00:45.000Z',
        stale: false,
        summary: backupSummary,
      }))) as Responder,
  });

  await page.goto('/admin/pencadangan');
  await page.getByRole('button', { name: /coba lagi/i }).click();
  await expect(page.getByText('bakulanku-20261214-200000.dump')).toBeVisible();
});
