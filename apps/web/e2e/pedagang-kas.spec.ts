import { apiSchema } from '@bakulanku/shared';
import { expect, test } from '@playwright/test';
import type { ResponseOf } from '@/lib/api';
import { todayIsoDate } from '@/lib/merchant/cash';
import { checkScreen, SCREENSHOTS } from './checks';
import { mockApi, ok, OTP_SENT, refused, uuid, type Responder } from './mock-api';

const STORE_ID = uuid(1);
const TODAY = todayIsoDate();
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
      channel: 'tunai' as const,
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
  test('shows daily cash summary, retries expense with same Idempotency-Key, and voids an expense', async ({ page }) => {
    const keys: string[] = [];
    let attempt = 0;
    let currentSummary = SUMMARY;
    let currentExpenses: ResponseOf<'listExpenses'>['items'] = EXPENSES.items;

    await mockApi(page, cashRoutes({
      [`GET /v1/merchant/stores/${STORE_ID}/cash/summary`]: () => ok(apiSchema.cashSummary, currentSummary),
      [`GET /v1/merchant/stores/${STORE_ID}/expenses`]: () => ok(apiSchema.expenseList, { items: currentExpenses, nextCursor: null }),
      [`POST /v1/merchant/stores/${STORE_ID}/expenses`]: (request) => {
        attempt += 1;
        keys.push(request.headers()['idempotency-key'] ?? '');
        if (attempt === 1) {
          return refused(503, 'server_sibuk', 'Koneksi sedang sibuk, coba simpan lagi.');
        }
        const body = apiSchema.expenseBody.parse(request.postDataJSON());
        const created = {
          id: NEW_EXPENSE_ID,
          category: body.category,
          amount: body.amount,
          note: body.note ?? null,
          date: body.date ?? TODAY,
          channel: body.channel ?? 'tunai',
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
      [`POST /v1/merchant/stores/${STORE_ID}/expenses/${NEW_EXPENSE_ID}/void`]: (request) => {
        const body = apiSchema.reasonBody.parse(request.postDataJSON());
        expect(body.reason).toBe('Salah input nominal');
        currentExpenses = currentExpenses.map((e) =>
          e.id === NEW_EXPENSE_ID ? { ...e, voidedAt: `${TODAY}T03:05:00.000Z` } : e,
        );
        return ok(apiSchema.expense, currentExpenses.find((e) => e.id === NEW_EXPENSE_ID)!);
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

    // Record an expense: fail first (503), then retry with the exact same Idempotency-Key.
    await page.getByRole('button', { name: 'Catat pengeluaran' }).click();
    const dialog = page.locator('dialog[open]');
    await dialog.getByRole('radio', { name: 'Retribusi' }).check();
    await dialog.getByLabel('Nominal pengeluaran').fill('5000');
    await dialog.getByLabel('Catatan').fill('Retribusi harian');
    await checkScreen(page, 'dialog[open]');
    await page.screenshot({ path: `${SCREENSHOTS}/pedagang-pengeluaran-360.png`, fullPage: true });

    await dialog.getByRole('button', { name: 'Simpan pengeluaran' }).click();
    await expect(dialog.getByText('Koneksi sedang sibuk, coba simpan lagi.')).toBeVisible();
    await dialog.getByRole('button', { name: 'Simpan pengeluaran' }).click();

    await expect(dialog).toBeHidden();
    await expect(page.getByText('Rp30.000').first()).toBeVisible();
    expect(keys).toHaveLength(2);
    expect(keys[0]!.length).toBeGreaterThanOrEqual(8);
    expect(keys[0]).toBe(keys[1]);

    // Switch to Expenses tab and void the newly added expense.
    await page.getByRole('tab', { name: /Pengeluaran/ }).click();
    await expect(page.getByText('Retribusi harian')).toBeVisible();
    const newRow = page.locator('li', { hasText: 'Retribusi harian' });
    await newRow.getByRole('button', { name: /Batalkan/ }).click();
    const voidDialog = page.locator('dialog[open]');
    await expect(voidDialog).toContainText('Retribusi Rp5.000');
    await voidDialog.getByLabel('Alasan pembatalan').fill('Salah input nominal');
    await voidDialog.getByRole('button', { name: 'Ya, batalkan pengeluaran' }).click();
    await expect(voidDialog).toBeHidden();
    await expect(newRow.getByText('Dibatalkan')).toBeVisible();
  });

  test('switches dates cleanly without leaking previous day summary and supports pagination', async ({ page }) => {
    await mockApi(page, cashRoutes({
      [`GET /v1/merchant/stores/${STORE_ID}/cash/summary`]: (_req, url) => {
        const d = url.searchParams.get('date');
        if (d === TODAY) return ok(apiSchema.cashSummary, SUMMARY);
        return ok(apiSchema.cashSummary, { date: d!, moneyIn: 0, moneyOut: 0, net: 0, unpaidOrders: 38_000 });
      },
      [`GET /v1/merchant/stores/${STORE_ID}/cash/entries`]: (_req, url) => {
        const from = url.searchParams.get('from');
        const cursor = url.searchParams.get('cursor');
        if (from !== TODAY) return ok(apiSchema.cashEntryList, { items: [], nextCursor: null });
        if (!cursor) return ok(apiSchema.cashEntryList, { items: [ENTRIES.items[0]!], nextCursor: '1' });
        return ok(apiSchema.cashEntryList, { items: [ENTRIES.items[1]!], nextCursor: null });
      },
    }));

    await page.goto('/pedagang/kas');
    await expect(page.getByText('Pesanan #BK-1042')).toBeVisible();
    await page.getByRole('button', { name: 'Muat lagi' }).click();
    await expect(page.getByText('Beli kantong plastik & es')).toBeVisible();

    await page.getByRole('button', { name: 'Hari sebelumnya' }).click();
    await expect(page.getByText('Belum ada transaksi kas')).toBeVisible();
    await expect(page.getByText('Bersih hari ini')).toHaveCount(0);
    await expect(page.getByText('Rp145.000')).toHaveCount(0);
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

  const NEEDS_CODE = () => refused(403, 'reauth_required', 'Konfirmasi dulu dengan kode WhatsApp yang kami kirim ke nomor Anda.');

  test('a sensitive action asks for a WhatsApp code, then goes through on its own, once', async ({ page }) => {
    const reverseKeys: string[] = [];
    const codeRequests: string[] = [];
    let confirmed = false;
    const reversal = {
      id: ENTRY_REVERSAL_ID, direction: 'keluar' as const, amount: 145_000, source: 'koreksi' as const, channel: 'tunai' as const,
      orderId: uuid(701), expenseId: null, reversesId: ENTRY_ORDER_ID, description: 'Salah catat nominal', date: TODAY,
      createdAt: `${TODAY}T04:00:00.000Z`,
    };
    await mockApi(page, cashRoutes({
      'POST /v1/auth/reauth/request': () => { codeRequests.push('x'); return ok(apiSchema.otpSent, OTP_SENT); },
      'POST /v1/auth/reauth/verify': (request) => {
        if (apiSchema.reauthBody.parse(request.postDataJSON()).code !== '123456') return refused(400, 'kode_salah', 'Kode salah. Masih bisa coba 4 kali lagi.');
        confirmed = true;
        return ok(apiSchema.reauthDone, { reauthUntil: `${TODAY}T04:05:00.000Z` });
      },
      [`POST /v1/merchant/stores/${STORE_ID}/cash/entries/${ENTRY_ORDER_ID}/reverse`]: (request) => {
        reverseKeys.push(request.headers()['idempotency-key'] ?? '');
        return confirmed ? ok(apiSchema.cashEntry, reversal, 201) : NEEDS_CODE();
      },
    }));

    await page.goto('/pedagang/kas');
    await page.getByRole('button', { name: 'Koreksi' }).click();
    const form = page.locator('dialog[open]');
    await form.getByLabel('Alasan koreksi').fill('Salah catat nominal');
    await form.getByRole('button', { name: 'Buat transaksi pembalik' }).click();

    const confirm = page.locator('dialog[open]', { hasText: 'Verifikasi Keamanan' });
    await expect(confirm.getByLabel('Kode 6 angka')).toBeVisible();
    await checkScreen(page, 'dialog[open]:has-text("Verifikasi Keamanan")');
    await confirm.getByLabel('Kode 6 angka').fill('000000');
    await confirm.getByRole('button', { name: 'Konfirmasi' }).click();
    await expect(confirm.getByText('Kode salah. Masih bisa coba 4 kali lagi.')).toBeVisible();
    await confirm.getByLabel('Kode 6 angka').fill('123456');
    await confirm.getByRole('button', { name: 'Konfirmasi' }).click();

    await expect(page.getByRole('heading', { name: 'Verifikasi Keamanan' })).toBeHidden();
    await expect(form).toBeHidden();
    expect(codeRequests).toHaveLength(1);
    expect(reverseKeys).toHaveLength(2);
    expect(reverseKeys[0]).toBe(reverseKeys[1]); // the same try, so it can only happen once
  });

  test('closing the confirmation leaves the action undone and says why', async ({ page }) => {
    let tries = 0;
    await mockApi(page, cashRoutes({
      'POST /v1/auth/reauth/request': () => ok(apiSchema.otpSent, OTP_SENT),
      [`POST /v1/merchant/stores/${STORE_ID}/cash/entries/${ENTRY_ORDER_ID}/reverse`]: () => { tries += 1; return NEEDS_CODE(); },
    }));

    await page.goto('/pedagang/kas');
    await page.getByRole('button', { name: 'Koreksi' }).click();
    const form = page.locator('dialog[open]');
    await form.getByLabel('Alasan koreksi').fill('Salah catat nominal');
    await form.getByRole('button', { name: 'Buat transaksi pembalik' }).click();

    const confirm = page.locator('dialog[open]', { hasText: 'Verifikasi Keamanan' });
    await confirm.getByRole('button', { name: 'Batal' }).click();
    await expect(page.getByRole('heading', { name: 'Verifikasi Keamanan' })).toBeHidden();
    await expect(form).toContainText('Konfirmasi dulu dengan kode WhatsApp');
    expect(tries).toBe(1);
  });

  test('a session that ended while working says so, keeps what was typed and offers to sign in again', async ({ page }) => {
    await mockApi(page, cashRoutes({
      [`POST /v1/merchant/stores/${STORE_ID}/cash/entries/${ENTRY_ORDER_ID}/reverse`]: () =>
        refused(401, 'perlu_masuk', 'Sesi Anda sudah berakhir. Silakan masuk lagi.'),
    }));

    await page.goto('/pedagang/kas');
    await page.getByRole('button', { name: 'Koreksi' }).click();
    const form = page.locator('dialog[open]');
    await form.getByLabel('Alasan koreksi').fill('Salah catat nominal');
    await form.getByRole('button', { name: 'Buat transaksi pembalik' }).click();

    const ended = page.locator('dialog[open]', { hasText: 'Sesi Anda sudah berakhir' }).last();
    await expect(ended.getByRole('heading', { name: 'Sesi Anda sudah berakhir' })).toBeVisible();
    await checkScreen(page, 'dialog[open]:has-text("Demi keamanan")');
    await expect(ended.getByRole('link', { name: 'Masuk lagi' })).toHaveAttribute('href', '/masuk?next=%2Fpedagang%2Fkas');
    await ended.getByRole('button', { name: 'Tutup dulu' }).click();

    await expect(page.getByRole('heading', { name: 'Sesi Anda sudah berakhir' })).toBeHidden();
    await expect(form.getByLabel('Alasan koreksi')).toHaveValue('Salah catat nominal');
  });

  test('a session replaced by a sign-in on another device says so, and offers to sign in again', async ({ page }) => {
    await mockApi(page, cashRoutes({
      [`POST /v1/merchant/stores/${STORE_ID}/cash/entries/${ENTRY_ORDER_ID}/reverse`]: () =>
        refused(401, 'sesi_diganti', 'Akun Anda masuk di perangkat lain. Silakan masuk lagi.'),
    }));

    await page.goto('/pedagang/kas');
    await page.getByRole('button', { name: 'Koreksi' }).click();
    const form = page.locator('dialog[open]');
    await form.getByLabel('Alasan koreksi').fill('Salah catat nominal');
    await form.getByRole('button', { name: 'Buat transaksi pembalik' }).click();

    const ended = page.locator('dialog[open]', { hasText: 'Akun Anda masuk di perangkat lain' }).last();
    await expect(ended.getByRole('heading', { name: 'Akun Anda masuk di perangkat lain' })).toBeVisible();
    await expect(ended).toContainText('hanya bisa dipakai di satu perangkat');
    await expect(ended).not.toContainText('keluar otomatis bila lama tidak dipakai');
    await expect(ended.getByRole('link', { name: 'Masuk lagi' })).toHaveAttribute('href', '/masuk?next=%2Fpedagang%2Fkas');
    await ended.getByRole('button', { name: 'Tutup dulu' }).click();
    await expect(form.getByLabel('Alasan koreksi')).toHaveValue('Salah catat nominal');
  });

  test('staff with pengeluaran.catat only never calls cash report endpoints and sees no cash report', async ({ page }) => {
    const calls = await mockApi(page, cashRoutes({
      'GET /v1/me': () => meWithPermissions(['pengeluaran.catat'], 'karyawan'),
    }));

    await page.goto('/pedagang/kas');
    await expect(page.getByRole('button', { name: 'Catat pengeluaran' })).toBeVisible();
    await expect(page.getByText('Beli kantong plastik & es')).toBeVisible();
    await expect(page.getByText('Uang masuk', { exact: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Batalkan' })).toHaveCount(0);
    expect(calls.some((c) => c.key.includes('/cash/'))).toBe(false);
    await checkScreen(page);
  });
});
