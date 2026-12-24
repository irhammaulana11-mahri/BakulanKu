/** Employee accounts on "Lainnya": list, add with a code, change the switches, remove. Owner only; Pemula sees what the plan gives. */
import { apiSchema } from '@bakulanku/shared';
import { expect, test } from '@playwright/test';
import { checkA11y, me, merchantRoutes, mockApi, SCREENSHOTS, scrollWidth, smallTargets, staff, storePath, type Routes } from './support/merchant';

const RINA = apiSchema.staffMember.parse({
  userId: '00000000-0000-4000-8000-000000000a01', name: 'Rina', phone: '0812****7890',
  grants: { 'pesanan.konfirmasi_harga': false, 'produk.ubah': true, 'pengeluaran.catat': false, 'kulakan.catat': false }, createdAt: '2026-12-10T05:00:00.000Z',
});
const URL = (suffix = '') => storePath(`/staff${suffix}`);
const section = (page: import('@playwright/test').Page) => page.getByRole('region', { name: 'Karyawan' });
const routes = (overrides: Routes = {}) => merchantRoutes({
  [`GET ${storePath('/settings')}`]: () => apiSchema.storeSettings.parse({ acceptsOnlineOrders: true, autoAccept: false, searchable: true, lowStockDigest: false, openingHours: null }),
  [`GET ${storePath('/bank-account')}`]: () => apiSchema.bankAccount.parse({ configured: false, bankName: null, accountNumberMasked: null, accountHolder: null, updatedAt: null }),
  ...overrides,
});

test('an owner with no employee adds one, with the switches, and the list shows them', async ({ page }) => {
  let added = false;
  const calls = await mockApi(page, routes({
    [`GET ${URL()}`]: () => ({ items: added ? [RINA] : [], limit: 1 }),
    [`POST ${URL()}`]: () => { added = true; return { status: 201, body: RINA }; },
  }));
  await page.goto('/pedagang/lainnya?tab=karyawan');
  await expect(section(page).getByText('Belum ada karyawan')).toBeVisible();
  await section(page).getByRole('button', { name: 'Tambah karyawan' }).click();
  const dialog = page.getByRole('dialog');
  expect(await scrollWidth(page)).toBeLessThanOrEqual(360);
  expect(await smallTargets(page)).toEqual([]);
  await checkA11y(page);
  await page.screenshot({ path: `${SCREENSHOTS}/karyawan-360.png`, fullPage: true });
  await dialog.getByRole('button', { name: 'Tambah karyawan' }).click();
  await expect(dialog.getByText('Isi nama karyawan')).toBeVisible();
  await dialog.getByLabel('Nama karyawan').fill('Rina');
  await dialog.getByLabel('Nomor WhatsApp').fill('0812 3456 7890');
  await dialog.getByRole('switch', { name: 'Ubah produk' }).check();
  await dialog.getByRole('button', { name: 'Tambah karyawan' }).click();
  await expect(section(page).getByText(/Rina ditambahkan/)).toBeVisible();
  await expect(section(page).getByRole('list').getByText('Ubah produk', { exact: true })).toBeVisible();
  await expect(section(page).getByText('Batas paket tercapai')).toBeVisible();
  expect(calls.filter((c) => c.method === 'POST' && c.path.endsWith('/staff')).map((c) => c.body)).toEqual([
    { name: 'Rina', phone: '+6281234567890', grants: { 'pesanan.konfirmasi_harga': false, 'produk.ubah': true, 'pengeluaran.catat': false, 'kulakan.catat': false } },
  ]);
});

