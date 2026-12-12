/** Bon pelanggan: who owes what, giving bon under a limit, taking a payment, and the owner's cancel. */
import { apiSchema } from '@bakulanku/shared';
import { expect, test, type Request } from '@playwright/test';
import { checkA11y, id, me, merchantRoutes, mockApi, SCREENSHOTS, scrollWidth, smallTargets, staff, storePath, type Routes } from './support/merchant';

const CUSTOMER = apiSchema.customer.parse({
  id: id(700), name: 'Bu Rina', phone: '+62812****7890', creditLimit: 100_000, remindersOn: true, isActive: true, balance: 60_000,
});
const ENTRY = apiSchema.creditEntry.parse({
  id: id(710), kind: 'utang', amount: 60_000, note: 'Belanja sayur', reversesId: null, orderNumber: null, recordedByName: 'Bu Sri', createdAt: '2026-12-09T05:00:00.000Z',
});
const ownerRoutes = (overrides: Routes = {}) => merchantRoutes({
  [`GET ${storePath('/customers')}`]: () => ({ items: [CUSTOMER], nextCursor: null }),
  [`GET ${storePath(`/customers/${CUSTOMER.id}`)}`]: () => CUSTOMER,
  [`GET ${storePath(`/customers/${CUSTOMER.id}/entries`)}`]: () => ({ items: [ENTRY], nextCursor: null }),
  ...overrides,
});

test('the list shows who still owes, and a tap opens the balance and history', async ({ page }) => {
  await mockApi(page, ownerRoutes());
  await page.goto('/pedagang/bon');
  await expect(page.getByRole('heading', { name: 'Bon pelanggan' })).toBeVisible();
  await page.getByRole('button', { name: /Bu Rina/ }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText(/Batas bon: Rp\s?100\.000/)).toBeVisible();
  await expect(dialog.getByText('Belanja sayur')).toBeVisible();
  expect(await scrollWidth(page)).toBeLessThanOrEqual(360);
  await checkA11y(page);
  expect(await smallTargets(page)).toEqual([]);
  await page.screenshot({ path: `${SCREENSHOTS}/bon.png` });
});

test('adding a customer sends the number in +62 form; a bad number sends nothing', async ({ page }) => {
  let sent: unknown;
  const calls = await mockApi(page, ownerRoutes({
    [`POST ${storePath('/customers')}`]: (request: Request) => { sent = request.postDataJSON(); return { status: 201, body: CUSTOMER }; },
  }));
  await page.goto('/pedagang/bon');
  await page.getByRole('button', { name: 'Tambah pelanggan' }).click();
  await page.getByLabel('Nama pelanggan', { exact: true }).fill('Bu Rina');
  await page.getByLabel(/Nomor WhatsApp/).fill('12345');
  await page.getByRole('button', { name: 'Simpan pelanggan' }).click();
  await expect(page.getByText(/Nomor WhatsApp tidak valid/)).toBeVisible();
  expect(calls.filter((c) => c.method === 'POST')).toHaveLength(0);
  await page.getByLabel(/Nomor WhatsApp/).fill('0812 3456 7890');
  await page.getByLabel(/Batas bon/).fill('100000');
  await page.getByRole('button', { name: 'Simpan pelanggan' }).click();
  await expect.poll(() => sent).toEqual({ name: 'Bu Rina', phone: '+6281234567890', creditLimit: 100_000 });
});

test('giving bon over the limit is stopped on screen; within it, it is sent', async ({ page }) => {
  let sent: unknown;
  const calls = await mockApi(page, ownerRoutes({
    [`POST ${storePath(`/customers/${CUSTOMER.id}/debts`)}`]: (request: Request) => { sent = { body: request.postDataJSON(), key: request.headers()['idempotency-key'] }; return { status: 201, body: { ...CUSTOMER, balance: 90_000 } }; },
  }));
  await page.goto('/pedagang/bon');
  await page.getByRole('button', { name: /Bu Rina/ }).click();
  await page.getByRole('button', { name: 'Catat bon' }).click();
  const sheet = page.getByRole('dialog', { name: 'Catat bon' });
  await sheet.getByLabel('Jumlah').fill('40001');
  await sheet.getByRole('button', { name: 'Simpan bon' }).click();
  await expect(sheet.getByText('Melewati batas bon pelanggan.')).toBeVisible();
  expect(calls.filter((c) => c.method === 'POST')).toHaveLength(0);
  await sheet.getByLabel('Jumlah').fill('30000');
  await sheet.getByRole('button', { name: 'Simpan bon' }).click();
  await expect.poll(() => sent).toMatchObject({ body: { amount: 30_000 }, key: expect.any(String) });
});

