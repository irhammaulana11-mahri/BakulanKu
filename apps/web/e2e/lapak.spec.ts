/** Lebih dari satu lapak: switching, adding (Juragan, from the main stall), and the sleeping notice. */
import { apiSchema } from '@bakulanku/shared';
import { expect, test, type Request } from '@playwright/test';
import { id, me, merchantRoutes, mockApi, STORE_ID, storePath, type Routes } from './support/merchant';

const MAIN = STORE_ID;
const SECOND = id(50);
const stall = (storeId: string, name: string, parentStoreId: string | null, extra: object = {}) => ({
  storeId, slug: name.toLowerCase().replace(/ /g, '-'), name, role: 'pemilik', plan: 'juragan', trialEndsAt: null, parentStoreId, asleep: false,
  permissions: me().stores[0]!.permissions.concat('lapak.kelola'), ...extra,
});
const meOf = (...stores: object[]) => apiSchema.meResponse.parse({ user: { id: id(900), name: 'Bu Sri', phone: '6281234567890', isPlatformAdmin: false }, stores });
const routes = (stores: object[], overrides: Routes = {}) => merchantRoutes({
  'GET /v1/me': () => meOf(...stores),
  [`GET ${storePath('/stalls')}`]: () => ({ items: [{ storeId: MAIN, slug: 'lapak-satu', name: 'Lapak Satu', isMain: true, asleep: false }], limit: 3 }),
  'GET /v1/markets': () => ({ items: [{ id: id(300), name: 'Pasar Baru', city: 'Kota' }] }),
  ...overrides,
});

test('an owner with two stalls switches between them from Lainnya, and the choice sticks', async ({ page }) => {
  const stores = [stall(MAIN, 'Lapak Satu', null), stall(SECOND, 'Lapak Dua', MAIN)];
  await mockApi(page, routes(stores));
  await page.goto('/pedagang/lainnya');
  await expect(page.getByRole('heading', { name: 'Lainnya' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Lapak Satu/ })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: /Lapak Dua/ }).click();
  await expect(page.getByRole('button', { name: /Lapak Dua/ })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('tab', { name: 'Langganan' }).click();
  await expect(page.getByText('Langganan diatur dari lapak utama Anda')).toBeVisible();
  await page.getByRole('tab', { name: 'Toko & Jam Buka' }).click();
  await page.reload();
  await expect(page.getByRole('button', { name: /Lapak Dua/ })).toHaveAttribute('aria-pressed', 'true');
});

test('adding a stall checks the form, then sends it', async ({ page }) => {
  let sent: unknown;
  const stores = [stall(MAIN, 'Lapak Satu', null)];
  await mockApi(page, routes(stores, {
    [`POST ${storePath('/stalls')}`]: (request: Request) => { sent = request.postDataJSON(); return { status: 201, body: { storeId: SECOND, slug: 'lapak-dua', name: 'Lapak Dua', isMain: false, asleep: false } }; },
  }));
  await page.goto('/pedagang/lainnya');
  await page.getByRole('button', { name: 'Tambah lapak' }).click();
  const sheet = page.getByRole('dialog', { name: 'Tambah lapak' });
  await sheet.getByRole('button', { name: 'Simpan lapak' }).click();
  await expect(sheet.getByText('Isi nama lapak, paling sedikit 2 huruf.')).toBeVisible();
  await expect(sheet.getByText('Pilih lokasi.')).toBeVisible();
  await sheet.getByLabel('Nama lapak').fill('Lapak Dua');
  await sheet.getByRole('button', { name: 'Lokasi', exact: true }).click();
  await sheet.getByPlaceholder('Cari nama lokasi atau kota…').fill('baru');
  await sheet.getByRole('option', { name: 'Pasar Baru, Kota' }).click();
  await sheet.getByLabel('Jenis dagangan').selectOption({ label: 'Sembako' });
  await sheet.getByLabel('Patokan atau nomor lapak').fill('B-12');
  await sheet.getByRole('button', { name: 'Simpan lapak' }).click();
  await expect.poll(() => sent).toEqual({ name: 'Lapak Dua', marketId: id(300), goodsCategory: 'sembako', stall: 'B-12' });
});

