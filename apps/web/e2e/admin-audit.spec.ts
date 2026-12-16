/** W-07b UI: the audit log for the platform admin, on a phone and on a wide screen. */
import { expect, test, type Page } from '@playwright/test';
import { apiSchema } from '@bakulanku/shared';
import { SCREENSHOTS, checkA11y, pageWidth, targetSizes } from './checks';
import { mockApi, ok, refused, uuid, type Responder } from './mock-api';

test.use({ serviceWorkers: 'block' });

const admin = { id: uuid(1), name: 'Admin', phone: '+6281200000001', isPlatformAdmin: true };
const store = { id: uuid(10), slug: 'sayur-bu-sri', name: 'Sayur Bu Sri' };
const entry = (n: number, over: object = {}) => ({
  id: n, at: '2026-12-07T01:00:00.000Z', actor: { id: uuid(20), name: 'Sri Wahyuni', role: 'pemilik' },
  action: `karyawan.ditambah.${n}`, category: 'akun', result: 'berhasil', store, objectType: 'anggota', objectId: uuid(30 + n),
  reason: null, ticketNumber: null, ...over,
});
const entries = [
  entry(5, { action: 'akses.dibuka', category: 'akses_support', actor: { id: admin.id, name: 'Admin', role: 'admin_platform' }, reason: 'Pedagang tidak bisa masuk', ticketNumber: 'TKT-1042' }),
  entry(4, { action: 'kas.dibatalkan', category: 'keuangan' }),
  entry(3, { action: 'paket.diturunkan', category: 'tagihan', actor: null, store: null }),
  entry(2, { result: 'ditolak', action: 'karyawan.ditambah' }),
];

const seen: string[] = [];
const base = {
  'GET /v1/me': (() => ok(apiSchema.meResponse, { user: admin, stores: [] })) as Responder,
  'GET /v1/admin/totp': (() => ok(apiSchema.totpState, { verified: true })) as Responder,
};
const audit = (items = entries, nextCursor: string | null = null): Responder => (_r, url) => {
  seen.push(url.search);
  return ok(apiSchema.adminAuditList, { items, nextCursor });
};

async function layout(page: Page, width: number) {
  expect(await pageWidth(page)).toBeLessThanOrEqual(width);
  expect((await targetSizes(page, 'body')).filter((s) => s.height < 48 || s.width < 48)).toEqual([]);
  await checkA11y(page);
}

for (const size of [{ width: 360, height: 740 }, { width: 1365, height: 800 }] as const) {
  const wide = size.width >= 1024;
  test.describe(`${size.width}px`, () => {
    test.use({ viewport: size });

    test('shows the entries, as a table on a wide screen and as cards on a phone', async ({ page }) => {
      await mockApi(page, { ...base, 'GET /v1/admin/audit': audit() });
      await page.goto('/admin/audit');
      await expect(page.getByRole('heading', { level: 1, name: 'Catatan audit' })).toBeVisible();
      await expect(page.getByText('akses.dibuka')).toBeVisible();
      await expect(page.getByText('Tiket TKT-1042')).toBeVisible();
      await expect(page.getByText('Pedagang tidak bisa masuk')).toBeVisible();
      await expect(page.locator('main').getByText('Sistem', { exact: true })).toBeVisible();
      if (wide) await expect(page.getByRole('table', { name: 'Catatan audit' })).toBeVisible();
      else await expect(page.getByRole('table')).toHaveCount(0);
      // Nothing the API holds back can show up: no amounts, no phone numbers.
      await expect(page.locator('main')).not.toContainText(/Rp\s?\d|\+62|\b08\d{8,}/);
      await layout(page, size.width);
      await page.screenshot({ path: `${SCREENSHOTS}/admin-audit-${size.width}.png`, fullPage: true });
    });
  });
}

test('filters are sent, a new filter starts the list over, and the page can load more', async ({ page }) => {
  seen.length = 0;
  await mockApi(page, {
    ...base,
    'GET /v1/admin/audit': ((_r, url) => {
      seen.push(url.search);
      return url.searchParams.get('cursor')
        ? ok(apiSchema.adminAuditList, { items: [entry(1, { action: 'paling.lama' })], nextCursor: null })
        : ok(apiSchema.adminAuditList, { items: entries, nextCursor: '2' });
    }) as Responder,
  });
  await page.goto('/admin/audit');
  await page.getByRole('button', { name: 'Muat lagi' }).click();
  await expect(page.getByText('paling.lama')).toBeVisible();
  await expect(page.getByText('akses.dibuka')).toBeVisible();
  expect(seen.at(-1)).toContain('cursor=2');

  await page.getByLabel('Kategori').selectOption('keuangan');
  await expect.poll(() => seen.at(-1)).toContain('category=keuangan');
  expect(seen.at(-1)).not.toContain('cursor=');
  await page.getByLabel('Hasil').selectOption('ditolak');
  await expect.poll(() => seen.at(-1)).toContain('result=ditolak');
  await page.getByLabel('Dari tanggal').fill('2026-12-01');
  await page.getByLabel('Sampai tanggal').fill('2026-12-07');
  await expect.poll(() => seen.at(-1) ?? '').toMatch(/from=2026-12-01.*to=2026-12-07|to=2026-12-07.*from=2026-12-01/);
  expect(seen.at(-1)).toContain('category=keuangan');
  expect(seen.at(-1)).toContain('result=ditolak');
});

