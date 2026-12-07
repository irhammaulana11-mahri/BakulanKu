import { apiSchema } from '@bakulanku/shared';
import { expect, test } from '@playwright/test';
import type { ResponseOf } from '@/lib/api';
import { checkScreen, SCREENSHOTS } from './checks';
import { mockApi, ok, uuid, type Responder } from './mock-api';

const STORE_ID = uuid(1);
const TODAY = new Date().toLocaleDateString('en-CA');
const ENTRY_ORDER_ID = uuid(401);
const ENTRY_EXPENSE_ID = uuid(402);
const ENTRY_REVERSAL_ID = uuid(403);
const EXPENSE_ID = uuid(501);
const NEW_EXPENSE_ID = uuid(502);

function meWithPermissions(permissions: string[], role: 'pemilik' | 'karyawan' = 'pemilik') {
  return ok(apiSchema.meResponse, {
    user: { id: uuid(99), name: 'Bu Siti', phone: '+6281234567890', isPlatformAdmin: false },
    stores: [
      {
        storeId: STORE_ID,
        slug: 'lapak-bu-siti',
        name: 'Lapak Bu Siti',
        role,
        permissions,
        plan: 'pedagang',
        trialEndsAt: null,
      },
    ],
  });
}

const SUMMARY = {
  date: TODAY,
  moneyIn: 145_000,
  moneyOut: 25_000,
  net: 120_000,
  unpaidOrders: 38_000,
};

const ENTRIES = {
  items: [
    {
      id: ENTRY_ORDER_ID,
      direction: 'masuk' as const,
      amount: 145_000,
      source: 'pesanan' as const,
      channel: 'tunai' as const,
      orderId: uuid(701),
      expenseId: null,
      reversesId: null,
      description: 'Pesanan #BK-1042',
      date: TODAY,
      createdAt: `${TODAY}T02:00:00.000Z`,
    },
    {
      id: ENTRY_EXPENSE_ID,
      direction: 'keluar' as const,
      amount: 25_000,
      source: 'pengeluaran' as const,
      channel: null,
      orderId: null,
      expenseId: EXPENSE_ID,
      reversesId: null,
      description: 'Beli kantong plastik & es',
      date: TODAY,
      createdAt: `${TODAY}T01:30:00.000Z`,
    },
  ],
  nextCursor: null,
};

const EXPENSES = {
  items: [
    {
      id: EXPENSE_ID,
      category: 'lainnya' as const,
      amount: 25_000,
      note: 'Beli kantong plastik & es',
      date: TODAY,
      voidedAt: null,
      createdAt: `${TODAY}T01:30:00.000Z`,
    },
  ],
  nextCursor: null,
};

function cashRoutes(overrides: Record<string, Responder> = {}): Record<string, Responder> {
  return {
    'GET /v1/me': () => meWithPermissions(['kas.lihat_laporan', 'pengeluaran.catat', 'kas.koreksi']),
    [`GET /v1/merchant/stores/${STORE_ID}/cash/summary`]: () => ok(apiSchema.cashSummary, SUMMARY),
    [`GET /v1/merchant/stores/${STORE_ID}/cash/entries`]: () => ok(apiSchema.cashEntryList, ENTRIES),
    [`GET /v1/merchant/stores/${STORE_ID}/expenses`]: () => ok(apiSchema.expenseList, EXPENSES),
    ...overrides,
  };
}

