/** RSP-3C: the shift at the Kasir (open with a float, close with a count, blind), the owner's history, and where an expense was paid from. */
import { apiSchema } from '@bakulanku/shared';
import { expect, test } from '@playwright/test';
import { checkA11y, me, merchantRoutes, mockApi, scrollWidth, smallTargets, staff, storePath } from './support/merchant';

const SHIFT_ID = '00000000-0000-4000-8000-0000000000d1';
const USER_ID = '00000000-0000-4000-8000-0000000000d2';
const shift = (over: Record<string, unknown> = {}) => apiSchema.shift.parse({
  id: SHIFT_ID, cashierId: USER_ID, cashierName: 'Sri', status: 'buka', openedAt: '2026-12-25T01:15:00.000Z', closedAt: null, closedByName: null,
  openingFloat: 100_000, expectedCash: null, countedCash: null, difference: null, nonCash: null, note: null, ...over,
});
const CLOSED = shift({
  status: 'tutup', closedAt: '2026-12-25T08:00:00.000Z', closedByName: 'Sri', expectedCash: 132_000, countedCash: 127_000, difference: -5_000,
  nonCash: { qris: 40_000, transfer: 5_000, bon: 0 }, note: 'Kembalian kurang',
});
const CURRENT = storePath('/shifts/current');
const current = (value: { shift: unknown; suggestedOpeningFloat: number | null }) => ({ [`GET ${CURRENT}`]: () => apiSchema.currentShift.parse(value) });

test('with no shift open, the Kasir offers to open one; the last count is offered and must be confirmed with a tap', async ({ page }) => {
  const calls = await mockApi(page, merchantRoutes({
    ...current({ shift: null, suggestedOpeningFloat: 125_000 }),
    [`POST ${storePath('/shifts')}`]: () => ({ status: 201, body: shift({ openingFloat: 125_000 }) }),
  }));
  await page.goto('/pedagang/kasir');
  await expect(page.getByText('Shift belum dibuka')).toBeVisible();
  expect(await scrollWidth(page)).toBeLessThanOrEqual(360);
  await page.getByRole('button', { name: 'Buka shift' }).click();
  const dialog = page.locator('dialog[open]');
  await expect(dialog.getByText(/menutup dengan\s+Rp125\.000/)).toBeVisible();
  await expect(dialog.getByLabel('Uang tunai di laci (modal awal)')).toHaveValue('');
  await dialog.getByRole('button', { name: 'Buka shift' }).click();
  await expect(dialog.getByText(/Isi uang di laci/)).toBeVisible();
  await dialog.getByRole('button', { name: /Sudah saya hitung: Rp125\.000/ }).click();
  await expect(dialog.getByLabel('Uang tunai di laci (modal awal)')).toHaveValue('125.000');
  expect(await smallTargets(page)).toEqual([]);
  await checkA11y(page);
  await dialog.getByRole('button', { name: 'Buka shift' }).click();
  await expect(dialog).toBeHidden();
  const post = calls.find((c) => c.method === 'POST' && c.path.endsWith('/shifts'))!;
  expect(post.body).toEqual({ openingFloat: 125_000 });
  expect(post.headers['idempotency-key']).toBeTruthy();
});

test('an open shift shows who opened it, and closing asks for the count without showing the system figure', async ({ page }) => {
  const calls = await mockApi(page, merchantRoutes({
    ...current({ shift: shift(), suggestedOpeningFloat: null }),
    [`POST ${storePath(`/shifts/${SHIFT_ID}/close`)}`]: () => ({ body: CLOSED }),
  }));
  await page.goto('/pedagang/kasir');
  await expect(page.getByText('Shift dibuka Sri')).toBeVisible();
  await expect(page.getByText(/modal Rp100\.000/)).toBeVisible();
  await page.getByRole('button', { name: 'Tutup shift' }).click();
  const dialog = page.locator('dialog[open]');
  await expect(dialog.getByText(/Rp132\.000/)).toHaveCount(0);
  await dialog.getByLabel('Uang tunai di laci sekarang').fill('127000');
  await dialog.getByLabel(/Catatan/).fill('Kembalian kurang');
  await dialog.getByRole('button', { name: 'Tutup shift' }).click();
  await expect(dialog).toBeHidden();
  const result = page.getByRole('region', { name: 'Shift ditutup' });
  await expect(result).toContainText('Seharusnya di laci');
  await expect(result).toContainText('Rp132.000');
  await expect(result).toContainText('Kurang Rp5.000');
  await expect(result).toContainText('Rp40.000 QRIS · Rp5.000 transfer');
  await expect(result).toContainText('Buku kas tidak berubah');
  expect(calls.find((c) => c.path.endsWith('/close'))!.body).toEqual({ countedCash: 127_000, note: 'Kembalian kurang' });
  expect(await scrollWidth(page)).toBeLessThanOrEqual(360);
  expect(await smallTargets(page)).toEqual([]);
});