test('taking a payment starts at the full balance and can be made smaller; more than owed is stopped', async ({ page }) => {
  let sent: unknown;
  await mockApi(page, ownerRoutes({
    [`POST ${storePath(`/customers/${CUSTOMER.id}/payments`)}`]: (request: Request) => { sent = request.postDataJSON(); return { status: 201, body: { ...CUSTOMER, balance: 40_000 } }; },
  }));
  await page.goto('/pedagang/bon');
  await page.getByRole('button', { name: /Bu Rina/ }).click();
  await page.getByRole('button', { name: 'Terima bayar' }).click();
  const sheet = page.getByRole('dialog', { name: 'Terima bayar' });
  await expect(sheet.getByLabel('Jumlah')).toHaveValue('60.000');
  await sheet.getByLabel('Jumlah').fill('70000');
  await sheet.getByRole('button', { name: 'Simpan pembayaran' }).click();
  await expect(sheet.getByText('Lebih besar dari sisa bon.')).toBeVisible();
  await sheet.getByLabel('Jumlah').fill('20000');
  await sheet.getByRole('button', { name: 'Simpan pembayaran' }).click();
  await expect.poll(() => sent).toEqual({ amount: 20_000 });
});

test('the owner cancels an entry with a reason; a refusal from the server is shown', async ({ page }) => {
  let body: unknown;
  await mockApi(page, ownerRoutes({
    [`POST ${storePath(`/customers/${CUSTOMER.id}/entries/${ENTRY.id}/reverse`)}`]: (request: Request) => {
      body = request.postDataJSON();
      return { status: 409, body: { error: { code: 'saldo_negatif', message: 'Bon ini sebagian sudah dibayar. Batalkan pembayarannya dulu.' } } };
    },
  }));
  await page.goto('/pedagang/bon');
  await page.getByRole('button', { name: /Bu Rina/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: /^Batalkan (bon|pembayaran)/ }).click();
  await page.getByLabel('Alasan pembatalan').fill('Salah ketik jumlah');
  await page.getByRole('button', { name: 'Ya, batalkan' }).click();
  await expect(page.getByText(/Batalkan pembayarannya dulu/)).toBeVisible();
  expect(body).toEqual({ reason: 'Salah ketik jumlah' });
});

test('the owner can switch the reminder off for a customer, and the screen says when it runs', async ({ page }) => {
  let sent: unknown;
  await mockApi(page, ownerRoutes({
    [`PATCH ${storePath(`/customers/${CUSTOMER.id}`)}`]: (request: Request) => { sent = request.postDataJSON(); return { body: { ...CUSTOMER, remindersOn: false } }; },
  }));
  await page.goto('/pedagang/bon');
  await page.getByRole('button', { name: /Bu Rina/ }).click();
  await expect(page.getByText(/maksimal 3x tiap 3 hari/)).toBeVisible();
  await page.getByRole('button', { name: 'Matikan pengingat WhatsApp' }).click();
  await expect.poll(() => sent).toEqual({ remindersOn: false });
});

test('an employee who may only look sees no buttons; without access sees a note; Pemula has the screen too', async ({ page }) => {
  await mockApi(page, ownerRoutes({ 'GET /v1/me': () => staff(['pesanan.lihat', 'bon.lihat']) }));
  await page.goto('/pedagang/bon');
  await expect(page.getByRole('button', { name: 'Tambah pelanggan' })).toHaveCount(0);
  await page.getByRole('button', { name: /Bu Rina/ }).click();
  await expect(page.getByRole('dialog').getByText('Belanja sayur')).toBeVisible();
  for (const name of ['Catat bon', 'Terima bayar', 'Batalkan', 'Matikan pengingat']) await expect(page.getByRole('button', { name })).toHaveCount(0);

  const other = await page.context().newPage();
  await mockApi(other, ownerRoutes({ 'GET /v1/me': () => staff(['pesanan.lihat']) }));
  await other.goto('/pedagang/bon');
  await expect(other.getByText('Akses bon dibatasi')).toBeVisible();

  const free = await page.context().newPage();
  const calls = await mockApi(free, ownerRoutes({ 'GET /v1/me': () => me({ plan: 'pemula' }) }));
  await free.goto('/pedagang/bon');
  // Pemula has every Pedagang feature: no upgrade hint, and the customers are asked for.
  await expect.poll(() => calls.filter((c) => c.path.includes('/customers')).length).toBeGreaterThan(0);
  await expect(free.getByText('Fitur ini ada di paket Pedagang')).toHaveCount(0);
});
