/** T04: every route is guarded from the contract, before input is even validated. */
import { canUse, hasPermission, type Feature, type Permission } from '@bakulanku/shared';
import { and, eq } from 'drizzle-orm';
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
const PAID: RouteContract = {
  method: 'GET', url: '/v1/merchant/stores/:storeId/tes-laporan', tag: 'Tes', summary: 'Rute tes berbayar',
  auth: 'session', permission: 'kas.lihat_laporan', feature: 'excel_export', success: { status: 200 },
};

let t: TestDatabase;
const r = createTestRedis();
let app: Awaited<ReturnType<typeof buildApp>>;
let A: Awaited<ReturnType<typeof createStoreWithData>>;
let B: typeof A;
const cookies: Record<string, string> = {};

/** One session per person: an admin or employee who signs in again ends the one before, so a test reuses its session. */
const sessions = new Map<string, string>();
const cookieFor = async (userId: string) => {
  const known = sessions.get(userId) ?? (await createSession(t.app.db, userId)).token;
  sessions.set(userId, known);
  return `__Host-bk_session=${known}`;
};
async function member(name: string, storeId: string, role: 'karyawan' | 'pembeli') {
  const user = await createUser(t.owner.db, name);
  await t.owner.db.insert(s.memberships).values({ userId: user.id, storeId, role });
  return user;
}

beforeAll(async () => {
  t = await createTestDatabase();
  const otp = createOtpService({ redis: r.redis, secret: 'test-secret-that-is-long-enough-123456', deliver: async () => {} });
  // The per-IP limits of single routes are not what this suite is about: a route called often here would answer 429, which is no guard refusal.
  app = await buildApp({ services: { db: t.app.db, otp }, allowedOrigins: [WEB],
    routes: [...contract, PAID].map(({ rateLimit: _limit, ...route }) => route), globalRateLimit: 100_000 });
  await app.ready();
  const [market] = await t.owner.db.insert(s.markets).values({ name: 'Pasar', city: 'Kota' }).returning();
  A = await createStoreWithData(t.owner.db, 'jaga-a', market!.id);
  B = await createStoreWithData(t.owner.db, 'jaga-b', market!.id);
  // The owner of A must get past the plan gate on every route; the plan tests below set their own plan.
  await t.owner.db.update(s.subscriptions).set({ plan: 'juragan', trialEndsAt: null }).where(eq(s.subscriptions.storeId, A.storeId));
  cookies.ownerA = await cookieFor(A.owner.id);
  cookies.ownerB = await cookieFor(B.owner.id);
  cookies.staffA = await cookieFor((await member('Karyawan', A.storeId, 'karyawan')).id);
  cookies.buyerA = await cookieFor((await member('Langganan', A.storeId, 'pembeli')).id);
  const admin = await createUser(t.owner.db, 'Admin', true);
  cookies.admin = await proveAdmin(t, await cookieFor(admin.id));
  // An admin has one live session, so the one without the code is another admin.
  cookies.adminWithoutCode = await cookieFor((await createUser(t.owner.db, 'Admin tanpa kode', true)).id);
});
afterAll(async () => {
  await app?.close();
  await t?.drop();
  await r.close();
});

const fill = (url: string, storeId: string) => url
  .replace(':storeId', storeId).replace(':slug', 'jaga-a').replace(/:\w+/g, () => crypto.randomUUID());
const call = (route: RouteContract, headers: Record<string, string> = {}, storeId = A.storeId) => app.inject({
  method: route.method, url: fill(route.url, storeId), payload: route.method === 'GET' ? undefined : {},
  headers: { origin: WEB, 'idempotency-key': 'kunci-uji-12345', ...headers },
});
/** Got past the guard: anything but the guard's own refusals (a handler may answer 404 for a missing row). */
const GUARD_CODES = ['perlu_masuk', 'tidak_diizinkan', 'toko_tidak_ditemukan', 'fitur_paket'];
const passed = (response: { statusCode: number; json: () => { error?: { code?: string } } }) =>
  !([401, 403, 404].includes(response.statusCode) && GUARD_CODES.includes(response.json().error?.code ?? ''));