test('a difference without a note is sent back to the note field, and the shift stays open', async ({ page }) => {
  await mockApi(page, merchantRoutes({
    ...current({ shift: shift(), suggestedOpeningFloat: null }),
    [`POST ${storePath(`/shifts/${SHIFT_ID}/close`)}`]: () => ({
      status: 400, body: { error: { code: 'catatan_wajib', message: 'Uang di laci tidak sama dengan hitungan sistem. Tulis penyebabnya di catatan.' } },
    }),
  }));
  await page.goto('/pedagang/kasir');
  await page.getByRole('button', { name: 'Tutup shift' }).click();
  const dialog = page.locator('dialog[open]');
  await dialog.getByLabel('Uang tunai di laci sekarang').fill('90000');
  await dialog.getByRole('button', { name: 'Tutup shift' }).click();
  await expect(dialog.getByText(/Tulis penyebabnya di catatan/)).toBeVisible();
  await expect(dialog).toBeVisible();
});

test('the owner sees every shift with the difference, and an employee is told it is the owner\'s page', async ({ page }) => {
  await mockApi(page, merchantRoutes({
    'GET /v1/me': () => me(),
    [`GET ${storePath('/shifts')}`]: () => apiSchema.shiftList.parse({ items: [shift(), CLOSED], nextCursor: null }),
  }));
  await page.goto('/pedagang/kas/shift');
  await expect(page.getByRole('heading', { level: 1, name: 'Shift kasir' })).toBeVisible();
  await expect(page.getByText('Masih terbuka')).toBeVisible();
  await expect(page.getByText('Kurang Rp5.000')).toBeVisible();
  await expect(page.getByText('Catatan: Kembalian kurang')).toBeVisible();
  expect(await scrollWidth(page)).toBeLessThanOrEqual(360);
  expect(await smallTargets(page)).toEqual([]);
  await checkA11y(page);

  const calls = await mockApi(page, merchantRoutes({ 'GET /v1/me': () => staff(['kasir.transaksi']) }));
  await page.goto('/pedagang/kas/shift');
  await expect(page.getByText('Riwayat shift hanya bisa dilihat pemilik lapak.')).toBeVisible();
  expect(calls.some((c) => c.path.endsWith('/shifts'))).toBe(false);
});

test('an expense paid by transfer or QRIS says so, and one paid in cash sends no channel', async ({ page }) => {
  const calls = await mockApi(page, merchantRoutes({
    [`POST ${storePath('/expenses')}`]: (request) => {
      const body = request.postDataJSON() as { category: string; amount: number; channel?: string };
      // The app's day is Jakarta's; UTC's differs from it between 00:00 and 07:00 WIB.
      return { status: 201, body: apiSchema.expense.parse({
        id: '00000000-0000-4000-8000-0000000000e1', category: body.category, amount: body.amount, note: null, date: new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date()),
        channel: body.channel ?? 'tunai', voidedAt: null, createdAt: new Date().toISOString(),
      }) };
    },
  }));
  await page.goto('/pedagang/kas');
  for (const channel of ['Uang tunai', 'Transfer atau QRIS'] as const) {
    await page.getByRole('button', { name: 'Catat pengeluaran' }).click();
    const dialog = page.locator('dialog[open]');
    await expect(dialog.getByRole('radio', { name: /Uang tunai/ })).toBeChecked();
    await dialog.getByRole('radio', { name: 'Listrik dan air' }).check();
    await dialog.getByRole('radio', { name: new RegExp(channel) }).check();
    await dialog.getByLabel('Nominal pengeluaran').fill('80000');
    await dialog.getByRole('button', { name: 'Simpan pengeluaran' }).click();
    await expect(dialog).toBeHidden();
  }
  const posts = calls.filter((c) => c.method === 'POST' && c.path.endsWith('/expenses')).map((c) => c.body);
  expect(posts).toEqual([{ category: 'listrik_air', amount: 80_000 }, { category: 'listrik_air', amount: 80_000, channel: 'non_tunai' }]);
});
