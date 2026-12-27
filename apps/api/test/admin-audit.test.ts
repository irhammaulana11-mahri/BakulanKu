/** W-07b: the admin's read-only view of the audit log. Admins only; no detail, no phone number, no reason of finance entries. */
import { desc, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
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
const clock = { now: new Date('2026-12-07T05:00:00Z') };
const cookies: Record<string, string> = {};
let adminId: string;
let sri: { storeId: string; owner: { id: string; name: string; phone: string } };
let joko: { storeId: string; owner: { id: string; name: string; phone: string } };

/** One session per person at a given test time: an admin or employee who signs in again ends the one before, so a test reuses its session. */
const sessions = new Map<string, string>();
const cookieFor = async (userId: string) => {
  const key = `${userId}@${clock.now.getTime()}`;
  const known = sessions.get(key) ?? (await createSession(t.app.db, userId, clock.now)).token;
  sessions.set(key, known);
  return `__Host-bk_session=${known}`;
};
let ipSeq = 0;
const get = (url: string, cookie: string) =>
  app.inject({ method: 'GET', url, headers: { origin: WEB, cookie }, remoteAddress: `10.8.0.${(++ipSeq % 200) + 1}` });
const asAdmin = (url: string) => get(url, cookies.admin!);
type Entry = {
  id: number; at: string; actor: { id: string; name: string; role: string } | null; action: string; category: string;
  result: string; store: { id: string; slug: string; name: string } | null; objectType: string | null; objectId: string | null;
  reason: string | null; ticketNumber: string | null;
};
const entries = async (url: string) => {
  const res = await asAdmin(url);
  expect(res.statusCode, url).toBe(200);
  return res.json() as { items: Entry[]; nextCursor: string | null };
};
/** The ids as the database holds them, newest first. */
const allIds = () => t.owner.db.select({ id: s.auditLogs.id }).from(s.auditLogs).orderBy(desc(s.auditLogs.id)).then((rows) => rows.map((row) => row.id));
const count = () => t.owner.db.select().from(s.auditLogs).then((rows) => rows.length);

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
  const marketId = (await t.owner.db.insert(s.markets).values({ name: 'Pasar Wage', city: 'Purwokerto' }).returning())[0]!.id;
  const admin = await createUser(t.owner.db, 'Admin', true);
  adminId = admin.id;
  cookies.admin = await proveAdmin(t, await cookieFor(admin.id), clock.now);
  sri = await createStoreWithData(t.owner.db, 'sayur-bu-sri', marketId);
  joko = await createStoreWithData(t.owner.db, 'sembako-pak-joko', marketId);
  const staff = await createUser(t.owner.db, 'Karyawan Sri');
  await t.owner.db.insert(s.memberships).values({ userId: staff.id, storeId: sri.storeId, role: 'karyawan' });
  const buyer = await createUser(t.owner.db, 'Pembeli Sri');
  await t.owner.db.insert(s.memberships).values({ userId: buyer.id, storeId: sri.storeId, role: 'pembeli' });
  cookies.owner = await cookieFor(sri.owner.id);
  cookies.staff = await cookieFor(staff.id);
  cookies.buyer = await cookieFor(buyer.id);

  // Written in time order, so the id order is the time order. WIB is UTC+7: 17:00Z is the next day there.
  const at = (iso: string) => new Date(iso);
  await t.owner.db.insert(s.auditLogs).values([
    { at: at('2026-12-05T10:00:00Z'), actorUserId: sri.owner.id, actorRole: 'pemilik', action: 'tes.kas_dibatalkan', category: 'keuangan',
      storeId: sri.storeId, objectType: 'kas', objectId: 'k-1', reason: 'salah catat Rp50.000', detail: { amount: 50000, phone: sri.owner.phone } },
    { at: at('2026-12-06T16:59:00Z'), actorUserId: adminId, actorRole: 'admin_platform', action: 'tes.toko_dibuka', category: 'akun',
      storeId: sri.storeId, objectType: 'toko', objectId: sri.storeId, reason: 'Pendaftaran diperiksa' },
    { at: at('2026-12-06T17:00:00Z'), actorUserId: sri.owner.id, actorRole: 'pemilik', action: 'tes.karyawan_ditambah', category: 'akun',
      result: 'ditolak', storeId: sri.storeId, objectType: 'anggota', objectId: 'a-1' },
    { at: at('2026-12-07T16:59:00Z'), actorUserId: joko.owner.id, actorRole: 'pemilik', action: 'tes.rekening_diubah', category: 'pengaturan',
      storeId: joko.storeId, objectType: 'rekening', objectId: 'r-1', detail: { before: '1234' } },
    { at: at('2026-12-07T17:00:00Z'), actorUserId: null, actorRole: 'sistem', action: 'tes.paket_diturunkan', category: 'tagihan',
      storeId: joko.storeId, objectType: 'langganan', objectId: 'l-1' },
    { at: at('2026-12-08T03:00:00Z'), actorUserId: adminId, actorRole: 'admin_platform', action: 'tes.akses_dibuka', category: 'akses_support',
      storeId: sri.storeId, objectType: 'toko', objectId: sri.storeId, reason: 'Pedagang tidak bisa masuk', ticketNumber: 'TKT-1042' },
  ]);
});
afterAll(async () => {
  await app?.close();
  await t?.drop();
  await r.close();
});