const routes = [...contract, PAID];
const isStore = (r: RouteContract) => r.url.includes(':storeId');
const name = (r: RouteContract) => `${r.method} ${r.url}`;

describe('without a session', () => {
  it.each(routes.filter((r) => r.auth !== 'public').map(name))('%s answers 401 before reading input', async (key) => {
    const response = await call(routes.find((r) => name(r) === key)!);
    expect(response.statusCode).toBe(401);
    expect(response.json().error.code).toBe('perlu_masuk');
  });
});

describe('another merchant’s store', () => {
  it.each(routes.filter(isStore).map(name))('%s answers 404', async (key) => {
    const route = routes.find((r) => name(r) === key)!;
    for (const who of [cookies.ownerB!, cookies.buyerA!, cookies.admin!]) {
      const response = await call(route, { cookie: who });
      expect(response.statusCode).toBe(404);
      expect(response.json().error.code).toBe('toko_tidak_ditemukan');
    }
  });

  it('a malformed store id is simply not found', async () => {
    const response = await app.inject({ method: 'GET', url: '/v1/merchant/stores/bukan-uuid/orders', headers: { cookie: cookies.ownerA! } });
    expect(response.statusCode).toBe(404);
  });
});

describe('permissions', () => {
  it.each(routes.filter(isStore).map(name))('%s follows hasPermission for staff and lets the owner in', async (key) => {
    const route = routes.find((r) => name(r) === key)!;
    const allowed = hasPermission({ role: 'karyawan', grants: {} }, route.permission!);
    const asStaff = await call(route, { cookie: cookies.staffA! });
    if (allowed) expect(passed(asStaff), `${asStaff.statusCode}`).toBe(true);
    else {
      expect(asStaff.json().error.code).toBe('tidak_diizinkan');
      expect(asStaff.json().error.message).toMatch(/^Anda belum diberi izin/);
    }
    if (route !== PAID) { const own = await call(route, { cookie: cookies.ownerA! }); expect(passed(own), `${own.statusCode} ${own.body}`).toBe(true); }
  });

  it('records refused attempts at sensitive actions in the audit log, and only those', async () => {
    const cancel = routes.find((r) => r.permission === 'pesanan.batalkan')!;
    const report = routes.find((r) => r.permission === 'kas.lihat_laporan' && r.method === 'GET')!;
    const refused = () => t.owner.db.select().from(s.auditLogs)
      .where(and(eq(s.auditLogs.storeId, A.storeId), eq(s.auditLogs.result, 'ditolak'))).orderBy(s.auditLogs.id);
    const before = (await refused()).length;
    expect((await call(report, { cookie: cookies.staffA! })).statusCode).toBe(403);
    expect(await refused()).toHaveLength(before);
    expect((await call(cancel, { cookie: cookies.staffA! })).statusCode).toBe(403);
    const logs = await refused();
    expect(logs).toHaveLength(before + 1);
    expect(logs.at(-1)).toMatchObject({ action: 'pesanan.batalkan', category: 'keuangan', actorRole: 'karyawan' });
    expect(logs.at(-1)!.detail).toMatchObject({ method: 'POST', route: cancel.url });
  });

  it('records a refused attempt at the store WhatsApp settings under the category pengaturan', async () => {
    const change = routes.find((r) => r.permission === 'wa.ubah' && r.method === 'PUT')!;
    const refused = () => t.owner.db.select().from(s.auditLogs)
      .where(and(eq(s.auditLogs.storeId, A.storeId), eq(s.auditLogs.action, 'wa.ubah'), eq(s.auditLogs.result, 'ditolak')));
    expect((await call(change, { cookie: cookies.staffA! })).statusCode).toBe(403);
    expect((await refused()).at(-1)).toMatchObject({ category: 'pengaturan', actorRole: 'karyawan' });
  });
});

