import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { billingCycle } from '../../../packages/db/src/schema';
import { apiSchema as s, BILLING_CYCLES, GRANTABLE_PERMISSIONS, SUPPORT_ACCESS_MAX_HOURS } from '@bakulanku/shared';
import { Writable } from 'node:stream';
import { buildApp } from '../src/app';
import { renderApiDoc, renderOpenApi } from '../src/openapi';
import { contract } from '../src/routes/contract';
import { createTestRedis } from './redis';

const app = await buildApp();
beforeAll(() => app.ready());
afterAll(() => app.close());

describe('API contract', () => {
  it('serves a health check', async () => {
    const response = await app.inject('/health');
    expect(response.statusCode).toBe(200);
    expect(response.headers['x-content-type-options']).toBe('nosniff');
  });

  it('covers the MVP scope', () => {
    const routes = contract.map((r) => `${r.method} ${r.url}`);
    for (const expected of [
      'POST /v1/auth/otp/request', 'POST /v1/auth/otp/verify',
      'POST /v1/merchant-registrations', 'POST /v1/admin/merchant-registrations/:registrationId/approve',
      'GET /v1/stores/:slug', 'GET /v1/stores/:slug/products',
      'POST /v1/stores/:slug/orders', 'POST /v1/merchant/stores/:storeId/orders/:orderId/confirm-price',
      'POST /v1/merchant/stores/:storeId/orders/:orderId/status', 'POST /v1/merchant/stores/:storeId/pickups',
      'POST /v1/merchant/stores/:storeId/expenses', 'GET /v1/merchant/stores/:storeId/cash/entries',
      'PUT /v1/merchant/stores/:storeId/daily-prices',
    ]) expect(routes).toContain(expected);
  });

  it('covers the admin store and user views (W-07a), read only and without finance data', () => {
    const admin = contract.filter((r) => /^\/v1\/admin\/(stores|users)/.test(r.url) && !/support-access|orders-today|subscription|invoices/.test(r.url));
    expect(admin.map((r) => `${r.method} ${r.url}`).sort()).toEqual([
      'DELETE /v1/admin/stores/:targetStoreId/reviews/:reviewId',
      'GET /v1/admin/stores', 'GET /v1/admin/stores/:targetStoreId', 'GET /v1/admin/stores/:targetStoreId/reviews',
      'GET /v1/admin/users', 'GET /v1/admin/users/:userId',
      'POST /v1/admin/stores/:targetStoreId/status',
    ]);
    for (const route of admin) expect(route.auth).toBe('admin');
    const shown = JSON.stringify([s.adminStoreList, s.adminStore, s.adminUserList, s.adminUser].map((schema) => z.toJSONSchema(schema)));
    expect(shown).not.toMatch(/bank|rekening|cash|kas|balance|saldo|revenue|omzet|receivable|piutang/i);
  });

  it('covers prices, the platform account and manual invoices (W-07d 3b): admin only, every change with a ticket and a reason', () => {
    const routes = contract.filter((r) => /^\/v1\/admin\/(platform|stores\/:targetStoreId\/invoices)/.test(r.url));
    expect(routes.map((r) => `${r.method} ${r.url}`).sort()).toEqual([
      'GET /v1/admin/platform/bank-account', 'GET /v1/admin/platform/prices',
      'POST /v1/admin/stores/:targetStoreId/invoices', 'POST /v1/admin/stores/:targetStoreId/invoices/:invoiceId/cancel',
      'POST /v1/admin/stores/:targetStoreId/invoices/:invoiceId/mark-paid',
      'PUT /v1/admin/platform/bank-account', 'PUT /v1/admin/platform/prices',
    ]);
    for (const route of routes) expect(route.auth).toBe('admin');
    for (const route of routes.filter((r) => r.method !== 'GET')) {
      expect(JSON.stringify(z.toJSONSchema(route.body as z.ZodType))).toMatch(/ticketNumber/);
      expect(route.rateLimit).toBeDefined();
    }
    // The amount of an invoice is never typed by the admin.
    expect(Object.keys((s.invoiceCreateBody as z.ZodObject).shape)).not.toContain('amount');
  });

  it('gives the owner the billing page behind the subscription permission, which employees cannot be given', () => {
    const route = contract.find((r) => r.url === '/v1/merchant/stores/:storeId/billing');
    expect(route?.method).toBe('GET');
    expect(route?.permission).toBe('langganan.kelola');
    expect(GRANTABLE_PERMISSIONS as readonly string[]).not.toContain('langganan.kelola');
  });

  it('covers support access (W-18): a ticket and a reason to open it, then counts only', () => {
    const routes = contract.filter((r) => /support-access|orders-today/.test(r.url));
    expect(routes.map((r) => `${r.method} ${r.url}`).sort()).toEqual([
      'GET /v1/admin/stores/:targetStoreId/orders-today', 'GET /v1/admin/stores/:targetStoreId/support-access',
      'POST /v1/admin/stores/:targetStoreId/support-access',
    ]);
    for (const route of routes) expect(route.auth).toBe('admin');
    const shown = JSON.stringify([s.supportAccess, s.supportAccessState, s.adminStoreOrdersToday].map((schema) => z.toJSONSchema(schema)));
    expect(shown).not.toMatch(/bank|rekening|cash|kas|balance|saldo|revenue|omzet|receivable|piutang|buyer|pembeli|amount|price/i);
  });

  it('keeps the longest support access equal to the database check', () => {
    const migrations = readdirSync(path.resolve(__dirname, '../../../packages/db/migrations')).filter((f) => f.endsWith('.sql'));
    const sql = migrations.map((f) => readFileSync(path.resolve(__dirname, '../../../packages/db/migrations', f), 'utf8')).join('\n');
    const hours = /akses_maks_8_jam[^;]*interval '(\d+) hours'/.exec(sql);
    expect(hours?.[1]).toBe(String(SUPPORT_ACCESS_MAX_HOURS));
  });

  it('covers plan and billing of a store for the admin (W-07d, stage 1): one read, one audited change', () => {
    const routes = contract.filter((r) => /\/subscription/.test(r.url));
    expect(routes.map((r) => `${r.method} ${r.url}`).sort()).toEqual([
      'GET /v1/admin/stores/:targetStoreId/subscription', 'POST /v1/admin/stores/:targetStoreId/subscription/change',
    ]);
    for (const route of routes) expect(route.auth).toBe('admin');
    const change = routes.find((r) => r.method === 'POST')!;
    expect(change.rateLimit).toBeDefined();
    // The body carries a reason and a ticket, and nothing that could move money or touch another part of the store.
    const fields = Object.keys((z.toJSONSchema(s.subscriptionChangeBody) as { properties: object }).properties).sort();
    expect(fields).toEqual(['cycle', 'periodEndsAt', 'plan', 'reason', 'ticketNumber', 'trialEndsAt']);
    // Plan and billing are read through `canUse()`/`effectivePlan` only: this route must not name a feature or permission.
    for (const route of routes) { expect(route.feature).toBeUndefined(); expect(route.permission).toBeUndefined(); }
  });

  it('shows an admin the plan and the invoices, and no payment provider data or personal data', () => {
    const shown = JSON.stringify([s.adminSubscription, s.adminInvoice].map((schema) => z.toJSONSchema(schema)));
    expect(shown).not.toMatch(/providerReference|referensi|phone|nomor|bank|rekening|pembeli|buyer|cash|kas/i);
  });

  it('keeps the billing cycles of the API and of the database the same', () => {
    expect([...BILLING_CYCLES]).toEqual([...billingCycle.enumValues]);
  });

  it('covers re-authentication (W-17d): for a signed-in user, a code to their own phone, no phone in the body', () => {
    const routes = contract.filter((r) => r.url.startsWith('/v1/auth/reauth'));
    expect(routes.map((r) => `${r.method} ${r.url}`).sort()).toEqual(['POST /v1/auth/reauth/request', 'POST /v1/auth/reauth/verify']);
    for (const route of routes) expect(route.auth).toBe('session');
    expect(JSON.stringify(z.toJSONSchema(s.reauthBody))).not.toMatch(/phone/i);
    for (const route of routes) expect(route.rateLimit).toBeDefined();
    // The code goes to the phone of the signed-in user: asking for it takes no body at all, so nobody can add a phone to it.
    expect(routes.find((r) => r.url.endsWith('/request'))!.body).toBeUndefined();
  });

  it('covers the CR-01 phase 1 scope', () => {
    const permissions = Object.fromEntries(contract.map((r) => [`${r.method} ${r.url.replace('/v1/merchant/stores/:storeId', 'M')}`,
      r.permission ?? r.auth]));
    expect(permissions).toMatchObject({
      'POST /v1/orders/:orderId/substitutions': 'orderToken',
      'POST M/orders/:orderId/accept': 'pesanan.proses',
      'POST M/orders/:orderId/items/:itemId/withdraw-substitute': 'pesanan.konfirmasi_harga',
      'GET M/categories': 'produk.lihat',
      'POST M/categories': 'produk.ubah',
      'PATCH M/categories/:categoryId': 'produk.ubah',
      'GET M/products/:productId/stock-movements': 'stok.lihat',
      'POST M/stock-adjustments': 'stok.opname',
      'GET M/settings': 'toko.pengaturan',
      'PATCH M/settings': 'toko.pengaturan',
      // Reading the masked account needs no code (owner only); changing it is a sensitive action that does (rule 4).
      'GET M/bank-account': 'toko.pengaturan',
      'PUT M/bank-account': 'rekening.ubah',
      // The store's own WhatsApp session: reading and testing is the owner's; setting or releasing it is sensitive (rule 4).
      'GET M/wa-settings': 'toko.pengaturan',
      'PUT M/wa-settings': 'wa.ubah',
      'DELETE M/wa-settings': 'wa.ubah',
      'POST M/wa-settings/test': 'toko.pengaturan',
      // Looking at the blocked numbers is the owner's settings; blocking and lifting a block are sensitive (rule 4).
      'GET M/blocked-numbers': 'toko.pengaturan',
      'POST M/blocked-numbers': 'toko.blokir_nomor',
      'DELETE M/blocked-numbers/:blockedId': 'toko.blokir_nomor',
    });
  });

  it('limits the WhatsApp session routes, answers 202 for the test, and has no key in the answer', () => {
    const wa = contract.filter((r) => r.url.includes('/wa-settings'));
    expect(wa.map((r) => `${r.method} ${r.url.split('/wa-settings')[1]}`).sort()).toEqual(['DELETE ', 'GET ', 'POST /test', 'PUT ']);
    for (const r of wa.filter((x) => x.method !== 'GET')) expect(r.rateLimit, `${r.method} ${r.url}`).toBeDefined();
    expect(wa.find((r) => r.url.endsWith('/test'))!.success.status).toBe(202);
    expect(JSON.stringify(z.toJSONSchema(s.waSettings)).toLowerCase()).not.toMatch(/apikey|secret|sealed|kunci/);
  });

  it('checks the plan for stock and names the features that depend on the fields sent', () => {
    const route = (method: string, suffix: string) => contract.find((r) => r.method === method && r.url.endsWith(suffix))!;
    expect(route('POST', '/stock-adjustments').feature).toBe('basic_stock');
    expect(route('POST', '/stock-adjustments').headers).toBeDefined();
    for (const method of ['POST', 'PATCH'])
      expect(route(method, method === 'POST' ? '/products' : '/products/:productId').fieldFeatures)
        .toEqual(['multi_unit', 'wholesale_price']);
  });

  it('declares a permission on every merchant route', () => {
    for (const route of contract.filter((r) => r.url.startsWith('/v1/merchant/'))) {
      expect(route.auth, route.url).toBe('session');
      expect(route.permission, route.url).toBeDefined();
    }
  });

  it('keeps sensitive actions behind owner-only permissions', () => {
    const permissionOf = (suffix: string) =>
      contract.find((r) => r.url.startsWith('/v1/merchant/') && r.url.endsWith(suffix))?.permission;
    expect(permissionOf('orders/:orderId/cancel')).toBe('pesanan.batalkan');
    expect(permissionOf('expenses/:expenseId/void')).toBe('kas.koreksi');
    expect(permissionOf('cash/entries/:entryId/reverse')).toBe('kas.koreksi');
  });

  it('rejects invalid input before reaching a handler', async () => {
    const bad = await app.inject({ method: 'POST', url: '/v1/auth/otp/request', payload: { phone: '123' } });
    expect(bad.statusCode).toBe(400);
    expect(bad.json().error.code).toBe('input_tidak_valid');
    const extra = await app.inject({
      method: 'POST', url: '/v1/stores/sayur-bu-siti/orders', headers: { 'idempotency-key': 'abcdefgh' },
      payload: { buyerName: 'Bu Sri', buyerPhone: '081234562210', items: [{ productId: crypto.randomUUID(), unitId: crypto.randomUUID(), quantity: '1', unitPrice: 1 }] },
    });
    expect(extra.statusCode).toBe(400);
  });

  it('answers unimplemented routes honestly', async () => {
    const response = await app.inject({ method: 'POST', url: '/v1/auth/otp/request', payload: { phone: '081234562210' } });
    expect(response.statusCode).toBe(501);
  });

  it('rate-limits the public store routes that a guessable slug could be used to scrape (W-18)', () => {
    for (const url of ['/v1/search/stores', '/v1/stores/:slug', '/v1/stores/:slug/products']) {
      expect(contract.find((r) => r.url === url)?.rateLimit, url).toEqual({ max: 60, timeWindow: '1 minute' });
    }
  });

  it('rate-limits OTP requests per IP across API instances, through Redis', async () => {
    const t = createTestRedis();
    const options = { redis: t.redis, rateLimitNamespace: t.prefix };
    const [one, two] = [await buildApp(options), await buildApp(options)];
    const send = (app: typeof one) =>
      app.inject({ method: 'POST', url: '/v1/auth/otp/request', payload: { phone: '081234562210' } });
    const codes: number[] = [];
    for (let i = 0; i < 6; i++) codes.push((await send(i % 2 ? one : two)).statusCode);
    expect(codes.slice(0, 5)).not.toContain(429);
    expect(codes[5]).toBe(429);
    expect(await t.keys()).not.toEqual([]);
    await Promise.all([one.close(), two.close()]);
    await t.close();
  });

  it('never logs phone numbers, codes or cookies', async () => {
    let log = '';
    const logStream = new Writable({ write(chunk, _encoding, done) { log += chunk; done(); } });
    const logged = await buildApp({ logger: true, logStream });
    await logged.inject({
      method: 'POST', url: '/v1/auth/otp/verify', payload: { phone: '081234562210', code: '483920' },
      headers: { cookie: '__Host-bk_session=rahasia-sesi', 'x-order-token': 'rahasia-token' },
    });
    await logged.close();
    expect(log).not.toBe('');
    for (const secret of ['81234562210', '483920', 'rahasia-sesi', 'rahasia-token']) expect(log).not.toContain(secret);
  });

  it('generated docs are up to date (run `pnpm openapi`)', async () => {
    const read = (file: string) => readFileSync(path.resolve(import.meta.dirname, '../../../docs', file), 'utf8');
    expect(read('openapi.json')).toBe(await renderOpenApi());
    expect(read('api.md')).toBe(renderApiDoc());
  });
});
