/** W-07c: the admin's first page. Counts only; admins only; "today" is the day in WIB; nothing about money or orders. */
import { apiSchema, WA_HEALTH_GATEWAY_KEY, waHealthDayKey } from '@bakulanku/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq, inArray, sql } from 'drizzle-orm';
import { withContext } from '@bakulanku/db';
import * as s from '../../../packages/db/src/schema';
import { createStoreWithData, createUser } from '../../../packages/db/test/fixtures';
import { createTestDatabase, type TestDatabase } from '../../../packages/db/test/setup';
import { buildApp } from '../src/app';
import { createWaHealthReader } from '../src/notifications';
import { createOtpService } from '../src/otp';
import { createSession } from '../src/session';
import { proveAdmin } from './proven-admin';
import { createTestRedis } from './redis';
import { startOfDayWib } from '../src/routes/admin-summary';

const WEB = 'https://bakulanku.test';
let t: TestDatabase;
const r = createTestRedis();
let app: Awaited<ReturnType<typeof buildApp>>;
// 12:00 WIB on 9 December. Today in WIB runs from 2026-12-08T17:00Z up to 2026-12-09T17:00Z.
const clock = { now: new Date('2026-12-09T05:00:00Z') };
const DAY_START = new Date('2026-12-08T17:00:00Z');
const DAY_END = new Date('2026-12-09T17:00:00Z');
const cookies: Record<string, string> = {};
let adminId: string;
let marketId: string;

/** One session per person at a given test time: an admin or employee who signs in again ends the one before, so a test reuses its session. */
const sessions = new Map<string, string>();
const cookieFor = async (userId: string) => {
  const key = `${userId}@${clock.now.getTime()}`;
  const known = sessions.get(key) ?? (await createSession(t.app.db, userId, clock.now)).token;
  sessions.set(key, known);
  return `__Host-bk_session=${known}`;
};
let ipSeq = 0;
const get = (cookie?: string) =>
  app.inject({ method: 'GET', url: '/v1/admin/summary', headers: { origin: WEB, ...(cookie ? { cookie } : {}) }, remoteAddress: `10.7.0.${(++ipSeq % 200) + 1}` });
const summary = async () => {
  const res = await get(cookies.admin);
  expect(res.statusCode).toBe(200);
  return apiSchema.adminSummary.parse(res.json());
};
let phoneSeq = 0;
const phone = () => `+62819${String(++phoneSeq).padStart(8, '0')}`;
const registration = (status: 'menunggu_otp' | 'menunggu_verifikasi' | 'disetujui' | 'ditolak', createdAt: string, processedAt?: string) =>
  ({
    name: 'Pendaftar', phone: phone(), storeName: 'Toko Baru', marketId, goodsCategory: 'sayur_buah' as const, status,
    createdAt: new Date(createdAt), processedAt: processedAt ? new Date(processedAt) : null,
    otpVerifiedAt: status === 'menunggu_otp' ? null : new Date(createdAt),
  });