test('a range the wrong way round is explained and not sent', async ({ page }) => {
  seen.length = 0;
  await mockApi(page, { ...base, 'GET /v1/admin/audit': audit() });
  await page.goto('/admin/audit');
  await expect(page.getByText('akses.dibuka')).toBeVisible();
  const before = seen.length;
  await page.getByLabel('Dari tanggal').fill('2026-12-08');
  await page.getByLabel('Sampai tanggal').fill('2026-12-01');
  await expect(page.getByText('Tanggal awal harus sebelum tanggal akhir.')).toBeVisible();
  await expect(page.getByText('akses.dibuka')).toBeHidden();
  await expect(page.getByText('Belum ada catatan yang cocok.')).toHaveCount(0);
  expect(seen.slice(before).some((s) => s.includes('from=2026-12-08') && s.includes('to=2026-12-01'))).toBe(false);
});

test('?storeId narrows the log to one store and says so; anything else is ignored', async ({ page }) => {
  seen.length = 0;
  await mockApi(page, { ...base, 'GET /v1/admin/audit': audit() });
  await page.goto(`/admin/audit?storeId=${store.id}`);
  await expect(page.getByText('Hanya satu toko.')).toBeVisible();
  await expect.poll(() => seen.at(-1)).toContain(`storeId=${store.id}`);
  await expect(page.getByRole('link', { name: 'Tampilkan semua' })).toHaveAttribute('href', '/admin/audit');

  seen.length = 0;
  await page.goto('/admin/audit?storeId=bukan-id');
  await expect(page.getByText('Hanya satu toko.')).toHaveCount(0);
  await expect.poll(() => seen.length).toBeGreaterThan(0);
  expect(seen.at(-1)).not.toContain('storeId');
});

test('says so when nothing matches, offers a retry after an error, and asks to sign in again', async ({ page }) => {
  await mockApi(page, { ...base, 'GET /v1/admin/audit': audit([]) });
  await page.goto('/admin/audit');
  await expect(page.getByText('Belum ada catatan yang cocok.')).toBeVisible();

  let calls = 0;
  await mockApi(page, {
    ...base,
    'GET /v1/admin/audit': (() => (++calls === 1 ? refused(500, 'kesalahan_server', 'Terjadi kesalahan.') : ok(apiSchema.adminAuditList, { items: entries, nextCursor: null }))) as Responder,
  });
  await page.goto('/admin/audit');
  await page.getByRole('button', { name: 'Coba lagi' }).click();
  await expect(page.getByText('akses.dibuka')).toBeVisible();

  await mockApi(page, { ...base, 'GET /v1/admin/audit': (() => refused(401, 'perlu_masuk', 'Silakan masuk dulu.')) as Responder });
  await page.goto(`/admin/audit?storeId=${store.id}`);
  await expect(page.getByRole('link', { name: 'Masuk' })).toHaveAttribute('href', `/admin/masuk?next=/admin/audit?storeId=${store.id}`);
});

test('the store page links to the audit log of that store', async ({ page }) => {
  const detail = {
    ...store, stall: null, marketName: null, status: 'aktif', plan: 'pemula', trialEndsAt: null, acceptsOnlineOrders: true,
    owner: null, memberCount: 1, productCount: 0, createdAt: '2026-12-07T01:00:00.000Z', rating: { average: null, count: 0 },
    deactivatedBy: null, deactivationReason: null, delivery: { enabled: false, radiusKm: null, fee: 0 },
  };
  await mockApi(page, { ...base, [`GET /v1/admin/stores/${store.id}`]: (() => ok(apiSchema.adminStore, detail)) as Responder });
  await page.goto(`/admin/toko/${store.id}`);
  await expect(page.getByRole('link', { name: 'Catatan audit' })).toHaveAttribute('href', `/admin/audit?storeId=${store.id}`);
});

test('asks for the authenticator code again when it has run out', async ({ page }) => {
  let proven = true;
  await mockApi(page, {
    'GET /v1/me': base['GET /v1/me'],
    'GET /v1/admin/totp': (() => ok(apiSchema.totpState, { verified: proven })) as Responder,
    'GET /v1/admin/audit': (() => {
      proven = false;
      return refused(403, 'perlu_totp', 'Masukkan kode authenticator.');
    }) as Responder,
  });
  await page.goto('/admin/audit');
  await expect(page.getByLabel(/kode/i).first()).toBeVisible();
  await expect(page.getByText('akses.dibuka')).toHaveCount(0);
});

test.describe('360px', () => {
  test.use({ viewport: { width: 360, height: 740 } });
  test('the one-store notice keeps 48px targets on a phone', async ({ page }) => {
    await mockApi(page, { ...base, 'GET /v1/admin/audit': audit() });
    await page.goto(`/admin/audit?storeId=${store.id}`);
    await expect(page.getByText('Hanya satu toko.')).toBeVisible();
    await layout(page, 360);
  });
});
