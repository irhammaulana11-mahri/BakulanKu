/** Admin database backups screen (/admin/pencadangan): status, stale warning, manual request, polling, and 409. */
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
  scheduleEnabled: true, nextRunAt: '2026-12-15T04:30:00.000Z', storedBytes: 3_145_728, diskFreeBytes: 120_000_000_000,
  databaseSizeBytes: 40_000_000, schedulerSeenAt: '2026-12-15T00:59:30.000Z', schedulerAlive: true,
};

const base = {
  'GET /v1/me': (() => ok(apiSchema.meResponse, { user: admin, stores: [] })) as Responder,
  'GET /v1/admin/totp': (() => ok(apiSchema.totpState, { verified: true })) as Responder,
  'GET /v1/admin/summary': (() => ok(apiSchema.adminSummary, summary)) as Responder,
  'GET /v1/admin/plan-requests': (() => ok(apiSchema.adminPlanRequestList, { pending: 0, items: [] })) as Responder,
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
    verification: null,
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
    fileRemoved: false,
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

    test('displays backup status, history, honest server-path note, and passes layout/a11y', async ({ page }) => {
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
      await expect(page.getByText('Backup Terakhir')).toBeVisible();
      await expect(page.getByRole('region', { name: 'Ringkasan pencadangan' }).getByText('Terbaru 2,5 MB')).toBeVisible();
      await expect(page.getByText('Terjaga')).toBeVisible();

      // Honest note without any download claim.
      await expect(page.getByText('/srv/data/bakulanku/backup/db')).toBeVisible();
      await expect(page.getByText('3× sehari')).toBeVisible();
      await expect(page.getByText('01.30, 11.30, 18.30 WIB').first()).toBeVisible();
      await expect(page.locator('main').getByRole('button', { name: /unduh/i })).toHaveCount(0);
      await expect(page.locator('main').getByRole('link', { name: /unduh/i })).toHaveCount(0);

      // History items.
      await expect(page.getByText('Harian')).toBeVisible();
      await expect(page.getByText('Atas permintaan')).toBeVisible();
      await expect(page.getByText('Sebelum pembaruan')).toBeVisible();
      await expect(page.getByText('bakulanku-20261214-200000.dump')).toBeVisible();
      await expect(page.getByText('pg_dump gagal: ruang disk penuh')).toBeVisible();

      if (wide) {
        await expect(page.getByRole('link', { name: 'Pencadangan', exact: true })).toHaveAttribute('href', '/admin/pencadangan');
        await expect(page.getByRole('table', { name: 'Riwayat pencadangan database' })).toBeVisible();
        await expect(page.getByRole('columnheader')).toHaveText(['Waktu', 'Jenis', 'Berkas', 'Ukuran', 'Status', 'Keterangan']);
      } else {
        await expect(page.getByRole('table')).toHaveCount(0);
      }

      await layout(page, size.width);
      await page.screenshot({ path: `${SCREENSHOTS}/admin-pencadangan-${size.width}.png`, fullPage: true });
    });
  });
}

test('shows stale warning when no successful backup in 36 hours', async ({ page }) => {
  await mockApi(page, {
    ...base,
    'GET /v1/admin/backups': (() => ok(apiSchema.databaseBackupList, {
      items: historyItems,
      lastSuccessAt: '2026-12-12T01:00:00.000Z',
      stale: true,
      summary: backupSummary,
    })) as Responder,
  });

  await page.goto('/admin/pencadangan');
  await expect(page.locator('main').getByRole('alert')).toContainText('Belum ada cadangan berhasil dalam 36 jam terakhir. Periksa server.');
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

test('requests manual backup, polls every 10s while running, and stops polling once finished', async ({ page }) => {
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

  // Advance 10s to trigger the first poll; server answers with 'berhasil'.
  await page.clock.runFor(10_500);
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
