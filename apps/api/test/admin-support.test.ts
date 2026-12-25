/** W-18: an admin opens a time-boxed support access to one store, and only then reads its order counts of today. */
import { apiSchema } from '@bakulanku/shared';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { desc, eq } from 'drizzle-orm';
import * as s from '../../../packages/db/src/schema';
import { createStoreWithData, createUser } from '../../../packages/db/test/fixtures';
import { createTestDatabase, type TestDatabase } from '../../../packages/db/test/setup';
import { buildApp } from '../src/app';
import { createOtpService } from '../src/otp';
import { createSession } from '../src/session';
import { proveAdmin } from './proven-admin';
import { createTestRedis } from './redis';

const WEB = 'https://bakulanku.test';
let t: TestDatabase;
const r = createTestRedis();
let app: Awaited<ReturnType<typeof buildApp>>;
// 12:00 WIB on 9 December: the store's day runs from 2026-12-08T17:00Z up to 2026-12-09T17:00Z.
const clock = { now: new Date('2026-12-09T05:00:00Z') };
const cookies: Record<string, string> = {};
const stores: Record<string, { id: string }> = {};
let adminId: string;
let otherAdminId: string;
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
const call = (method: 'GET' | 'POST', url: string, cookie?: string, payload?: object) =>
  app.inject({ method, url, payload, headers: { origin: WEB, ...(cookie ? { cookie } : {}) }, remoteAddress: `10.9.0.${(++ipSeq % 200) + 1}` });
const open = (storeId: string, body: object = { ticketNumber: 'TKT-1042', reason: 'Pedagang tidak bisa masuk', hours: 2 }, cookie = cookies.admin) =>
  call('POST', `/v1/admin/stores/${storeId}/support-access`, cookie, body);
const today = (storeId: string, cookie = cookies.admin) => call('GET', `/v1/admin/stores/${storeId}/orders-today`, cookie);
const audit = async (action: string) => t.owner.db.select().from(s.auditLogs).where(eq(s.auditLogs.action, action)).orderBy(desc(s.auditLogs.id));

/** An access that has ended: rows are never changed, so one is made already over (an hour ago, for a few seconds). */
const endedAccess = (storeId: string, adminUserId: string) => t.owner.db.insert(s.supportAccessGrants).values({
  adminUserId, storeId, ticketNumber: 'T-OLD', reason: 'Akses lama sudah berakhir',
  createdAt: new Date(Date.now() - 3_600_000), expiresAt: new Date(Date.now() - 1000),
});

beforeAll(async () => {
  t = await createTestDatabase();
  const otp = createOtpService({ redis: r.redis, secret: 'test-secret-that-is-long-enough-123456', keyPrefix: r.prefix, deliver: async () => {} });
  app = await buildApp({ services: { db: t.app.db, otp, now: () => clock.now, webUrl: WEB, notify: async () => {} }, allowedOrigins: [WEB] });
  await app.ready();
  marketId = (await t.owner.db.insert(s.markets).values({ name: 'Pasar Wage', city: 'Purwokerto' }).returning())[0]!.id;
  adminId = (await createUser(t.owner.db, 'Admin', true)).id;
  otherAdminId = (await createUser(t.owner.db, 'Admin Dua', true)).id;
  cookies.admin = await proveAdmin(t, await cookieFor(adminId), clock.now);
  cookies.other = await proveAdmin(t, await cookieFor(otherAdminId), clock.now);
  cookies.stale = await cookieFor((await createUser(t.owner.db, 'Admin tanpa kode', true)).id); // one session per admin, so this is another admin
  const a = await createStoreWithData(t.owner.db, 'toko-a', marketId);
  const b = await createStoreWithData(t.owner.db, 'toko-b', marketId);
  stores.a = { id: a.storeId };
  stores.b = { id: b.storeId };
  cookies.owner = await cookieFor(a.owner.id);
  const staff = await createUser(t.owner.db, 'Karyawan A');
  await t.owner.db.insert(s.memberships).values({ userId: staff.id, storeId: a.storeId, role: 'karyawan' });
  cookies.staff = await cookieFor(staff.id);
  // The fixture's own orders are made "now" for real; move them out of the day under test.
  await t.owner.db.update(s.orders).set({ createdAt: new Date('2026-01-01T00:00:00Z') });
  await t.owner.db.update(s.stores).set({ timezone: 'Asia/Makassar' }).where(eq(s.stores.id, b.storeId)); // WITA, UTC+8
  const order = (storeId: string, status: 'baru' | 'selesai' | 'dibatalkan' | 'bill_terbuka', createdAt: string) => ({
    storeId, buyerName: 'Bu Sri', buyerPhone: '+628100000000', source: 'web' as const, status, estimatedTotal: 14000,
    finalTotal: status === 'baru' || status === 'dibatalkan' ? null : 14000, trackingTokenHash: randomUUID(), createdAt: new Date(createdAt),
  });
  await t.owner.db.insert(s.orders).values([
    order(a.storeId, 'baru', '2026-12-09T01:00:00Z'), order(a.storeId, 'baru', '2026-12-08T17:00:00Z'), // first moment of the day
    { ...order(a.storeId, 'bill_terbuka', '2026-12-09T03:30:00Z'), source: 'kasir' as const }, // an open Kasir bill is not an order of the day
    order(a.storeId, 'selesai', '2026-12-09T03:00:00Z'), order(a.storeId, 'dibatalkan', '2026-12-09T16:59:59Z'),
    order(a.storeId, 'baru', '2026-12-09T17:00:00Z'),   // tomorrow in WIB
    order(a.storeId, 'baru', '2026-12-08T16:59:59Z'),   // yesterday in WIB
    order(b.storeId, 'baru', '2026-12-09T16:30:00Z'),   // 00:30 on the 10th in WITA: not today there
    order(b.storeId, 'baru', '2026-12-08T16:30:00Z'),   // 00:30 on the 9th in WITA: today there
  ]);
});
afterAll(async () => {
  await app?.close();
  await t?.drop();
  await r.close();
});

