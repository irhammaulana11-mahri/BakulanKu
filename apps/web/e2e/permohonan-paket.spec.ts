/** Plan requests: the owner asks, uploads proof and sends it; an admin approves or refuses. The plan changes only on approval. */
import { apiSchema } from '@bakulanku/shared';
import { expect, test } from '@playwright/test';
import { pageWidth } from './checks';
import { mockApi as mockAdmin, ok, refused, uuid, type Responder } from './mock-api';
import { checkA11y, fail, merchantRoutes, mockApi, scrollWidth, smallTargets, storePath, type Routes } from './support/merchant';

const SETTINGS = apiSchema.storeSettings.parse({ acceptsOnlineOrders: true, autoAccept: false, searchable: true, lowStockDigest: false, openingHours: null });
const BANK = apiSchema.bankAccount.parse({ configured: false, bankName: null, accountNumberMasked: null, accountHolder: null, updatedAt: null });
const BILLING = apiSchema.merchantBilling.parse({ plan: 'pemula', cycle: 'bulanan', periodEndsAt: null, invoices: [], payTo: null });
const PAY_TO = { bankName: 'BCA', accountNumber: '5550123456', accountHolder: 'PT Contoh' };
const PRICES = [{ plan: 'pedagang', cycle: 'bulanan', amount: 29000 }, { plan: 'pedagang', cycle: 'tahunan', amount: 290000 }, { plan: 'juragan', cycle: 'bulanan', amount: 59000 }];
const request = (extra: object = {}) => ({
  id: '00000000-0000-4000-8000-000000000071', plan: 'pedagang', cycle: 'bulanan', amount: 29000, status: 'menunggu_bukti',
  createdAt: '2026-12-12T03:00:00.000Z', reviewedAt: null, refusalReason: null, proofCount: 0, proofs: [], ...extra,
});
const list = (items: object[], payTo: object | null = null) => apiSchema.planRequestList.parse({ prices: PRICES, items, payTo });

const routes = (overrides: Routes = {}): Routes => merchantRoutes({
  [`GET ${storePath('/settings')}`]: () => SETTINGS,
  [`GET ${storePath('/bank-account')}`]: () => BANK,
  [`GET ${storePath('/billing')}`]: () => BILLING,
  ...overrides,
});

