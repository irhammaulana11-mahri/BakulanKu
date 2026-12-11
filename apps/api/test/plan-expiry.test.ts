/** W-07d stage 2: a paid plan lapses ten days after its period ended, in the guard, in /me and in the admin view. */
import { apiSchema } from '@bakulanku/shared';
import { eq } from 'drizzle-orm';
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
const DAY = 86_400_000;
// A fixed clock, injected into the app: nothing here depends on the real time.
const NOW = new Date('2026-12-09T05:00:00Z');
const daysAgo = (n: number) => new Date(NOW.getTime() - n * DAY);
let t: TestDatabase;
const r = createTestRedis();
let app: Awaited<ReturnType<typeof buildApp>>;
let ownerCookie: string;
let adminCookie: string;
let storeId: string;
let ip = 0;

const set = (patch: Partial<typeof s.subscriptions.$inferInsert>) =>
  t.owner.db.update(s.subscriptions).set(patch).where(eq(s.subscriptions.storeId, storeId));
const call = (url: string, cookie: string) => app.inject({ method: 'GET', url, headers: { origin: WEB, cookie }, remoteAddress: `10.6.0.${(++ip % 200) + 1}` });
const report = () => call(`/v1/merchant/stores/${storeId}/tes-laporan`, ownerCookie);

beforeAll(async () => {
  t = await createTestDatabase();
  const otp = createOtpService({ redis: r.redis, secret: 'test-secret-that-is-long-enough-123456', keyPrefix: r.prefix, deliver: async () => {} });
  app = await buildApp({ services: { db: t.app.db, otp, now: () => NOW, webUrl: WEB, notify: async () => {} }, allowedOrigins: [WEB], routes: [...contract, REPORT] });
  await app.ready();
  const market = (await t.owner.db.insert(s.markets).values({ name: 'Pasar', city: 'Kota' }).returning())[0]!;
  const created = await createStoreWithData(t.owner.db, 'toko-a', market.id);
  storeId = created.storeId;
  ownerCookie = `__Host-bk_session=${(await createSession(t.app.db, created.owner.id, NOW)).token}`;
  const adminId = (await createUser(t.owner.db, 'Admin', true)).id;
  adminCookie = await proveAdmin(t, `__Host-bk_session=${(await createSession(t.app.db, adminId, NOW)).token}`, NOW);
});
afterAll(async () => {
  await app?.close();
  await t?.drop();
  await r.close();
});

// The test route has no handler: past the guard it answers 501, refused by the plan it answers 403 fitur_paket.
describe('the guard', () => {
  it.each(['juragan'] as const)('keeps %s through the grace, and refuses a paid feature once the grace is over', async (plan) => {
    await set({ plan, trialEndsAt: null, currentPeriodEndsAt: daysAgo(5) });
    expect((await report()).statusCode).toBe(501);
    await set({ currentPeriodEndsAt: daysAgo(9.9) });
    expect((await report()).statusCode).toBe(501);
    await set({ currentPeriodEndsAt: daysAgo(10.1) });
    const refused = await report();
    expect(refused.statusCode).toBe(403);
    expect(refused.json().error.code).toBe('fitur_paket');
  });

  it('never lowers a plan that has no end date', async () => {
    await set({ plan: 'juragan', trialEndsAt: null, currentPeriodEndsAt: null });
    expect((await report()).statusCode).toBe(501);
  });

  it('does not let a running trial lift a store that has lapsed to Juragan: the trial is Pedagang', async () => {
    await set({ plan: 'juragan', currentPeriodEndsAt: daysAgo(30), trialEndsAt: new Date(NOW.getTime() + 5 * DAY) });
    expect((await report()).statusCode).toBe(403);
  });
});

describe('/me', () => {
  it('tells the app the end of the paid period, so it applies the same rule, and always says it', async () => {
    const end = daysAgo(3);
    await set({ plan: 'pedagang', trialEndsAt: null, currentPeriodEndsAt: end });
    const me = apiSchema.meResponse.parse((await call('/v1/me', ownerCookie)).json());
    expect(me.stores[0]!.periodEndsAt).toBe(end.toISOString());
    await set({ currentPeriodEndsAt: null });
    const open = (await call('/v1/me', ownerCookie)).json();
    expect(open.stores[0]).toHaveProperty('periodEndsAt', null); // present even when empty: the contract field is filled by the server
  });
});

describe('/me for someone who works in no store', () => {
  it('shows no store and no subscription date', async () => {
    const buyer = await createUser(t.owner.db, 'Pembeli');
    const cookie = `__Host-bk_session=${(await createSession(t.app.db, buyer.id, NOW)).token}`;
    const me = (await call('/v1/me', cookie)).json();
    expect(me.stores).toEqual([]);
    expect(JSON.stringify(me)).not.toContain('periodEndsAt');
  });
});

describe('the admin view', () => {
  const view = async () => apiSchema.adminSubscription.parse((await call(`/v1/admin/stores/${storeId}/subscription`, adminCookie)).json());

  it('shows Pemula as the plan that applies once the grace is over, while the plan paid for stays what it was', async () => {
    await set({ plan: 'pedagang', trialEndsAt: null, currentPeriodEndsAt: daysAgo(11) });
    expect(await view()).toMatchObject({ plan: 'pedagang', effectivePlan: 'pemula' });
    await set({ currentPeriodEndsAt: daysAgo(2) });
    expect(await view()).toMatchObject({ plan: 'pedagang', effectivePlan: 'pedagang' });
  });
});