describe('who may ask', () => {
  const routes: [string, string][] = [['POST', 'support-access'], ['GET', 'support-access'], ['GET', 'orders-today']];
  for (const [method, path] of routes) {
    const go = (cookie?: string) => call(method as 'GET' | 'POST', `/v1/admin/stores/${stores.a!.id}/${path}`, cookie,
      method === 'POST' ? { ticketNumber: 'T-1', reason: 'Alasan cukup', hours: 1 } : undefined);
    it(`${method} ${path}: refuses an owner, an employee, a visitor, and an admin without a fresh authenticator code`, async () => {
      expect((await go(cookies.owner)).statusCode).toBe(403);
      expect((await go(cookies.staff)).statusCode).toBe(403);
      expect((await go()).statusCode).toBe(401);
      expect((await go(cookies.stale)).statusCode).toBe(403);
    });
  }
});

describe('POST support-access', () => {
  it('opens an access that lasts as long as asked, and writes it to the audit log with the ticket and reason', async () => {
    const res = await open(stores.a!.id);
    expect(res.statusCode).toBe(201);
    const grant = apiSchema.supportAccess.parse(res.json());
    expect(grant.storeId).toBe(stores.a!.id);
    expect(new Date(grant.expiresAt).getTime() - new Date(grant.createdAt).getTime()).toBe(2 * 3_600_000);
    const rows = (await audit('keuangan.dibuka_support')).filter((row) => row.objectId === grant.id);
    expect(rows).toHaveLength(1); // written by the database trigger, once
    expect(rows[0]).toMatchObject({ category: 'akses_support', result: 'berhasil', storeId: stores.a!.id, actorUserId: adminId,
      reason: 'Pedagang tidak bisa masuk', ticketNumber: 'TKT-1042' });
    expect(await audit('admin.akses_support_dibuka')).toHaveLength(0); // no second row from the handler
  });

  it.each([
    ['no ticket', { ticketNumber: ' ', reason: 'Alasan cukup', hours: 1 }],
    ['a short reason', { ticketNumber: 'T-1', reason: 'oke', hours: 1 }],
    ['nine hours', { ticketNumber: 'T-1', reason: 'Alasan cukup', hours: 9 }],
    ['zero hours', { ticketNumber: 'T-1', reason: 'Alasan cukup', hours: 0 }],
    ['an extra field', { ticketNumber: 'T-1', reason: 'Alasan cukup', hours: 1, storeId: randomUUID() }],
  ])('refuses %s', async (_name, body) => {
    const before = (await t.owner.db.select().from(s.supportAccessGrants)).length;
    expect((await open(stores.a!.id, body)).statusCode).toBe(400);
    expect((await t.owner.db.select().from(s.supportAccessGrants)).length).toBe(before);
  });

  it('answers 404 for a store that does not exist, and records the attempt without a store id', async () => {
    const ghost = randomUUID();
    const res = await open(ghost);
    expect(res.statusCode).toBe(404);
    expect(res.json().error.code).toBe('toko_tidak_terdaftar');
    const [row] = await audit('admin.akses_support_dibuka');
    expect(row).toMatchObject({ result: 'ditolak', storeId: null, objectId: ghost, actorUserId: adminId });
    expect((await t.owner.db.select().from(s.supportAccessGrants).where(eq(s.supportAccessGrants.storeId, ghost))).length).toBe(0);
  });

  it('allows a second access while one lasts: it adds a row, and the one that lasts longest is shown', async () => {
    const first = apiSchema.supportAccess.parse((await open(stores.a!.id, { ticketNumber: 'T-2', reason: 'Alasan kedua', hours: 4 })).json());
    await open(stores.a!.id, { ticketNumber: 'T-3', reason: 'Alasan ketiga', hours: 1 });
    const state = apiSchema.supportAccessState.parse((await call('GET', `/v1/admin/stores/${stores.a!.id}/support-access`, cookies.admin)).json());
    expect(state.active?.id).toBe(first.id);
  });

  it('has rows that cannot be changed or deleted', async () => {
    await expect(t.owner.db.update(s.supportAccessGrants).set({ reason: 'diubah diam-diam' })).rejects.toThrow();
    await expect(t.owner.db.delete(s.supportAccessGrants)).rejects.toThrow();
  });
});