test.describe('pemilik', () => {
  test.use({ viewport: { width: 360, height: 740 } });

  test('picks a plan from the platform prices and asks for it, with nothing to type that sets a price', async ({ page }) => {
    const calls = await mockApi(page, routes({
      [`GET ${storePath('/billing/requests')}`]: () => list([]),
      // Wrapped in `body`: the answer has a `status` field, which the mock would take for an HTTP status.
      [`POST ${storePath('/billing/requests')}`]: () => ({ status: 201, body: request() }),
    }));
    await page.goto('/pedagang/lainnya?tab=langganan');
    await expect(page.getByRole('heading', { name: 'Ganti atau perpanjang paket' })).toBeVisible();
    const ask = page.getByRole('button', { name: 'Ajukan paket' });
    await expect(ask).toBeDisabled();
    // The yearly card tells how much it saves against twelve monthly payments; the monthly ones say nothing.
    await expect(page.locator('label', { hasText: /Pedagang\s*Tahunan/ })).toContainText(/Hemat Rp\s?58\.000 \(setara 2 bulan gratis\)/);
    await expect(page.locator('label', { hasText: /Pedagang\s*Bulanan/ })).not.toContainText('Hemat');
    await page.getByRole('radio', { name: /Juragan\s+Bulanan/ }).check();
    expect(await scrollWidth(page)).toBeLessThanOrEqual(360);
    expect(await smallTargets(page, 'section[aria-labelledby="plan-request-title"]')).toEqual([]);
    await ask.click();
    await expect.poll(() => calls.find((c) => c.method === 'POST')?.body).toEqual({ plan: 'juragan', cycle: 'bulanan' });
  });

  test('shows where to transfer, uploads proof, and sends it only once there is proof', async ({ page }) => {
    const proofs = [{ id: '00000000-0000-4000-8000-000000000081', contentType: 'application/pdf', size: 15, createdAt: '2026-12-12T03:05:00.000Z' }];
    let current = request();
    const sent: string[] = [];
    await mockApi(page, routes({
      [`GET ${storePath('/billing/requests')}`]: () => list([current], PAY_TO),
      [`POST ${storePath(`/billing/requests/${current.id}/proof`)}`]: () => { current = request({ proofCount: 1, proofs }); sent.push('proof'); return { status: 201, body: { proofId: uuid(9), proofCount: 1 } }; },
      [`POST ${storePath(`/billing/requests/${current.id}/submit`)}`]: () => { current = request({ status: 'menunggu_review', proofCount: 1, proofs }); sent.push('submit'); return { body: current }; },
    }));
    await page.goto('/pedagang/lainnya?tab=langganan');
    await expect(page.getByText('5550123456').last()).toBeVisible();
    await expect(page.getByText('Menunggu bukti transfer')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Kirim ke admin' })).toBeDisabled();
    await page.getByLabel('Pilih bukti transfer').setInputFiles({ name: 'bukti.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.7 contoh') });
    await expect(page.getByText(/Bukti transfer \(1\/\d+\)/)).toBeVisible();
    await page.getByRole('button', { name: /Bukti 1 \(PDF\)/ }).click();
    await expect(page.getByRole('link', { name: 'Buka PDF di tab baru' })).toHaveAttribute('href', /\/billing\/requests\/.*\/proof\/00000000-0000-4000-8000-000000000081$/);
    await page.getByRole('button', { name: 'Tutup', exact: true }).click();
    await page.getByRole('button', { name: 'Kirim ke admin' }).click();
    await expect(page.getByText('Sedang diperiksa admin')).toBeVisible();
    expect(sent).toEqual(['proof', 'submit']);
    await checkA11y(page);
  });

  test('says in words that a file is not a photo or a PDF, without asking the server', async ({ page }) => {
    await mockApi(page, routes({ [`GET ${storePath('/billing/requests')}`]: () => list([request()], PAY_TO) }));
    await page.goto('/pedagang/lainnya?tab=langganan');
    await page.getByLabel('Pilih bukti transfer').setInputFiles({ name: 'a.txt', mimeType: 'text/plain', buffer: Buffer.from('halo') });
    await expect(page.getByText('Pilih foto (JPEG, PNG, WebP) atau berkas PDF.')).toBeVisible();
  });

  test('shows the reason when a request was refused, and lets the owner ask again', async ({ page }) => {
    await mockApi(page, routes({
      [`GET ${storePath('/billing/requests')}`]: () => list([request({ status: 'ditolak', proofCount: 1, refusalReason: 'Jumlah transfer kurang dari harga paket' })]),
    }));
    await page.goto('/pedagang/lainnya?tab=langganan');
    await expect(page.getByText('Alasan: Jumlah transfer kurang dari harga paket')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Ajukan paket' })).toBeVisible();
  });

  test('says so when the answer is an error from the server', async ({ page }) => {
    await mockApi(page, routes({
      [`GET ${storePath('/billing/requests')}`]: () => list([]),
      [`POST ${storePath('/billing/requests')}`]: () => fail(409, 'permohonan_terbuka', 'Anda masih punya permohonan paket yang belum selesai. Selesaikan atau batalkan dulu.'),
    }));
    await page.goto('/pedagang/lainnya?tab=langganan');
    await page.getByRole('radio', { name: /Pedagang\s+Bulanan/ }).check();
    await page.getByRole('button', { name: 'Ajukan paket' }).click();
    await expect(page.getByText(/masih punya permohonan paket/)).toBeVisible();
  });
});

test.describe('admin', () => {
  test.use({ serviceWorkers: 'block', viewport: { width: 1365, height: 800 } });
  const admin = { id: uuid(1), name: 'Admin', phone: '+6281200000001', isPlatformAdmin: true };
  const item = (extra: object = {}) => ({
    ...request({ status: 'menunggu_review', proofCount: 1 }), storeId: uuid(10), storeName: 'Sayur Bu Sri',
    proofs: [{ id: uuid(9), contentType: 'application/pdf', size: 2000, createdAt: '2026-12-12T03:05:00.000Z' }], ...extra,
  });
  const base: Record<string, Responder> = {
    'GET /v1/me': () => ok(apiSchema.meResponse, { user: admin, stores: [] }),
    'GET /v1/admin/totp': () => ok(apiSchema.totpState, { verified: true }),
    // Not checked against the contract: only the counts that the shell reads are filled in.
    'GET /v1/admin/summary': () => ({ body: { stores: { trialsEndingIn7Days: 0 }, registrations: { waiting: 0 }, audit: { refusedToday: 0 } } }),
  };

  test('lists what waits for a look with the proof, approves after a confirmation, and refuses only with a reason', async ({ page }) => {
    let queue = [item()];
    const calls = await mockAdmin(page, {
      ...base,
      'GET /v1/admin/plan-requests': () => ok(apiSchema.adminPlanRequestList, { pending: queue.length, items: queue }),
      [`POST /v1/admin/plan-requests/${item().id}/approve`]: () => { queue = []; return ok(apiSchema.adminPlanRequest, item({ status: 'disetujui', reviewedAt: '2026-12-12T04:00:00.000Z' })); },
    });
    await page.goto('/admin/permohonan');
    await expect(page.getByRole('heading', { level: 1, name: 'Permohonan Paket' })).toBeVisible();
    await expect(page.getByText('Sayur Bu Sri')).toBeVisible();
    await page.getByRole('button', { name: 'Periksa', exact: true }).click();
    const drawer = page.getByRole('dialog');
    await expect(drawer.getByRole('link', { name: 'Buka PDF di tab baru' })).toHaveAttribute('href', `/api/v1/admin/plan-requests/${item().id}/proof/${uuid(9)}`);
    for (const name of ['Setujui', 'Tolak']) expect((await drawer.getByRole('button', { name, exact: true }).boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await drawer.getByRole('button', { name: 'Setujui' }).click();
    await expect(page.getByText(/sudah masuk ke rekening/)).toBeVisible();
    await page.getByRole('button', { name: 'Ya, setujui' }).click();
    await expect(page.getByText('Belum ada permohonan di sini.')).toBeVisible();
    expect(calls.some((c) => c.key.endsWith('/approve'))).toBe(true);
  });

  test('keeps the refuse button off until a reason is written, and shows what the server says', async ({ page }) => {
    await mockAdmin(page, {
      ...base,
      'GET /v1/admin/plan-requests': () => ok(apiSchema.adminPlanRequestList, { pending: 1, items: [item()] }),
      [`POST /v1/admin/plan-requests/${item().id}/refuse`]: () => refused(409, 'permohonan_sudah_selesai', 'Permohonan ini sudah selesai, jadi tidak bisa diubah lagi.'),
    });
    await page.goto('/admin/permohonan');
    await page.getByRole('button', { name: 'Periksa', exact: true }).click();
    await page.getByRole('button', { name: 'Tolak', exact: true }).click();
    const send = page.getByRole('button', { name: 'Tolak permohonan' });
    await expect(send).toBeDisabled();
    await page.getByLabel(/Alasan/).fill('Jumlah transfer kurang');
    await send.click();
    await expect(page.getByText('Permohonan ini sudah selesai')).toBeVisible();
    expect(await pageWidth(page)).toBeLessThanOrEqual(1365);
  });
});