beforeAll(async () => {
  t = await createTestDatabase();
  const otp = createOtpService({
    redis: r.redis, secret: 'test-secret-that-is-long-enough-123456', keyPrefix: r.prefix, deliver: async () => {},
  });
  app = await buildApp({
    services: { db: t.app.db, otp, now: () => clock.now, webUrl: WEB, notify: async () => {} },
    allowedOrigins: [WEB],
  });
  await app.ready();
  marketId = (await t.owner.db.insert(s.markets).values({ name: 'Pasar Wage', city: 'Purwokerto' }).returning())[0]!.id;
  const admin = await createUser(t.owner.db, 'Admin', true);
  adminId = admin.id;
  cookies.admin = await proveAdmin(t, await cookieFor(admin.id), clock.now);

  // Five stores: pemula (aktif), three on pedagang with a trial ending in 3 days, already ended, and in 10 days, juragan (nonaktif).
  const made: { storeId: string; owner: { id: string } }[] = [];
  for (const slug of ['toko-a', 'toko-b', 'toko-c', 'toko-d', 'toko-e']) made.push(await createStoreWithData(t.owner.db, slug, marketId));
  const plan = (i: number, values: Partial<typeof s.subscriptions.$inferInsert>) =>
    t.owner.db.update(s.subscriptions).set(values).where(eq(s.subscriptions.storeId, made[i]!.storeId));
  await plan(1, { plan: 'pedagang', trialEndsAt: new Date('2026-12-12T05:00:00Z') });
  await plan(2, { plan: 'pedagang', trialEndsAt: new Date('2026-12-01T05:00:00Z') });
  await plan(3, { plan: 'juragan' });
  await plan(4, { plan: 'pedagang', trialEndsAt: new Date('2026-12-19T05:00:00Z') });
  await t.owner.db.update(s.stores).set({ status: 'nonaktif' }).where(eq(s.stores.id, made[3]!.storeId));

  await t.owner.db.insert(s.merchantRegistrations).values([
    registration('menunggu_verifikasi', '2026-12-07T01:00:00Z'),                        // the oldest waiting
    registration('menunggu_verifikasi', '2026-12-09T01:00:00Z'),                        // waiting, received today
    registration('menunggu_otp', '2026-12-09T02:00:00Z'),                               // no code yet, received today
    registration('menunggu_otp', '2026-12-08T02:00:00Z'),                               // no code yet, yesterday
    registration('disetujui', '2026-12-06T01:00:00Z', '2026-12-09T03:00:00Z'),          // approved today
    registration('disetujui', '2026-12-06T01:00:00Z', '2026-12-08T16:59:00Z'),          // approved 16:59Z = yesterday in WIB
    registration('ditolak', '2026-12-06T01:00:00Z', '2026-12-09T04:00:00Z'),            // rejected today
    registration('ditolak', '2026-12-06T01:00:00Z', '2026-12-09T17:00:00Z'),            // 17:00Z = tomorrow in WIB
  ]);

  const entry = (at: string, result: 'berhasil' | 'ditolak') =>
    ({ at: new Date(at), actorUserId: adminId, actorRole: 'admin_platform', action: 'tes.aksi', category: 'akun' as const, result });
  await t.owner.db.insert(s.auditLogs).values([
    entry('2026-12-09T01:00:00Z', 'ditolak'), entry('2026-12-09T04:00:00Z', 'ditolak'), entry('2026-12-09T04:00:00Z', 'berhasil'),
    entry('2026-12-08T16:59:00Z', 'ditolak'), entry('2026-12-09T17:00:00Z', 'ditolak'),
  ]);

  const staff = await createUser(t.owner.db, 'Karyawan A');
  await t.owner.db.insert(s.memberships).values({ userId: staff.id, storeId: made[0]!.storeId, role: 'karyawan' });
  const buyer = await createUser(t.owner.db, 'Pembeli A');
  await t.owner.db.insert(s.memberships).values({ userId: buyer.id, storeId: made[0]!.storeId, role: 'pembeli' });
  cookies.owner = await cookieFor(made[0]!.owner.id);
  cookies.staff = await cookieFor(staff.id);
  cookies.buyer = await cookieFor(buyer.id);
});
afterAll(async () => {
  await app?.close();
  await t?.drop();
  await r.close();
});

describe('who may look', () => {
  it.each(['owner', 'staff', 'buyer'])('refuses a %s', async (who) => {
    const res = await get(cookies[who]);
    expect(res.statusCode).toBe(403);
    expect(res.json().error.code).toBe('tidak_diizinkan');
  });

  it('refuses a request without a session', async () => {
    expect((await get()).statusCode).toBe(401);
  });

  it('refuses an admin who has not entered the authenticator code', async () => {
    expect((await get(await cookieFor((await createUser(t.owner.db, 'Admin tanpa kode', true)).id))).statusCode).toBe(403);
  });
});