const URL = '/v1/admin/audit';

describe('who may look', () => {
  it.each(['owner', 'staff', 'buyer'])('refuses a %s', async (who) => {
    const res = await get(URL, cookies[who]!);
    expect(res.statusCode).toBe(403);
    expect(res.json().error.code).toBe('tidak_diizinkan');
  });

  it('refuses a request without a session', async () => {
    expect((await app.inject({ method: 'GET', url: URL, headers: { origin: WEB } })).statusCode).toBe(401);
  });

  it('refuses an admin who has not entered the authenticator code', async () => {
    expect((await get(URL, await cookieFor((await createUser(t.owner.db, 'Admin tanpa kode', true)).id))).statusCode).toBe(403);
  });
});

describe('GET /v1/admin/audit', () => {
  it('lists every entry, newest first', async () => {
    const page = await entries(`${URL}?limit=100`);
    expect(page.items.map((item) => item.id)).toEqual(await allIds());
    expect(page.nextCursor).toBeNull();
  });

  it('shows who did what, where, and with which ticket', async () => {
    const page = await entries(`${URL}?category=akses_support`);
    expect(page.items).toEqual([{
      id: expect.any(Number), at: '2026-12-08T03:00:00.000Z', actor: { id: adminId, name: 'Admin', role: 'admin_platform' },
      action: 'tes.akses_dibuka', category: 'akses_support', result: 'berhasil',
      store: { id: sri.storeId, slug: 'sayur-bu-sri', name: 'sayur-bu-sri' },
      objectType: 'toko', objectId: sri.storeId, reason: 'Pedagang tidak bisa masuk', ticketNumber: 'TKT-1042',
    }]);
  });

  it('shows an action of the system without an actor', async () => {
    const [entry] = (await entries(`${URL}?category=tagihan`)).items;
    expect(entry!.actor).toBeNull();
    expect(entry!.action).toBe('tes.paket_diturunkan');
  });

  it('never shows the detail or a phone number, anywhere', async () => {
    const raw = (await asAdmin(`${URL}?limit=100`)).body;
    expect(raw).not.toContain('"detail"');
    expect(raw).not.toContain(sri.owner.phone);
    expect(raw).not.toContain(sri.owner.phone.slice(3));
    // The ids are random UUIDs: any four digits can turn up in one by chance, so the digits are looked for outside them.
    const withoutIds = raw.replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g, '');
    expect(withoutIds).not.toContain('50000');
    expect(withoutIds).not.toContain('1234');
    expect(raw).not.toMatch(/phone|"phone"|no_wa/i);
  });

  it('shows no reason for a finance entry (rule 5), but the rest of it, and keeps the reason of the others', async () => {
    const [finance] = (await entries(`${URL}?category=keuangan`)).items;
    expect(finance).toMatchObject({ action: 'tes.kas_dibatalkan', objectType: 'kas', objectId: 'k-1', reason: null });
    expect(JSON.stringify(finance)).not.toContain('Rp50.000');
    const [account] = (await entries(`${URL}?category=akun&result=berhasil`)).items;
    expect(account!.reason).toBe('Pendaftaran diperiksa');
  });

  it('filters by category, by result and by store', async () => {
    expect((await entries(`${URL}?category=pengaturan`)).items.map((i) => i.action)).toEqual(['tes.rekening_diubah']);
    expect((await entries(`${URL}?result=ditolak`)).items.map((i) => i.action)).toEqual(['tes.karyawan_ditambah']);
    const joko_ = (await entries(`${URL}?storeId=${joko.storeId}`)).items.map((i) => i.action).filter((a) => a.startsWith('tes.'));
    expect(joko_).toEqual(['tes.paket_diturunkan', 'tes.rekening_diubah']);
    expect((await entries(`${URL}?storeId=${joko.storeId}&category=tagihan`)).items).toHaveLength(1);
    expect((await entries(`${URL}?storeId=${joko.storeId}&category=keuangan`)).items).toEqual([]);
  });

  it('filters by day in WIB: 17:00 UTC already belongs to the next day', async () => {
    const day = async (from: string, to: string) =>
      (await entries(`${URL}?from=${from}&to=${to}&limit=100`)).items.map((i) => i.action).filter((a) => a.startsWith('tes.'));
    expect(await day('2026-12-07', '2026-12-07')).toEqual(['tes.rekening_diubah', 'tes.karyawan_ditambah']);
    expect(await day('2026-12-08', '2026-12-08')).toEqual(['tes.akses_dibuka', 'tes.paket_diturunkan']);
    expect(await day('2026-12-06', '2026-12-06')).toEqual(['tes.toko_dibuka']);
    expect(await day('2026-12-05', '2026-12-05')).toEqual(['tes.kas_dibatalkan']);
    expect(await day('2026-12-05', '2026-12-08')).toHaveLength(6);
  });

  it('accepts a start without an end and an end without a start', async () => {
    const from = (await entries(`${URL}?from=2026-12-08&limit=100`)).items.map((i) => i.action).filter((a) => a.startsWith('tes.'));
    expect(from).toEqual(['tes.akses_dibuka', 'tes.paket_diturunkan']);
    const to = (await entries(`${URL}?to=2026-12-05&limit=100`)).items.map((i) => i.action).filter((a) => a.startsWith('tes.'));
    expect(to).toEqual(['tes.kas_dibatalkan']);
  });

  it('pages through everything once, ends with a null cursor, and never repeats an entry', async () => {
    const expected = await allIds();
    const seen: number[] = [];
    let cursor: string | null = null;
    let pages = 0;
    do {
      const page: { items: Entry[]; nextCursor: string | null } =
        await entries(`${URL}?limit=3${cursor ? `&cursor=${cursor}` : ''}`);
      seen.push(...page.items.map((item) => item.id));
      cursor = page.nextCursor;
      pages += 1;
    } while (cursor && pages < 20);
    expect(seen).toEqual(expected);
    expect(pages).toBe(Math.ceil(expected.length / 3));
  });

  it('keeps the filter while paging', async () => {
    const first = await entries(`${URL}?category=akun&limit=1`);
    expect(first.items).toHaveLength(1);
    expect(first.nextCursor).not.toBeNull();
    const second = await entries(`${URL}?category=akun&limit=1&cursor=${first.nextCursor}`);
    expect(second.items).toHaveLength(1);
    expect(second.items[0]!.category).toBe('akun');
    expect(second.items[0]!.id).toBeLessThan(first.items[0]!.id);
  });

  it('refuses a bad cursor, an unknown filter value, a store that is not an id, and a range the wrong way round', async () => {
    for (const bad of ['cursor=bukan-angka', 'cursor=1.5', 'cursor=-3', 'cursor=0', 'cursor=01', 'cursor=9999999999999999', 'category=lainnya', 'result=gagal', 'storeId=toko-1',
      'from=2026-12-08&to=2026-12-01', 'from=08-12-2026', 'limit=0', 'limit=101']) {
      expect((await asAdmin(`${URL}?${bad}`)).statusCode, bad).toBe(400);
    }
  });

  it('answers an empty page for a filter that matches nothing', async () => {
    const page = await entries(`${URL}?storeId=00000000-0000-4000-8000-000000000000`);
    expect(page).toEqual({ items: [], nextCursor: null });
  });

  it('does not write to the log by being read, and leaves the entries as they were', async () => {
    const before = await count();
    const row = (await t.owner.db.select().from(s.auditLogs).where(eq(s.auditLogs.action, 'tes.kas_dibatalkan')))[0]!;
    await entries(`${URL}?limit=100`);
    expect(await count()).toBe(before);
    expect((await t.owner.db.select().from(s.auditLogs).where(eq(s.auditLogs.id, row.id)))[0]).toEqual(row);
  });

  // Last: the log is append-only, so this entry stays for the tests above if it came earlier.
  it('shows an entry that belongs to no store with store null', async () => {
    await t.owner.db.insert(s.auditLogs).values({ actorUserId: adminId, actorRole: 'admin_platform', action: 'tes.pengaturan_platform', category: 'pengaturan' });
    const [entry] = (await entries(`${URL}?category=pengaturan&limit=1`)).items;
    expect(entry).toMatchObject({ action: 'tes.pengaturan_platform', store: null, objectType: null, objectId: null });
  });
});