describe('plans', () => {
  const setPlan = (values: Partial<typeof s.subscriptions.$inferInsert>) =>
    t.owner.db.update(s.subscriptions).set(values).where(eq(s.subscriptions.storeId, A.storeId));

  it('refuses a paid feature on Pemula and names the plan that has it', async () => {
    await setPlan({ plan: 'pemula', trialEndsAt: null });
    const response = await call(PAID, { cookie: cookies.ownerA! });
    expect(response.statusCode).toBe(403);
    expect(response.json().error).toMatchObject({ code: 'fitur_paket' });
    expect(response.json().error.message).toMatch(/Juragan/);
  });

  it('still refuses it during the trial (the trial is Pedagang) and allows it on Juragan', async () => {
    await setPlan({ plan: 'pemula', trialEndsAt: new Date(Date.now() + 86_400_000) });
    expect(passed(await call(PAID, { cookie: cookies.ownerA! }))).toBe(false);
    await setPlan({ plan: 'juragan', trialEndsAt: null });
    expect(passed(await call(PAID, { cookie: cookies.ownerA! }))).toBe(true);
    await setPlan({ plan: 'pemula' });
  });

  it.each(routes.filter((r) => isStore(r) && r.feature).map(name))('%s checks its feature with canUse', async (key) => {
    const route = routes.find((r) => name(r) === key)!;
    const expected = canUse(route.feature as Feature, { plan: 'pemula', trialEndsAt: null });
    expect(passed(await call(route, { cookie: cookies.ownerA! }))).toBe(expected);
  });

  it('features of public routes are left to their handler, and only this one has one', () => {
    expect(routes.filter((r) => r.auth === 'public' && r.feature).map(name)).toEqual(['POST /v1/stores/:slug/orders']);
  });
});

describe('admin and order links', () => {
  it.each(routes.filter((r) => r.auth === 'admin').map(name))('%s is for platform admins only', async (key) => {
    const route = routes.find((r) => name(r) === key)!;
    expect((await call(route, { cookie: cookies.ownerA! })).json().error.code).toBe('tidak_diizinkan');
    expect(passed(await call(route, { cookie: cookies.admin! }))).toBe(true);
  });

  it.each(routes.filter((r) => r.auth === 'admin' && !r.beforeTotp).map(name))('%s also needs the authenticator code', async (key) => {
    const route = routes.find((r) => name(r) === key)!;
    expect((await call(route, { cookie: cookies.adminWithoutCode! })).json().error.code).toBe('perlu_totp');
  });

  it('only the two routes that ask for the code are open without it', () => {
    expect(contract.filter((r) => r.beforeTotp).map(name)).toEqual(['GET /v1/admin/totp', 'POST /v1/admin/totp/verify']);
  });

  it.each(routes.filter((r) => r.auth === 'orderToken').map(name))('%s accepts a session or an order link', async (key) => {
    const route = routes.find((r) => name(r) === key)!;
    expect(passed(await call(route, { 'x-order-token': 'token-pesanan-uji' }))).toBe(true);
    expect(passed(await call(route, { cookie: cookies.buyerA! }))).toBe(true);
  });

  it.each(routes.filter((r) => r.auth === 'public').map(name))('%s stays open', async (key) => {
    expect(passed(await call(routes.find((r) => name(r) === key)!))).toBe(true);
  });
});

describe('the contract itself', () => {
  it('every store route names a permission, and only store routes take a storeId', () => {
    for (const route of contract) {
      expect(isStore(route), name(route)).toBe(route.url.startsWith('/v1/merchant/stores/'));
      if (isStore(route)) expect(route.permission, name(route)).toBeDefined();
      else expect(route.permission, name(route)).toBeUndefined();
    }
  });

  it('permissions used are real', () => {
    const used = new Set(contract.flatMap((r) => (r.permission ? [r.permission] : [])));
    for (const p of used) expect(hasPermission({ role: 'pemilik', grants: {} }, p as Permission)).toBe(true);
  });
});