describe('GET /v1/admin/summary', () => {
  it('says when it was made and that the day is the day in WIB', async () => {
    const data = await summary();
    expect(data.generatedAt).toBe(clock.now.toISOString());
    expect(data.timezone).toBe('Asia/Jakarta');
  });

  it('counts stores by status and plan, and trials that end within seven days', async () => {
    const { stores } = await summary();
    expect(stores).toEqual({
      total: 5, active: 4, inactive: 1,
      byPlan: { pemula: 1, pedagang: 3, juragan: 1 },
      trialsEndingIn7Days: 1, // not the one that already ended, nor the one that ends in ten days
    });
  });

  it('counts registrations that wait, wait for the code, and were decided or received today', async () => {
    const { registrations } = await summary();
    expect(registrations).toEqual({
      waiting: 2, waitingForCode: 2, oldestWaitingAt: '2026-12-07T01:00:00.000Z',
      decidedToday: { approved: 1, rejected: 1 },
      receivedToday: 2,
    });
  });

  it('counts every user', async () => {
    const all = await t.owner.db.select().from(s.users);
    expect((await summary()).users.total).toBe(all.length);
  });

  it('counts the attempts that were refused today in WIB, and only those', async () => {
    const rows = await t.owner.db.select().from(s.auditLogs);
    const expected = rows.filter((row) => row.result === 'ditolak' && row.at >= DAY_START && row.at < DAY_END).length;
    expect(expected).toBeGreaterThanOrEqual(2);
    expect((await summary()).audit.refusedToday).toBe(expected);
  });

  it('follows the clock: a day later, today starts over', async () => {
    const before = clock.now;
    clock.now = new Date('2026-12-10T05:00:00Z');
    try {
      // A day has passed: the old session has run out, so this is a new sign-in with a new code.
      const cookie = await proveAdmin(t, await cookieFor(adminId), clock.now);
      const res = await get(cookie);
      expect(res.statusCode).toBe(200);
      const { registrations } = apiSchema.adminSummary.parse(res.json());
      expect(registrations.decidedToday).toEqual({ approved: 0, rejected: 1 }); // the one at 17:00Z on the 9th is the 10th in WIB
      expect(registrations.receivedToday).toBe(0);
    } finally {
      clock.now = before;
    }
  });

  it('counts a store without a subscription row as pemula', async () => {
    const [store] = await t.owner.db.select().from(s.stores).where(eq(s.stores.slug, 'toko-a'));
    await t.owner.db.delete(s.subscriptions).where(eq(s.subscriptions.storeId, store!.id));
    const { stores } = await summary();
    expect(stores.byPlan).toEqual({ pemula: 1, pedagang: 3, juragan: 1 });
    expect(stores.total).toBe(5);
  });

  it('counts a trial that ends right now, but not one that ends exactly in seven days', async () => {
    const setTrial = async (slug: string, at: Date) => {
      const [store] = await t.owner.db.select().from(s.stores).where(eq(s.stores.slug, slug));
      await t.owner.db.update(s.subscriptions).set({ trialEndsAt: at }).where(eq(s.subscriptions.storeId, store!.id));
    };
    await setTrial('toko-c', clock.now);                                            // ends now: still counted
    await setTrial('toko-e', new Date(clock.now.getTime() + 7 * 24 * 3_600_000));   // ends in exactly seven days: not yet
    expect((await summary()).stores.trialsEndingIn7Days).toBe(2);                   // toko-b and toko-c
  });

  it('counts a registration made at the first and the last moment of the day, not the one just outside', async () => {
    await t.owner.db.insert(s.merchantRegistrations).values([
      registration('menunggu_otp', '2026-12-08T17:00:00Z'),   // first moment of the 9th in WIB
      registration('menunggu_otp', '2026-12-09T16:59:59Z'),   // last moment
      registration('menunggu_otp', '2026-12-09T17:00:00Z'),   // the 10th
      registration('menunggu_otp', '2026-12-08T16:59:59Z'),   // the 8th
    ]);
    expect((await summary()).registrations.receivedToday).toBe(4); // the 2 from the setup and these 2
  });

  it('answers zero and null for an empty platform part: no waiting registration, no oldest date', async () => {
    await t.owner.db.update(s.merchantRegistrations).set({ status: 'ditolak', processedAt: new Date('2026-12-05T00:00:00Z') })
      .where(eq(s.merchantRegistrations.status, 'menunggu_verifikasi'));
    const { registrations } = await summary();
    expect(registrations.waiting).toBe(0);
    expect(registrations.oldestWaitingAt).toBeNull();
  });

  it('carries no money, no order count, and no store name, slug or phone number', async () => {
    const raw = (await get(cookies.admin)).body;
    expect(raw).not.toMatch(/order|pesanan|revenue|omzet|kas|amount|rupiah|price/i);
    expect(raw).not.toMatch(/toko-[a-e]|slug|phone|\+62|"name"/i);
  });

  it('does not write to the audit log by being read', async () => {
    const before = (await t.owner.db.select().from(s.auditLogs)).length;
    await summary();
    expect((await t.owner.db.select().from(s.auditLogs)).length).toBe(before);
  });
});