test.describe('merchant cash book & expenses (T26)', () => {
  test('shows daily cash summary, cash book entries, and records a new expense with Idempotency-Key', async ({ page }) => {
    const keys: string[] = [];
    let currentSummary = SUMMARY;
    let currentExpenses: ResponseOf<'listExpenses'>['items'] = EXPENSES.items;

    await mockApi(page, cashRoutes({
      [`GET /v1/merchant/stores/${STORE_ID}/cash/summary`]: () => ok(apiSchema.cashSummary, currentSummary),
      [`GET /v1/merchant/stores/${STORE_ID}/expenses`]: () => ok(apiSchema.expenseList, { items: currentExpenses, nextCursor: null }),
      [`POST /v1/merchant/stores/${STORE_ID}/expenses`]: (request) => {
        keys.push(request.headers()['idempotency-key'] ?? '');
        const body = apiSchema.expenseBody.parse(request.postDataJSON());
        const created = {
          id: NEW_EXPENSE_ID,
          category: body.category,
          amount: body.amount,
          note: body.note ?? null,
          date: body.date ?? TODAY,
          voidedAt: null,
          createdAt: `${TODAY}T03:00:00.000Z`,
        };
        currentExpenses = [created, ...currentExpenses];
        currentSummary = {
          ...currentSummary,
          moneyOut: currentSummary.moneyOut + body.amount,
          net: currentSummary.net - body.amount,
        };
        return ok(apiSchema.expense, created, 201);
      },
    }));

    await page.goto('/pedagang/kas');
    await expect(page.getByRole('heading', { level: 1, name: 'Kas' })).toBeVisible();
    await expect(page.getByText('Rp145.000').first()).toBeVisible();
    await expect(page.getByText('Rp25.000').first()).toBeVisible();
    await expect(page.getByText('Rp120.000').first()).toBeVisible();
    await expect(page.getByText('Rp38.000').first()).toBeVisible();

    await checkScreen(page);
    await page.screenshot({ path: `${SCREENSHOTS}/pedagang-kas-360.png`, fullPage: true });

    // Record an expense.
    await page.getByRole('button', { name: 'Catat pengeluaran' }).click();
    const dialog = page.locator('dialog[open]');
    await dialog.getByRole('radio', { name: 'Retribusi' }).check();
    await dialog.getByLabel('Nominal pengeluaran').fill('5000');
    await dialog.getByLabel('Catatan').fill('Retribusi harian');
    await checkScreen(page, 'dialog[open]');
    await page.screenshot({ path: `${SCREENSHOTS}/pedagang-pengeluaran-360.png`, fullPage: true });
    await dialog.getByRole('button', { name: 'Simpan pengeluaran' }).click();

    await expect(dialog).toBeHidden();
    await expect(page.getByText('Rp30.000').first()).toBeVisible();
    expect(keys).toHaveLength(1);
    expect(keys[0]!.length).toBeGreaterThanOrEqual(8);

    // Switch to Expenses tab to see the newly added expense.
    await page.getByRole('radio', { name: 'Pengeluaran' }).check();
    await expect(page.getByText('Retribusi harian')).toBeVisible();
  });

  test('owner can reverse a non-expense cash entry with a reason', async ({ page }) => {
    let currentEntries: ResponseOf<'listCashEntries'>['items'] = ENTRIES.items;
    await mockApi(page, cashRoutes({
      [`GET /v1/merchant/stores/${STORE_ID}/cash/entries`]: () => ok(apiSchema.cashEntryList, { items: currentEntries, nextCursor: null }),
      [`POST /v1/merchant/stores/${STORE_ID}/cash/entries/${ENTRY_ORDER_ID}/reverse`]: (request) => {
        const body = apiSchema.reasonBody.parse(request.postDataJSON());
        expect(body.reason).toBe('Salah catat nominal');
        const reversal = {
          id: ENTRY_REVERSAL_ID,
          direction: 'keluar' as const,
          amount: 145_000,
          source: 'koreksi' as const,
          channel: 'tunai' as const,
          orderId: uuid(701),
          expenseId: null,
          reversesId: ENTRY_ORDER_ID,
          description: body.reason,
          date: TODAY,
          createdAt: `${TODAY}T04:00:00.000Z`,
        };
        currentEntries = [reversal, ...currentEntries];
        return ok(apiSchema.cashEntry, reversal, 201);
      },
    }));

    await page.goto('/pedagang/kas');
    await page.getByRole('button', { name: 'Koreksi' }).click();
    const dialog = page.locator('dialog[open]');
    await dialog.getByLabel('Alasan koreksi').fill('Salah catat nominal');
    await checkScreen(page, 'dialog[open]');
    await dialog.getByRole('button', { name: 'Buat transaksi pembalik' }).click();

    await expect(dialog).toBeHidden();
    await expect(page.getByText('Salah catat nominal')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Koreksi' })).toHaveCount(0);
  });

  test('staff with pengeluaran.catat only never calls cash report endpoints and sees no cash report', async ({ page }) => {
    const calls = await mockApi(page, cashRoutes({
      'GET /v1/me': () => meWithPermissions(['pengeluaran.catat'], 'karyawan'),
    }));

    await page.goto('/pedagang/kas');
    await expect(page.getByRole('button', { name: 'Catat pengeluaran' })).toBeVisible();
    await expect(page.getByText('Beli kantong plastik & es')).toBeVisible();
    await expect(page.getByText('Uang masuk')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Batalkan' })).toHaveCount(0);
    expect(calls.some((c) => c.key.includes('/cash/'))).toBe(false);
    await checkScreen(page);
  });
});
