/** W-07d stage 1: an admin reads the plan and invoices of a store, and changes the plan by hand with a ticket and a reason. */
import { apiSchema } from '@bakulanku/shared';
import { desc, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as s from '../../../packages/db/src/schema';
import { createStoreWithData, createUser } from '../../../packages/db/test/fixtures';
import { createTestDatabase, type TestDatabase } from '../../../packages/db/test/setup';
import { buildApp } from '../src/app';
import { createOtpService } from '../src/otp';
import { contract, type RouteContract } from '../src/routes/contract';
import { createSession } from '../src/session';
import { proveAdmin } from './proven-admin';
import { createTestRedis } from './redis';

const WEB = 'https://bakulanku.test';
const REPORT: RouteContract = {
  method: 'GET', url: '/v1/merchant/stores/:storeId/tes-laporan', tag: 'Tes', summary: 'Rute tes yang butuh paket Pedagang',
  auth: 'session', permission: 'kas.lihat_laporan', feature: 'excel_export', success: { status: 200 },
};
const clock = { now: new Date('2026-12-09T05:00:00Z') };
let t: TestDatabase;
const r = createTestRedis();
let app: Awaited<ReturnType<typeof buildApp>>;
const cookies: Record<string, string> = {};
const stores: Record<string, string> = {};
let ip = 0;

/** One session per person at a given test time: an admin or employee who signs in again ends the one before, so a test reuses its session. */
const sessions = new Map<string, string>();
const cookieFor = async (userId: string) => {
  const key = `${userId}@${clock.now.getTime()}`;
  const known = sessions.get(key) ?? (await createSession(t.app.db, userId, clock.now)).token;
  sessions.set(key, known);
  return `__Host-bk_session=${known}`;
};
const call = (method: 'GET' | 'POST', url: string, cookie?: string, payload?: object) =>
  app.inject({ method, url, payload, headers: { origin: WEB, ...(cookie ? { cookie } : {}) }, remoteAddress: `10.7.0.${(++ip % 200) + 1}` });
const read = (storeId: string, cookie: string = cookies.admin!) => call('GET', `/v1/admin/stores/${storeId}/subscription`, cookie);
const BODY = { plan: 'pedagang', ticketNumber: 'TKT-2001', reason: 'Perpanjangan atas permintaan pedagang' };
const change = (storeId: string, body: object = BODY, cookie: string = cookies.admin!) =>
  call('POST', `/v1/admin/stores/${storeId}/subscription/change`, cookie, body);
const subscription = async (storeId: string) =>
  (await t.owner.db.select().from(s.subscriptions).where(eq(s.subscriptions.storeId, storeId)))[0]!;
const audit = (action: string) => t.owner.db.select().from(s.auditLogs).where(eq(s.auditLogs.action, action)).orderBy(desc(s.auditLogs.id));

beforeAll(async () => {
  t = await createTestDatabase();
  const otp = createOtpService({ redis: r.redis, secret: 'test-secret-that-is-long-enough-123456', keyPrefix: r.prefix, deliver: async () => {} });
  app = await buildApp({ services: { db: t.app.db, otp, now: () => clock.now, webUrl: WEB, notify: async () => {} },
    allowedOrigins: [WEB], routes: [...contract, REPORT] });
  await app.ready();
  const market = (await t.owner.db.insert(s.markets).values({ name: 'Pasar', city: 'Kota' }).returning())[0]!;
  const adminId = (await createUser(t.owner.db, 'Admin', true)).id;
  cookies.admin = await proveAdmin(t, await cookieFor(adminId), clock.now);
  cookies.stale = await cookieFor((await createUser(t.owner.db, 'Admin tanpa kode', true)).id); // one session per admin, so this is another admin // signed in, authenticator code not given
  const a = await createStoreWithData(t.owner.db, 'toko-a', market.id);
  const b = await createStoreWithData(t.owner.db, 'toko-b', market.id);
  stores.a = a.storeId;
  stores.b = b.storeId;
  cookies.owner = await cookieFor(a.owner.id);
  const staff = await createUser(t.owner.db, 'Karyawan');
  await t.owner.db.insert(s.memberships).values({ userId: staff.id, storeId: a.storeId, role: 'karyawan' });
  cookies.staff = await cookieFor(staff.id);
  // Toko A starts on Pemula with a trial that has run out, so nothing lifts it.
  await t.owner.db.update(s.subscriptions).set({ trialEndsAt: new Date('2026-11-01T00:00:00Z') }).where(eq(s.subscriptions.storeId, a.storeId));
  // Toko B is still in its trial.
  await t.owner.db.update(s.subscriptions).set({ trialEndsAt: new Date('2027-01-05T00:00:00Z') }).where(eq(s.subscriptions.storeId, b.storeId));
});
afterAll(async () => {
  await app?.close();
  await t?.drop();
  await r.close();
});

describe('reading the plan and the invoices', () => {
  it('shows the plan being paid for, the plan that applies, and the invoices, in the shape of the contract', async () => {
    const res = await read(stores.a!);
    expect(res.statusCode).toBe(200);
    const body = apiSchema.adminSubscription.parse(res.json());
    expect(body).toMatchObject({ storeId: stores.a, plan: 'pemula', cycle: 'bulanan', effectivePlan: 'pemula', periodEndsAt: null });
    expect(body.invoices).toHaveLength(1);
    expect(body.invoices[0]).toMatchObject({ plan: 'pedagang', amount: 29000, status: 'belum_dibayar', paidAt: null });
  });

  it('shows Pedagang as the plan that applies while a trial of Pemula runs', async () => {
    const body = apiSchema.adminSubscription.parse((await read(stores.b!)).json());
    expect(body.plan).toBe('pemula');
    expect(body.effectivePlan).toBe('pedagang');
    expect(body.trialEndsAt).not.toBeNull();
  });

  it('lists the newest 24 invoices first', async () => {
    const rows = Array.from({ length: 26 }, (_, i) => {
      const month = i % 12 + 1;
      const year = 2024 + Math.floor(i / 12);
      const pad = (n: number) => String(n).padStart(2, '0');
      return { storeId: stores.b!, plan: 'pedagang' as const, amount: 29000, periodStart: `${year}-${pad(month)}-01`,
        periodEnd: `${year}-${pad(month)}-28`, dueDate: `${year}-${pad(month)}-01` };
    });
    await t.owner.db.insert(s.invoices).values(rows).onConflictDoNothing();
    const body = apiSchema.adminSubscription.parse((await read(stores.b!)).json());
    expect(body.invoices.length).toBeLessThanOrEqual(24);
    const starts = body.invoices.map((i) => i.periodStart);
    expect(starts).toEqual([...starts].sort().reverse());
  });

  it('does not show the identity of the invoice at the payment provider', async () => {
    // An unpaid invoice may only become paid or cancelled (migration 0014), so the provider's reference is put there by the owner of the table with the rule switched off.
    await t.owner.pool.query('alter table tagihan disable trigger tagihan_maju');
    await t.owner.db.update(s.invoices).set({ providerReference: 'xnd-secret-ref' }).where(eq(s.invoices.storeId, stores.a!));
    await t.owner.pool.query('alter table tagihan enable trigger tagihan_maju');
    expect(JSON.stringify((await read(stores.a!)).json())).not.toContain('xnd-secret-ref');
  });

  it('answers 404 for a store that does not exist', async () => {
    const res = await read('00000000-0000-4000-8000-000000000000');
    expect(res.statusCode).toBe(404);
    expect(res.json().error.code).toBe('toko_tidak_terdaftar');
  });

  it.each([['a visitor', undefined, 401], ['an owner', 'owner', 403], ['an employee', 'staff', 403], ['an admin without the authenticator code', 'stale', 403]])(
    'refuses %s', async (_, who, status) => {
      expect((await read(stores.a!, who ? cookies[who] : '')).statusCode).toBe(status);
    });
});

describe('changing the plan by hand', () => {
  it('changes the plan, writes the audit row with ticket and reason in the same go, and answers the new state', async () => {
    const res = await change(stores.a!, { ...BODY, cycle: 'tahunan', periodEndsAt: '2027-01-31T00:00:00.000Z' });
    expect(res.statusCode).toBe(200);
    const body = apiSchema.adminSubscription.parse(res.json());
    expect(body).toMatchObject({ plan: 'pedagang', cycle: 'tahunan', effectivePlan: 'pedagang', periodEndsAt: '2027-01-31T00:00:00.000Z' });
    expect(await subscription(stores.a!)).toMatchObject({ plan: 'pedagang', cycle: 'tahunan' });
    const [row] = await audit('admin.paket_diubah');
    expect(row).toMatchObject({ result: 'berhasil', category: 'tagihan', storeId: stores.a, ticketNumber: 'TKT-2001', reason: BODY.reason });
    expect(row!.detail).toMatchObject({ before: { plan: 'pemula', cycle: 'bulanan' }, after: { plan: 'pedagang', cycle: 'tahunan' } });
  });

  it('leaves the fields it was not given as they were, and clears a date given as null', async () => {
    await change(stores.a!, { ...BODY, plan: 'juragan' });
    const kept = await subscription(stores.a!);
    expect(kept).toMatchObject({ plan: 'juragan', cycle: 'tahunan' });
    expect(kept.currentPeriodEndsAt?.toISOString()).toBe('2027-01-31T00:00:00.000Z');
    await change(stores.a!, { ...BODY, plan: 'juragan', cycle: 'bulanan', periodEndsAt: null });
    expect(await subscription(stores.a!)).toMatchObject({ cycle: 'bulanan', currentPeriodEndsAt: null });
  });

  it('refuses a change that changes nothing, and records the refusal', async () => {
    const before = (await audit('admin.paket_diubah')).length;
    const res = await change(stores.a!, { ...BODY, plan: 'juragan' });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('tidak_ada_perubahan');
    const rows = await audit('admin.paket_diubah');
    expect(rows.length).toBe(before + 1);
    expect(rows[0]).toMatchObject({ result: 'ditolak', ticketNumber: 'TKT-2001' });
  });

  it('refuses an unknown store with 404 and records it', async () => {
    const res = await change('00000000-0000-4000-8000-000000000000');
    expect(res.statusCode).toBe(404);
    expect((await audit('admin.paket_diubah'))[0]).toMatchObject({ result: 'ditolak', objectId: '00000000-0000-4000-8000-000000000000' });
  });

  it.each([['no reason', { ...BODY, reason: '' }], ['no ticket', { ...BODY, ticketNumber: '' }],
    ['a trial on a paid plan', { ...BODY, trialEndsAt: '2027-01-01T00:00:00.000Z' }], ['a field it does not know', { ...BODY, status: 'nonaktif' }],
  ])('refuses %s before touching anything', async (_, body) => {
    const before = await subscription(stores.b!);
    expect((await change(stores.b!, body)).statusCode).toBe(400);
    expect(await subscription(stores.b!)).toEqual(before);
  });

  it.each([['a visitor', undefined, 401], ['an owner, even of that store', 'owner', 403], ['an employee', 'staff', 403],
    ['an admin without the authenticator code', 'stale', 403]])('does not let %s change a plan', async (_, who, status) => {
    const before = await subscription(stores.b!);
    expect((await change(stores.b!, { ...BODY, plan: 'juragan' }, who ? cookies[who] : '')).statusCode).toBe(status);
    expect(await subscription(stores.b!)).toEqual(before);
  });

  it('touches only the four subscription fields: the store and its invoices stay as they are', async () => {
    const storeBefore = (await t.owner.db.select().from(s.stores).where(eq(s.stores.id, stores.b!)))[0];
    const invoicesBefore = await t.owner.db.select().from(s.invoices).where(eq(s.invoices.storeId, stores.b!));
    await change(stores.b!, { ...BODY, plan: 'juragan', ticketNumber: 'TKT-2002' });
    expect((await t.owner.db.select().from(s.stores).where(eq(s.stores.id, stores.b!)))[0]).toEqual(storeBefore);
    expect(await t.owner.db.select().from(s.invoices).where(eq(s.invoices.storeId, stores.b!))).toEqual(invoicesBefore);
  });
});

describe('dates that belong to the other kind of plan', () => {
  it('drops a trial that is still running when a Pemula store is raised, so it cannot come back after a later downgrade', async () => {
    await t.owner.db.update(s.subscriptions).set({ plan: 'pemula', trialEndsAt: new Date('2027-06-01T00:00:00Z'), currentPeriodEndsAt: null })
      .where(eq(s.subscriptions.storeId, stores.b!));
    const up = apiSchema.adminSubscription.parse((await change(stores.b!, { ...BODY, plan: 'pedagang', ticketNumber: 'TKT-3001' })).json());
    expect(up).toMatchObject({ plan: 'pedagang', trialEndsAt: null });
    const down = apiSchema.adminSubscription.parse((await change(stores.b!, { ...BODY, plan: 'pemula', ticketNumber: 'TKT-3002' })).json());
    expect(down.effectivePlan).toBe('pemula'); // the old trial did not come back
  });

  it('drops the paid period when a store is lowered to Pemula', async () => {
    await change(stores.b!, { ...BODY, plan: 'pedagang', periodEndsAt: '2027-03-01T00:00:00.000Z', ticketNumber: 'TKT-3003' });
    const down = apiSchema.adminSubscription.parse((await change(stores.b!, { ...BODY, plan: 'pemula', ticketNumber: 'TKT-3004' })).json());
    expect(down).toMatchObject({ plan: 'pemula', periodEndsAt: null });
  });

  it('records the cleared date in the audit row', async () => {
    const [row] = await audit('admin.paket_diubah');
    expect(row!.detail).toMatchObject({ before: { periodEndsAt: '2027-03-01T00:00:00.000Z' }, after: { periodEndsAt: null } });
  });
});

describe('what a downgrade does (canUse stays the only decider)', () => {
  const report = (cookie: string) => call('GET', `/v1/merchant/stores/${stores.a}/tes-laporan`, cookie);

  it('opens a paid feature when the plan is raised, and closes it again when the plan is lowered, with data kept', async () => {
    await change(stores.a!, { ...BODY, plan: 'juragan', ticketNumber: 'TKT-2003' });
    // The test route has no handler: getting past the guard answers 501, a refusal answers 403.
    expect((await report(cookies.owner!)).statusCode).toBe(501);
    const productsBefore = (await t.owner.db.select().from(s.products).where(eq(s.products.storeId, stores.a!))).length;
    const ordersBefore = (await t.owner.db.select().from(s.orders).where(eq(s.orders.storeId, stores.a!))).length;

    const down = await change(stores.a!, { ...BODY, plan: 'pemula', ticketNumber: 'TKT-2004', reason: 'Tagihan tidak dibayar lewat masa tenggang' });
    expect(down.statusCode).toBe(200);
    expect(apiSchema.adminSubscription.parse(down.json()).effectivePlan).toBe('pemula');
    const refused = await report(cookies.owner!);
    expect(refused.statusCode).toBe(403);
    expect(refused.json().error.code).toBe('fitur_paket');

    expect((await t.owner.db.select().from(s.products).where(eq(s.products.storeId, stores.a!))).length).toBe(productsBefore);
    expect((await t.owner.db.select().from(s.orders).where(eq(s.orders.storeId, stores.a!))).length).toBe(ordersBefore);
  });
});