describe('startOfDayWib', () => {
  it('is midnight in WIB: 17:00 UTC is the start of the next day there', () => {
    expect(startOfDayWib(new Date('2026-12-09T05:00:00Z')).toISOString()).toBe('2026-12-08T17:00:00.000Z');
    expect(startOfDayWib(new Date('2026-12-08T17:00:00Z')).toISOString()).toBe('2026-12-08T17:00:00.000Z');
    expect(startOfDayWib(new Date('2026-12-08T16:59:59Z')).toISOString()).toBe('2026-12-07T17:00:00.000Z');
  });

  it('crosses the month and the year', () => {
    expect(startOfDayWib(new Date('2026-12-31T20:00:00Z')).toISOString()).toBe('2026-12-31T17:00:00.000Z');
    expect(startOfDayWib(new Date('2027-01-01T01:00:00Z')).toISOString()).toBe('2026-12-31T17:00:00.000Z');
  });

  it('says nothing about WhatsApp where the server does not keep it, and shows state and counts where it does', async () => {
    expect((await summary()).whatsapp).toBeNull();
    const redis = r.redis;
    const prefix = r.prefix;
    const local = await buildApp({
      services: {
        db: t.app.db, otp: createOtpService({ redis, secret: 'test-secret-that-is-long-enough-123456', keyPrefix: `${prefix}otp2:`, deliver: async () => {} }),
        now: () => clock.now, waHealth: createWaHealthReader(redis, prefix),
      },
      allowedOrigins: [WEB],
    });
    await local.ready();
    const read = async () => apiSchema.adminSummary.parse((await local.inject({ method: 'GET', url: '/v1/admin/summary', headers: { origin: WEB, cookie: cookies.admin! }, remoteAddress: '10.7.9.9' })).json());
    expect((await read()).whatsapp).toEqual({ state: 'belum_ada', since: null, sentToday: 0, failedToday: 0 });
    await redis.set(`${prefix}${WA_HEALTH_GATEWAY_KEY}`, JSON.stringify({ state: 'terputus', since: Date.parse('2026-12-09T03:00:00Z') }));
    await redis.hset(`${prefix}${waHealthDayKey('2026-12-09')}`, { terkirim: 12, gagal: 3 });
    expect((await read()).whatsapp).toEqual({ state: 'terputus', since: '2026-12-09T03:00:00.000Z', sentToday: 12, failedToday: 3 });
    await local.close();
  });

  it('lists the last messages that did not go out, with the store name and a code, and only to an admin', async () => {
    const storeId = (await t.owner.db.select({ id: s.stores.id }).from(s.stores).limit(1))[0]!.id;
    const storeName = (await t.owner.db.select({ name: s.stores.name }).from(s.stores).where(eq(s.stores.id, storeId)))[0]!.name;
    const local = await buildApp({
      services: {
        db: t.app.db, otp: createOtpService({ redis: r.redis, secret: 'test-secret-that-is-long-enough-123456', keyPrefix: `${r.prefix}otp3:`, deliver: async () => {} }),
        now: () => clock.now,
        waFailures: async () => [
          { at: Date.parse('2026-12-09T04:00:00Z'), kind: 'pesanan', storeId, reason: 'SESSION_UNAVAILABLE' },
          { at: Date.parse('2026-12-09T03:00:00Z'), kind: null, storeId: null, reason: 'EXPIRED' },
        ],
      },
      allowedOrigins: [WEB],
    });
    await local.ready();
    const call = (cookie?: string) => local.inject({ method: 'GET', url: '/v1/admin/whatsapp-failures', headers: { origin: WEB, ...(cookie ? { cookie } : {}) }, remoteAddress: '10.7.9.10' });
    expect((await call()).statusCode).toBe(401);
    const res = await call(cookies.admin);
    expect(res.statusCode, res.body).toBe(200);
    const { items } = apiSchema.adminWaFailures.parse(res.json());
    expect(items).toEqual([
      { at: '2026-12-09T04:00:00.000Z', kind: 'pesanan', storeName, reason: 'SESSION_UNAVAILABLE' },
      { at: '2026-12-09T03:00:00.000Z', kind: null, storeName: null, reason: 'EXPIRED' },
    ]);
    expect(res.body).not.toMatch(/\+62|phone|text/i);
    await local.close();
  });
});