test('a location that is not listed is typed by name and city and sent instead of a market id', async ({ page }) => {
  let sent: unknown;
  await mockApi(page, routes([stall(MAIN, 'Lapak Satu', null)], {
    [`POST ${storePath('/stalls')}`]: (request: Request) => { sent = request.postDataJSON(); return { status: 201, body: { storeId: SECOND, slug: 'lapak-dua', name: 'Lapak Dua', isMain: false, asleep: false } }; },
  }));
  await page.goto('/pedagang/lainnya');
  await page.getByRole('button', { name: 'Tambah lapak' }).click();
  const sheet = page.getByRole('dialog', { name: 'Tambah lapak' });
  await sheet.getByLabel('Nama lapak').fill('Lapak Dua');
  await sheet.getByRole('button', { name: 'Lokasi', exact: true }).click();
  await sheet.getByRole('option', { name: 'Lokasi belum terdaftar (isi manual)' }).click();
  await sheet.getByLabel('Jenis dagangan').selectOption({ label: 'Sembako' });
  await sheet.getByRole('button', { name: 'Simpan lapak' }).click();
  await expect(sheet.getByText('Isi nama lokasi, paling sedikit 2 huruf.')).toBeVisible();
  await expect(sheet.getByText('Isi kota atau kabupaten, paling sedikit 2 huruf.')).toBeVisible();
  await sheet.getByLabel('Nama lokasi').fill('Ruko Melati');
  await sheet.getByLabel('Kota / kabupaten').fill('Kraksaan');
  await sheet.getByRole('button', { name: 'Simpan lapak' }).click();
  await expect.poll(() => sent).toEqual({ name: 'Lapak Dua', goodsCategory: 'sembako', customMarketName: 'Ruko Melati', customMarketCity: 'Kraksaan' });
});

test('a full plan says so, a non-Juragan owner sees the plan hint, and an employee sees no stall controls', async ({ page }) => {
  await mockApi(page, routes([stall(MAIN, 'Lapak Satu', null)], {
    [`GET ${storePath('/stalls')}`]: () => ({ items: [1, 2, 3].map((n) => ({ storeId: n === 1 ? MAIN : id(n), slug: `l-${n}`, name: `L ${n}`, isMain: n === 1, asleep: false })), limit: 3 }),
  }));
  await page.goto('/pedagang/lainnya');
  await expect(page.getByText(/sampai 3 lapak, dan semuanya sudah terpakai/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Tambah lapak' })).toBeDisabled();

  const small = await page.context().newPage();
  await mockApi(small, routes([stall(MAIN, 'Lapak Satu', null, { plan: 'pedagang' })]));
  await small.goto('/pedagang/lainnya');
  await expect(small.getByText('Fitur ini ada di paket Juragan')).toBeVisible();

  const worker = await page.context().newPage();
  await mockApi(worker, routes([stall(MAIN, 'Lapak Satu', null, { role: 'karyawan', permissions: ['pesanan.lihat', 'produk.lihat'] })]));
  await worker.goto('/pedagang/lainnya');
  await expect(worker.getByRole('heading', { name: 'Lapak', exact: true })).toHaveCount(0);
});

test('a sleeping stall says so on every screen and can still be looked at', async ({ page }) => {
  await mockApi(page, routes([stall(MAIN, 'Lapak Satu', null, { plan: 'pedagang' }), stall(SECOND, 'Lapak Dua', MAIN, { plan: 'pedagang', asleep: true })]));
  await page.goto('/pedagang/lainnya');
  await page.getByRole('button', { name: /Lapak Dua/ }).click();
  await expect(page.getByText('Lapak ini sedang tidur')).toBeVisible();
  await page.goto('/pedagang/kulakan');
  await expect(page.getByText('Lapak ini sedang tidur')).toBeVisible();
});