describe('GET support-access', () => {
  it('shows nothing for a store the admin has no access to, and does not show the access of another admin', async () => {
    const mine = await call('GET', `/v1/admin/stores/${stores.b!.id}/support-access`, cookies.admin);
    expect(apiSchema.supportAccessState.parse(mine.json()).active).toBeNull();
    await open(stores.b!.id, { ticketNumber: 'T-9', reason: 'Alasan lain admin', hours: 1 }, cookies.other);
    const again = await call('GET', `/v1/admin/stores/${stores.b!.id}/support-access`, cookies.admin);
    expect(apiSchema.supportAccessState.parse(again.json()).active).toBeNull();
  });

  it('does not show an access that has ended', async () => {
    const c = await createStoreWithData(t.owner.db, 'toko-c', marketId);
    await endedAccess(c.storeId, otherAdminId);
    const res = await call('GET', `/v1/admin/stores/${c.storeId}/support-access`, cookies.other);
    expect(apiSchema.supportAccessState.parse(res.json()).active).toBeNull();
  });

  it('answers 404 for a store that does not exist', async () => {
    expect((await call('GET', `/v1/admin/stores/${randomUUID()}/support-access`, cookies.admin)).statusCode).toBe(404);
  });
});

describe('GET orders-today', () => {
  it('refuses without an access, and records the refusal against that store', async () => {
    const res = await today(stores.b!.id); // this admin has no access to store b
    expect(res.statusCode).toBe(403);
    expect(res.json().error.code).toBe('akses_support_diperlukan');
    const [row] = await audit('admin.pesanan_hari_ini_dibaca');
    expect(row).toMatchObject({ result: 'ditolak', storeId: stores.b!.id, actorUserId: adminId });
  });

  it('counts the orders of the store\'s day per status while the access lasts, and writes the read to the audit log', async () => {
    const res = await today(stores.a!.id);
    expect(res.statusCode).toBe(200);
    const data = apiSchema.adminStoreOrdersToday.parse(res.json());
    expect(data).toMatchObject({ storeId: stores.a!.id, timezone: 'Asia/Jakarta', generatedAt: clock.now.toISOString(), total: 4 });
    expect(data.byStatus).toEqual({ baru: 2, bill_terbuka: 0, konfirmasi_harga: 0, menunggu_bayar: 0, bayar_saat_ambil: 0, disiapkan: 0, siap_diambil: 0, selesai: 1, dibatalkan: 1 });
    const [row] = await audit('admin.pesanan_hari_ini_dibaca');
    expect(row).toMatchObject({ result: 'berhasil', storeId: stores.a!.id, actorUserId: adminId, category: 'akses_support' });
  });

  it('counts the day in the zone of the store, not in WIB', async () => {
    await open(stores.b!.id, { ticketNumber: 'T-5', reason: 'Alasan toko B', hours: 1 });
    const data = apiSchema.adminStoreOrdersToday.parse((await today(stores.b!.id)).json());
    expect(data.timezone).toBe('Asia/Makassar');
    expect(data.total).toBe(1); // only the order at 00:30 WITA on the 9th
  });

  it('does not let one admin read with the access of another', async () => {
    const res = await today(stores.a!.id, cookies.other);
    expect(res.statusCode).toBe(403);
  });

  it('refuses once the access has ended, records it, and answers zeros for a store without orders today once opened again', async () => {
    const d = await createStoreWithData(t.owner.db, 'toko-d', marketId);
    await t.owner.db.update(s.orders).set({ createdAt: new Date('2026-01-01T00:00:00Z') }).where(eq(s.orders.storeId, d.storeId));
    await endedAccess(d.storeId, adminId);
    const refused = await today(d.storeId);
    expect(refused.statusCode).toBe(403);
    expect(refused.json().error.code).toBe('akses_support_diperlukan');
    const [row] = await audit('admin.pesanan_hari_ini_dibaca');
    expect(row).toMatchObject({ result: 'ditolak', storeId: d.storeId, actorUserId: adminId });
    await open(d.storeId, { ticketNumber: 'T-8', reason: 'Akses dibuka lagi', hours: 1 });
    const data = apiSchema.adminStoreOrdersToday.parse((await today(d.storeId)).json());
    expect(data.total).toBe(0);
    expect(Object.values(data.byStatus).every((n) => n === 0)).toBe(true);
    expect(Object.keys(data.byStatus)).toHaveLength(9);
  });

  it('answers 404 for a store that does not exist, recorded without a store id', async () => {
    const ghost = randomUUID();
    expect((await today(ghost)).statusCode).toBe(404);
    const [row] = await audit('admin.pesanan_hari_ini_dibaca');
    expect(row).toMatchObject({ result: 'ditolak', storeId: null, objectId: ghost });
  });

  it('carries no buyer, item or amount, and no phone number', async () => {
    await open(stores.a!.id, { ticketNumber: 'T-7', reason: 'Alasan baru lagi', hours: 1 });
    const raw = (await today(stores.a!.id)).body;
    expect(raw).not.toMatch(/Bu Sri|\+62|14000|buyer|amount|price/i);
  });
});