describe('the daily activity of the platform', () => {
  const order = (storeId: string, at: string, status: 'selesai' | 'dibatalkan' | 'baru' = 'selesai') => ({
    storeId, buyerName: 'X', buyerPhone: '+6281200001234', source: 'web' as const, status, estimatedTotal: 5_000, finalTotal: status === 'selesai' ? 5_000 : null,
    trackingTokenHash: crypto.randomUUID(), createdAt: new Date(at),
  });

  it('counts orders and the stores that had one for each of the last seven days in WIB, without money, and skips cancelled ones', async () => {
    const stores = await t.owner.db.select({ id: s.stores.id, slug: s.stores.slug }).from(s.stores).where(inArray(s.stores.slug, ['toko-a', 'toko-b']));
    const a = stores.find((x) => x.slug === 'toko-a')!.id;
    const b = stores.find((x) => x.slug === 'toko-b')!.id;
    await t.owner.db.insert(s.orders).values([
      order(a, '2026-12-09T01:00:00Z'), order(a, '2026-12-09T02:00:00Z'), order(a, '2026-12-09T03:00:00Z', 'dibatalkan'),
      order(b, '2026-12-09T01:30:00Z'),
      order(b, '2026-12-08T17:00:00Z'),      // 00:00 on the 9th in WIB
      order(b, '2026-12-08T16:59:00Z'),      // 23:59 on the 8th in WIB
      order(a, '2026-11-25T01:00:00Z'),      // outside the seven days
    ]);
    const daily = (await summary()).dailyActivity;
    expect(daily.map((d) => d.date)).toEqual(['2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06', '2026-12-07', '2026-12-08', '2026-12-09']);
    expect(daily.find((d) => d.date === '2026-12-09')).toEqual({ date: '2026-12-09', transactions: 4, activeStores: 2 });
    expect(daily.find((d) => d.date === '2026-12-08')).toEqual({ date: '2026-12-08', transactions: 1, activeStores: 1 });
    expect(daily.filter((d) => d.date < '2026-12-08').every((d) => d.transactions === 0 && d.activeStores === 0)).toBe(true);
    expect(JSON.stringify(daily)).not.toMatch(/5000|Total|amount/i);
  });

  it('does not count an open bill, and counts a paid bill on the day it was paid', async () => {
    const a = (await t.owner.db.select({ id: s.stores.id }).from(s.stores).where(eq(s.stores.slug, 'toko-a')).limit(1))[0]!.id;
    const kasir = (at: string, status: 'bill_terbuka' | 'selesai', completedAt: string | null) => ({
      ...order(a, at, 'selesai'), source: 'kasir' as const, status, finalTotal: 5_000, completedAt: completedAt ? new Date(completedAt) : null,
    });
    await t.owner.db.insert(s.orders).values([
      kasir('2026-12-05T01:00:00Z', 'bill_terbuka', null),               // still open: not a transaction yet
      kasir('2026-12-05T02:00:00Z', 'selesai', '2026-12-06T03:00:00Z'),  // opened on the 5th, paid on the 6th
    ]);
    const daily = (await summary()).dailyActivity;
    expect(daily.find((d) => d.date === '2026-12-05')).toEqual({ date: '2026-12-05', transactions: 0, activeStores: 0 });
    expect(daily.find((d) => d.date === '2026-12-06')).toEqual({ date: '2026-12-06', transactions: 1, activeStores: 1 });
  });

  it('is empty for anyone who is not an admin: the database answers no rows', async () => {
    const asOwner = await withContext(t.app.db, { userId: (await t.owner.db.select({ id: s.users.id }).from(s.users).where(eq(s.users.isPlatformAdmin, false)).limit(1))[0]!.id }, (tx) =>
      tx.execute(sql`select * from admin_daily_platform_activity(${DAY_START.toISOString()}::timestamptz, ${DAY_END.toISOString()}::timestamptz)`));
    expect(asOwner.rows).toEqual([]);
    const asNobody = await withContext(t.app.db, {}, (tx) =>
      tx.execute(sql`select * from admin_daily_platform_activity(${DAY_START.toISOString()}::timestamptz, ${DAY_END.toISOString()}::timestamptz)`));
    expect(asNobody.rows).toEqual([]);
  });
});