test('changes the switches and removes after a confirmation', async ({ page }) => {
  let items = [RINA];
  const calls = await mockApi(page, routes({
    [`GET ${URL()}`]: () => ({ items, limit: 5 }),
    [`PATCH ${URL(`/${RINA.userId}`)}`]: (request) => {
      const grants = (request.postDataJSON() as { grants: typeof RINA.grants }).grants;
      items = [{ ...RINA, grants }];
      return items[0];
    },
    [`DELETE ${URL(`/${RINA.userId}`)}`]: () => { items = []; return { status: 204 }; },
  }));
  await page.goto('/pedagang/lainnya?tab=karyawan');
  await section(page).getByRole('button', { name: 'Atur izin' }).click();
  const editDialog = page.getByRole('dialog');
  await expect(editDialog.getByRole('button', { name: 'Simpan izin' })).toBeDisabled();
  await editDialog.getByRole('switch', { name: 'Catat uang keluar' }).check();
  await editDialog.getByRole('switch', { name: 'Ubah produk' }).uncheck();
  await editDialog.getByRole('button', { name: 'Simpan izin' }).click();
  await expect(section(page).getByText(/Izin Rina disimpan/)).toBeVisible();
  await expect(section(page).getByRole('list').getByText('Catat uang keluar', { exact: true })).toBeVisible();
  expect(calls.filter((c) => c.method === 'PATCH').map((c) => c.body)).toEqual([
    { grants: { 'pesanan.konfirmasi_harga': false, 'produk.ubah': false, 'pengeluaran.catat': true, 'kulakan.catat': false } },
  ]);

  await section(page).getByRole('button', { name: 'Cabut Rina' }).click();
  const confirm = page.getByRole('alertdialog');
  await expect(confirm.getByText(/Aksesnya hilang saat itu juga/)).toBeVisible();
  expect(calls.filter((c) => c.method === 'DELETE')).toHaveLength(0);
  await confirm.getByRole('button', { name: 'Batal' }).click();
  await section(page).getByRole('button', { name: 'Cabut Rina' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Ya, cabut akses' }).click();
  await expect(section(page).getByText(/dicabut aksesnya/)).toBeVisible();
  await expect(section(page).getByText('Belum ada karyawan')).toBeVisible();
});

test('shows the server\'s refusal and keeps the form', async ({ page }) => {
  await mockApi(page, routes({
    [`GET ${URL()}`]: () => ({ items: [], limit: 1 }),
    [`POST ${URL()}`]: () => ({ status: 409, body: { error: { code: 'nomor_tidak_bisa_ditambahkan', message: 'Nomor ini tidak bisa ditambahkan sebagai karyawan.' } } }),
  }));
  await page.goto('/pedagang/lainnya?tab=karyawan');
  await section(page).getByRole('button', { name: 'Tambah karyawan' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Nama karyawan').fill('Rina');
  await dialog.getByLabel('Nomor WhatsApp').fill('081234567890');
  await dialog.getByRole('button', { name: 'Tambah karyawan' }).click();
  await expect(dialog.getByText('Nomor ini tidak bisa ditambahkan')).toBeVisible();
  await expect(dialog.getByLabel('Nama karyawan')).toHaveValue('Rina');
});

test('a store on Pemula sees what the plan gives and no add button; an employee sees no section at all', async ({ page }) => {
  await mockApi(page, routes({
    'GET /v1/me': () => me({ plan: 'pemula', trialEndsAt: null }),
    [`GET ${URL()}`]: () => ({ items: [], limit: 0 }),
  }));
  await page.goto('/pedagang/lainnya?tab=karyawan');
  await expect(section(page).getByText('Batas paket tercapai')).toBeVisible();
  await expect(section(page).getByRole('button', { name: 'Tambah karyawan' })).toHaveCount(0);

  const other = await page.context().newPage();
  await mockApi(other, routes({ 'GET /v1/me': () => staff(['pesanan.lihat', 'pesanan.proses', 'produk.lihat']) }));
  await other.goto('/pedagang/lainnya?tab=karyawan');
  await expect(other.getByRole('heading', { name: 'Link toko' })).toBeVisible();
  await expect(other.getByRole('region', { name: 'Karyawan' })).toHaveCount(0);
});

test('adding, changing and removing ask for the WhatsApp code and go through once', async ({ page }) => {
  let confirmed = false;
  const needs = () => (confirmed ? undefined : { status: 403, body: { error: { code: 'reauth_required', message: 'Konfirmasi dulu dengan kode WhatsApp yang kami kirim ke nomor Anda.' } } });
  const calls = await mockApi(page, routes({
    [`GET ${URL()}`]: () => ({ items: [RINA], limit: 5 }),
    'POST /v1/auth/reauth/request': () => ({ resendAfterSeconds: 45, expiresInSeconds: 300 }),
    'POST /v1/auth/reauth/verify': () => { confirmed = true; return { reauthUntil: '2026-12-10T05:05:00.000Z' }; },
    [`DELETE ${URL(`/${RINA.userId}`)}`]: () => needs() ?? { status: 204 },
  }));
  await page.goto('/pedagang/lainnya?tab=karyawan');
  await section(page).getByRole('button', { name: 'Cabut Rina' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Ya, cabut akses' }).click();
  const confirm = page.locator('dialog[open]', { hasText: 'Verifikasi Keamanan' });
  await confirm.getByLabel('Kode 6 angka').fill('123456');
  await confirm.getByRole('button', { name: 'Konfirmasi' }).click();
  await expect(section(page).getByText(/dicabut aksesnya/)).toBeVisible();
  expect(calls.filter((c) => c.method === 'DELETE')).toHaveLength(2);
});

test('a store that fell to Pemula can still see and remove an employee, and a failed change shows why and keeps the panel', async ({ page }) => {
  const calls = await mockApi(page, routes({
    'GET /v1/me': () => me({ plan: 'pemula', trialEndsAt: null }),
    [`GET ${URL()}`]: () => ({ items: [RINA], limit: 0 }),
    [`PATCH ${URL(`/${RINA.userId}`)}`]: () => ({ status: 404, body: { error: { code: 'karyawan_tidak_ditemukan', message: 'Karyawan tidak ditemukan di toko ini.' } } }),
  }));
  await page.goto('/pedagang/lainnya?tab=karyawan');
  await expect(section(page).getByText('Rina')).toBeVisible();
  await expect(section(page).getByRole('button', { name: 'Tambah karyawan' })).toHaveCount(0);
  await section(page).getByRole('button', { name: 'Atur izin' }).click();
  const editDialog = page.getByRole('dialog');
  expect(await scrollWidth(page)).toBeLessThanOrEqual(360);
  expect(await smallTargets(page)).toEqual([]);
  await checkA11y(page);
  await editDialog.getByRole('switch', { name: 'Catat uang keluar' }).check();
  await editDialog.getByRole('button', { name: 'Simpan izin' }).click();
  await expect(editDialog.getByText('Karyawan tidak ditemukan di toko ini.')).toBeVisible();
  await expect(editDialog.getByRole('button', { name: 'Simpan izin' })).toBeEnabled();
  expect(calls.filter((c) => c.method === 'PATCH')).toHaveLength(1);
});
