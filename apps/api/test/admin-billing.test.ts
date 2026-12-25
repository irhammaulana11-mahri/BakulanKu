/** W-07d stage 3b: prices, the platform account and manual invoices, by an admin; and the owner's billing page. */
import { apiSchema } from '@bakulanku/shared';
import { desc, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as s from '../../../packages/db/src/schema';
import { createStoreWithData, createUser } from '../../../packages/db/test/fixtures';
import { createTestDatabase, type TestDatabase } from '../../../packages/db/test/setup';
import { buildApp } from '../src/app';
import { createOtpService } from '../src/otp';
import { createTotpGate, setTotpKey, totpCode } from '../src/totp';
import { contract } from '../src/routes/contract';
import { createSession } from '../src/session';
import { proveAdmin } from './proven-admin';
import { createTestRedis } from './redis';

const WEB = 'https://bakulanku.test';
const clock = { now: new Date('2026-12-09T05:00:00Z') };
let t: TestDatabase;
const r = createTestRedis();
let app: Awaited<ReturnType<typeof buildApp>>;
const cookies: Record<string, string> = {};
const stores: Record<string, string> = {};
let ip = 0;
const TOTP_SECRET = 'test-totp-secret-that-is-long-enough-123456';
let adminKey: Buffer;
/**
 * A code works once and only moves forward. Tests that want a fresh code first forget the last used step, so the clock
 * (which other tests depend on for dates) never has to move.
 */
let adminId = '';
const codeNow = () => totpCode(adminKey, Math.floor(clock.now.getTime() / 30_000));
const atNextStep = async <T>(work: (code: string) => Promise<T>): Promise<T> => {
  await t.owner.db.update(s.adminTotp).set({ lastStep: null }).where(eq(s.adminTotp.userId, adminId));
  return work(codeNow());
};

/** One session per person at a given test time: an admin or employee who signs in again ends the one before, so a test reuses its session. */
const sessions = new Map<string, string>();
const cookieFor = async (userId: string) => {
  const key = `${userId}@${clock.now.getTime()}`;
  const known = sessions.get(key) ?? (await createSession(t.app.db, userId, clock.now)).token;
  sessions.set(key, known);
  return `__Host-bk_session=${known}`;
};
const call = (method: 'GET' | 'POST' | 'PUT', url: string, cookie?: string, payload?: object) =>
  app.inject({ method, url, payload, headers: { origin: WEB, ...(cookie ? { cookie } : {}) }, remoteAddress: `10.8.0.${(++ip % 200) + 1}` });
const WHY = { ticketNumber: 'TKT-3001', reason: 'Transfer sudah diterima' };
const A = () => cookies.admin!;
const issue = (storeId: string, payload: object = {}) =>
  call('POST', `/v1/admin/stores/${storeId}/invoices`, A(), { plan: 'pedagang', cycle: 'bulanan', periodStart: '2027-01-31', ...WHY, ...payload });
const pay = (storeId: string, invoiceId: string, payload: object = {}) =>
  call('POST', `/v1/admin/stores/${storeId}/invoices/${invoiceId}/mark-paid`, A(), { reference: 'TRF-0912', ...WHY, ...payload });
const cancel = (storeId: string, invoiceId: string) =>
  call('POST', `/v1/admin/stores/${storeId}/invoices/${invoiceId}/cancel`, A(), WHY);
const setPrices = (items: object[], payload: object = {}) => call('PUT', '/v1/admin/platform/prices', A(), { items, ...WHY, ...payload });
const setAccount = (payload: object = {}) => atNextStep((code) =>
  call('PUT', '/v1/admin/platform/bank-account', A(), { bankName: 'BCA', accountNumber: '5550123456', accountHolder: 'PT Contoh', totpCode: code, ...WHY, ...payload }));
const billing = (storeId: string, cookie = cookies.owner!) => call('GET', `/v1/merchant/stores/${storeId}/billing`, cookie);
const sub = async (storeId: string) => (await t.owner.db.select().from(s.subscriptions).where(eq(s.subscriptions.storeId, storeId)))[0]!;
const invoicesOf = (storeId: string) => t.owner.db.select().from(s.invoices).where(eq(s.invoices.storeId, storeId));
const audits = (action: string) => t.owner.db.select().from(s.auditLogs).where(eq(s.auditLogs.action, action)).orderBy(desc(s.auditLogs.id));

beforeAll(async () => {
  t = await createTestDatabase();
  const otp = createOtpService({ redis: r.redis, secret: 'test-secret-that-is-long-enough-123456', keyPrefix: r.prefix, deliver: async () => {} });
  app = await buildApp({ services: { db: t.app.db, otp, totp: createTotpGate({ redis: r.redis, secret: TOTP_SECRET, keyPrefix: `${r.prefix}totp:` }), now: () => clock.now, webUrl: WEB, notify: async () => {} }, allowedOrigins: [WEB], routes: [...contract] });
  await app.ready();
  const market = (await t.owner.db.insert(s.markets).values({ name: 'Pasar', city: 'Kota' }).returning())[0]!;
  adminId = (await createUser(t.owner.db, 'Admin', true)).id;
  adminKey = await setTotpKey(t.owner.db, TOTP_SECRET, adminId);
  cookies.admin = await proveAdmin(t, await cookieFor(adminId), clock.now);
  cookies.stale = await cookieFor((await createUser(t.owner.db, 'Admin tanpa kode', true)).id); // one session per admin, so this is another admin
  for (const name of ['a', 'b', 'c', 'd', 'e', 'f']) {
    const made = await createStoreWithData(t.owner.db, `toko-${name}`, market.id);
    stores[name] = made.storeId;
    cookies[`owner-${name}`] = await cookieFor(made.owner.id);
  }
  cookies.owner = cookies['owner-a']!;
  const staff = await createUser(t.owner.db, 'Karyawan');
  await t.owner.db.insert(s.memberships).values({ userId: staff.id, storeId: stores.a!, role: 'karyawan' });
  cookies.staff = await cookieFor(staff.id);
});
afterAll(async () => {
  await app?.close();
  await t?.drop();
  await r.close();
});

describe('only an admin who proved themselves', () => {
  const routes: [string, string, object | undefined][] = [
    ['GET', '/v1/admin/platform/prices', undefined],
    ['PUT', '/v1/admin/platform/prices', { items: [{ plan: 'pedagang', cycle: 'bulanan', amount: 1 }], ...WHY }],
    ['GET', '/v1/admin/platform/bank-account', undefined],
    ['PUT', '/v1/admin/platform/bank-account', { bankName: 'BCA', accountNumber: '5550123456', accountHolder: 'PT X', totpCode: '123456', ...WHY }],
    ['POST', '/v1/admin/stores/00000000-0000-4000-8000-000000000001/invoices', { plan: 'pedagang', cycle: 'bulanan', periodStart: '2027-01-01', ...WHY }],
    ['POST', '/v1/admin/stores/00000000-0000-4000-8000-000000000001/invoices/00000000-0000-4000-8000-000000000002/mark-paid', { reference: 'x', ...WHY }],
    ['POST', '/v1/admin/stores/00000000-0000-4000-8000-000000000001/invoices/00000000-0000-4000-8000-000000000002/cancel', WHY],
  ];
  it.each(routes)('%s %s refuses nobody, an owner, an employee, and an admin who has not given the authenticator code', async (method, url, payload) => {
    const outcomes = [undefined, cookies.owner, cookies.staff, cookies.stale].map((cookie) => call(method as 'GET', url, cookie, payload));
    const statuses = (await Promise.all(outcomes)).map((res) => res.statusCode);
    expect(statuses[0]).toBe(401);
    for (const status of statuses.slice(1)) expect([403, 404]).toContain(status);
  });
});

describe('prices', () => {
  it('lists one line per paid plan and cycle, with the monthly ones from the PRD and the yearly ones empty', async () => {
    const res = await call('GET', '/v1/admin/platform/prices', A());
    expect(res.statusCode).toBe(200);
    expect(apiSchema.planPriceList.safeParse(res.json()).success).toBe(true);
    expect(res.json().items.map((i: { plan: string; cycle: string; amount: number | null }) => `${i.plan}/${i.cycle}/${i.amount}`)).toEqual([
      'pedagang/bulanan/29000', 'pedagang/tahunan/null', 'juragan/bulanan/59000', 'juragan/tahunan/null',
    ]);
  });

  it('refuses a change without a ticket or a reason, and a negative or fractional price', async () => {
    const item = { plan: 'pedagang', cycle: 'tahunan', amount: 290000 };
    expect((await call('PUT', '/v1/admin/platform/prices', A(), { items: [item] })).statusCode).toBe(400);
    expect((await call('PUT', '/v1/admin/platform/prices', A(), { items: [item], ticketNumber: 'T', reason: 'x' })).statusCode).toBe(400);
    expect((await setPrices([{ ...item, amount: -5 }])).statusCode).toBe(400);
    expect((await setPrices([{ ...item, amount: 10.5 }])).statusCode).toBe(400);
  });

  it('sets a price, audits what changed with the ticket and reason, and leaves the others alone', async () => {
    const res = await setPrices([{ plan: 'pedagang', cycle: 'tahunan', amount: 290000 }]);
    expect(res.statusCode).toBe(200);
    expect(res.json().items.find((i: { plan: string; cycle: string }) => i.plan === 'pedagang' && i.cycle === 'tahunan')).toMatchObject({ amount: 290000 });
    expect(res.json().items.find((i: { plan: string; cycle: string }) => i.plan === 'juragan' && i.cycle === 'bulanan')).toMatchObject({ amount: 59000 });
    const [row] = await audits('platform.harga_diubah');
    expect(row).toMatchObject({ result: 'berhasil', category: 'pengaturan', ticketNumber: 'TKT-3001', reason: WHY.reason });
    expect(row!.detail).toEqual({ changed: [{ plan: 'pedagang', cycle: 'tahunan', before: null, after: 290000 }] });
  });

  it('refuses a change that changes nothing, and audits the refusal', async () => {
    const res = await setPrices([{ plan: 'pedagang', cycle: 'tahunan', amount: 290000 }]);
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('tidak_ada_perubahan');
    expect((await audits('platform.harga_diubah'))[0]).toMatchObject({ result: 'ditolak' });
  });

  it('refuses the same plan and cycle twice, and Pemula', async () => {
    const item = { plan: 'pedagang', cycle: 'bulanan', amount: 1 };
    expect((await setPrices([item, item])).statusCode).toBe(400);
    expect((await setPrices([{ ...item, plan: 'pemula' }])).statusCode).toBe(400);
  });

  it('can clear a price again with null, and can set 0 for free', async () => {
    expect((await setPrices([{ plan: 'juragan', cycle: 'tahunan', amount: 0 }])).statusCode).toBe(200);
    const cleared = await setPrices([{ plan: 'pedagang', cycle: 'tahunan', amount: null }]);
    expect(cleared.json().items.find((i: { plan: string; cycle: string }) => i.plan === 'pedagang' && i.cycle === 'tahunan').amount).toBeNull();
  });
});

describe('the platform bank account', () => {
  it('starts empty', async () => {
    expect((await call('GET', '/v1/admin/platform/bank-account', A())).json()).toEqual({ configured: false, bankName: null, accountNumberMasked: null, accountHolder: null, updatedAt: null });
  });

  it('is saved and answered masked, and the audit row has the last four digits, never the whole number', async () => {
    const res = await setAccount();
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ configured: true, bankName: 'BCA', accountNumberMasked: '••••3456', accountHolder: 'PT Contoh' });
    expect(res.body).not.toContain('5550123456');
    const [row] = await audits('platform.rekening_diubah');
    expect(row).toMatchObject({ result: 'berhasil', category: 'pengaturan', ticketNumber: 'TKT-3001' });
    expect(JSON.stringify(row)).not.toContain('5550123456');
    expect(row!.detail).toMatchObject({ firstTime: true, lastFourAfter: '3456' });
    expect(JSON.stringify((await call('GET', '/v1/admin/platform/bank-account', A())).json())).not.toContain('5550123456');
  });

  it('needs a fresh authenticator code for this change, not only the one from signing in', async () => {
    const before = (await audits('platform.rekening_diubah')).length;
    const missing = await call('PUT', '/v1/admin/platform/bank-account', A(), { bankName: 'BCA', accountNumber: '9990001111', accountHolder: 'PT Lain', ...WHY });
    expect(missing.statusCode).toBe(400);
    const wrong = await setAccount({ accountNumber: '9990001111', totpCode: '000000' });
    expect(wrong.statusCode).toBe(400);
    expect(wrong.json().error.code).toBe('kode_salah');
    expect(JSON.stringify((await call('GET', '/v1/admin/platform/bank-account', A())).json())).not.toContain('1111');
    const audit = await audits('platform.rekening_diubah');
    expect(audit).toHaveLength(before + 1);
    expect(audit[0]).toMatchObject({ result: 'ditolak' });
    expect(JSON.stringify(audit[0])).not.toMatch(/000000|9990001111/);
  });

  it('accepts a code once only, and the same code cannot confirm a second change', async () => {
    let used = '';
    const first = await atNextStep((code) => { used = code; return call('PUT', '/v1/admin/platform/bank-account', A(), { bankName: 'BCA', accountNumber: '5550123456', accountHolder: 'PT Contoh', totpCode: code, ...WHY }); });
    expect(first.statusCode).toBe(200);
    // The same code, in the same 30 seconds.
    const again = await call('PUT', '/v1/admin/platform/bank-account', A(), { bankName: 'BRI', accountNumber: '777700001111', accountHolder: 'PT Contoh', totpCode: used, ...WHY });
    expect(again.statusCode).toBe(400);
    expect(again.json().error.code).toBe('kode_salah');
    expect(JSON.stringify((await call('GET', '/v1/admin/platform/bank-account', A())).json())).toContain('BCA');
  });

  it('lets only one of two requests with the same code through, when they arrive together', async () => {
    const results = await atNextStep((code) => Promise.all(['BCA', 'BRI'].map((bankName) =>
      call('PUT', '/v1/admin/platform/bank-account', A(), { bankName, accountNumber: '5550123456', accountHolder: 'PT Contoh', totpCode: code, ...WHY }))));
    expect(results.map((res) => res.statusCode).sort()).toEqual([200, 400]);
    await setAccount();
  });

  it('shares the wrong-code limit with signing in, and a good code clears it', async () => {
    for (let tries = 0; tries < 3; tries += 1) expect((await setAccount({ totpCode: '111111' })).statusCode).toBe(400);
    expect((await setAccount()).statusCode).toBe(200);
    // Cleared: five more wrong ones are allowed again before the lock.
    for (let tries = 0; tries < 5; tries += 1) expect((await setAccount({ totpCode: '111111' })).statusCode).toBe(400);
    expect((await setAccount({ totpCode: '111111' })).statusCode).toBe(429);
    expect((await call('POST', '/v1/admin/totp/verify', A(), { code: '111111' })).statusCode).toBe(429);
    await r.redis.del(...(await r.redis.keys(`${r.prefix}totp:*`)));
  });

  it('counts wrong codes with the sign-in limit and stops guessing', async () => {
    let last = 0;
    for (let tries = 0; tries < 8; tries += 1) last = (await setAccount({ totpCode: '111111' })).statusCode;
    expect(last).toBe(429);
    expect((await setAccount()).statusCode).toBe(429);
    await r.redis.del(...(await r.redis.keys(`${r.prefix}totp:*`)));
  });

  it('refuses a number with spaces, a bank off the list, and a missing ticket', async () => {
    expect((await setAccount({ accountNumber: '5550 1234' })).statusCode).toBe(400);
    expect((await setAccount({ bankName: 'Bank Rahasia' })).statusCode).toBe(400);
    expect((await setAccount({ ticketNumber: '' })).statusCode).toBe(400);
  });

  it('changing it again keeps the trail: before and after, by the last four digits', async () => {
    await setAccount({ bankName: 'BRI', accountNumber: '777700001111' });
    expect((await audits('platform.rekening_diubah'))[0]!.detail).toMatchObject({ firstTime: false, bankBefore: 'BCA', bankAfter: 'BRI', lastFourBefore: '3456', lastFourAfter: '1111' });
    await setAccount();
  });
});

describe('issuing an invoice', () => {
  it('takes the amount from the price table and works out the end of the period in the database', async () => {
    const res = await issue(stores.c!);
    expect(res.statusCode).toBe(201);
    const invoice = res.json().invoices.find((i: { periodStart: string }) => i.periodStart === '2027-01-31');
    expect(invoice).toMatchObject({ plan: 'pedagang', cycle: 'bulanan', amount: 29000, status: 'belum_dibayar', periodEnd: '2027-02-28', dueDate: '2027-01-31', reference: null });
    expect(apiSchema.adminSubscription.safeParse(res.json()).success).toBe(true);
  });

  it('does not let the admin type an amount', async () => {
    expect((await issue(stores.c!, { amount: 1, periodStart: '2027-03-01' })).statusCode).toBe(400);
  });

  it('keeps the amount of an invoice when the price changes later', async () => {
    await setPrices([{ plan: 'pedagang', cycle: 'bulanan', amount: 35000 }]);
    const [old] = (await invoicesOf(stores.c!)).filter((i) => i.periodStart === '2027-01-31');
    expect(old!.amount).toBe(29000);
    const res = await issue(stores.c!, { periodStart: '2027-02-28', dueDate: '2027-03-05' });
    expect(res.json().invoices.find((i: { periodStart: string }) => i.periodStart === '2027-02-28')).toMatchObject({ amount: 35000, dueDate: '2027-03-05' });
    await setPrices([{ plan: 'pedagang', cycle: 'bulanan', amount: 29000 }]);
  });

  it('refuses a cycle without a price (409) and a free one (409), and audits both', async () => {
    const none = await issue(stores.c!, { cycle: 'tahunan', periodStart: '2027-05-01' });
    expect(none.statusCode).toBe(409);
    expect(none.json().error.code).toBe('harga_belum_diatur');
    const free = await issue(stores.c!, { plan: 'juragan', cycle: 'tahunan', periodStart: '2027-05-01' });
    expect(free.statusCode).toBe(409);
    expect(free.json().error.code).toBe('harga_gratis');
    const rows = await audits('admin.tagihan_dibuat');
    expect(rows.slice(0, 2).map((r) => r.result)).toEqual(['ditolak', 'ditolak']);
    expect(rows.slice(0, 2).map((r) => (r.detail as { why: string }).why)).toEqual(['harga_gratis', 'harga_belum_diatur']);
    expect((await invoicesOf(stores.c!)).some((i) => i.periodStart === '2027-05-01')).toBe(false);
  });

  it('refuses a second live invoice for the same period, and allows it again after a cancel', async () => {
    const again = await issue(stores.c!);
    expect(again.statusCode).toBe(409);
    expect(again.json().error.code).toBe('tagihan_sudah_ada');
    const first = (await invoicesOf(stores.c!)).find((i) => i.periodStart === '2027-01-31')!;
    expect((await cancel(stores.c!, first.id)).statusCode).toBe(200);
    expect((await issue(stores.c!)).statusCode).toBe(201);
  });

  it('two admins issuing the same period at once make one invoice', async () => {
    const results = await Promise.all([issue(stores.d!, { periodStart: '2027-06-01' }), issue(stores.d!, { periodStart: '2027-06-01' })]);
    expect(results.map((r) => r.statusCode).sort()).toEqual([201, 409]);
    expect((await invoicesOf(stores.d!)).filter((i) => i.periodStart === '2027-06-01')).toHaveLength(1);
  });

  it('answers 404 for an unknown store and writes the refusal without that store id', async () => {
    const res = await issue('00000000-0000-4000-8000-0000000000aa');
    expect(res.statusCode).toBe(404);
    expect((await audits('admin.tagihan_dibuat'))[0]).toMatchObject({ result: 'ditolak', storeId: null });
  });

  it('audits the issue with the ticket, the reason and the figures', async () => {
    const [row] = (await audits('admin.tagihan_dibuat')).filter((r) => r.result === 'berhasil');
    expect(row).toMatchObject({ category: 'tagihan', ticketNumber: 'TKT-3001', reason: WHY.reason });
    expect(row!.detail).toMatchObject({ plan: 'pedagang', cycle: 'bulanan', amount: expect.any(Number) });
  });
});

describe('marking an invoice paid', () => {
  const unpaid = async (storeId: string, periodStart: string, extra: object = {}) =>
    (await issue(storeId, { periodStart, ...extra })).json().invoices.find((i: { periodStart: string }) => i.periodStart === periodStart).id as string;

  it('settles it, sets plan and cycle, ends the trial and starts the period from now when there was none', async () => {
    await t.owner.db.update(s.subscriptions).set({ trialEndsAt: new Date('2027-03-01T00:00:00Z') }).where(eq(s.subscriptions.storeId, stores.e!));
    const id = await unpaid(stores.e!, '2027-01-10');
    const res = await pay(stores.e!, id);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ plan: 'pedagang', cycle: 'bulanan', trialEndsAt: null, periodEndsAt: '2027-01-09T05:00:00.000Z' });
    expect(res.json().invoices.find((i: { id: string }) => i.id === id)).toMatchObject({ status: 'lunas', paidAt: clock.now.toISOString(), reference: 'TRF-0912' });
    expect(await sub(stores.e!)).toMatchObject({ plan: 'pedagang', cycle: 'bulanan', trialEndsAt: null });
  });

  it('adds to the end of a period that has not run out, so a second payment does not lose days', async () => {
    const id = await unpaid(stores.e!, '2027-02-10');
    const res = await pay(stores.e!, id);
    expect(res.json().periodEndsAt).toBe('2027-02-09T05:00:00.000Z');
  });

  it('a yearly invoice adds twelve months and sets the cycle', async () => {
    await setPrices([{ plan: 'juragan', cycle: 'tahunan', amount: 590000 }]);
    const id = await unpaid(stores.f!, '2027-01-01', { plan: 'juragan', cycle: 'tahunan' });
    const res = await pay(stores.f!, id);
    expect(res.json()).toMatchObject({ plan: 'juragan', cycle: 'tahunan', periodEndsAt: '2027-12-09T05:00:00.000Z' });
    expect((await sub(stores.f!)).currentPeriodEndsAt!.toISOString()).toBe('2027-12-09T05:00:00.000Z');
  });

  it('starts from now, not from a period that ended long ago', async () => {
    await t.owner.db.update(s.subscriptions).set({ currentPeriodEndsAt: new Date('2026-06-01T00:00:00Z') }).where(eq(s.subscriptions.storeId, stores.d!));
    const id = await unpaid(stores.d!, '2027-07-01');
    expect((await pay(stores.d!, id)).json().periodEndsAt).toBe('2027-01-09T05:00:00.000Z');
  });

  it('is final: paying or cancelling a paid invoice answers 409 and changes nothing', async () => {
    const before = await sub(stores.e!);
    const paid = (await invoicesOf(stores.e!)).find((i) => i.periodStart === '2027-01-10')!;
    for (const res of [await pay(stores.e!, paid.id), await cancel(stores.e!, paid.id)]) {
      expect(res.statusCode).toBe(409);
      expect(res.json().error.code).toBe('tagihan_sudah_selesai');
    }
    expect((await sub(stores.e!)).currentPeriodEndsAt).toEqual(before.currentPeriodEndsAt);
    expect((await audits('admin.tagihan_lunas'))[0]).toMatchObject({ result: 'ditolak' });
  });

  it('refuses a cancelled invoice, an invoice of another store, and an unknown one (404)', async () => {
    const id = await unpaid(stores.e!, '2027-08-01');
    await cancel(stores.e!, id);
    expect((await pay(stores.e!, id)).json().error.code).toBe('tagihan_sudah_selesai');
    const other = (await invoicesOf(stores.a!))[0]!;
    expect((await pay(stores.e!, other.id)).json().error.code).toBe('tagihan_tidak_ditemukan');
    expect((await pay(stores.e!, '00000000-0000-4000-8000-0000000000bb')).statusCode).toBe(404);
    expect((await invoicesOf(stores.a!))[0]!.status).toBe('belum_dibayar');
  });

  it('needs a reference, a ticket and a reason', async () => {
    const id = await unpaid(stores.e!, '2027-09-01');
    expect((await call('POST', `/v1/admin/stores/${stores.e}/invoices/${id}/mark-paid`, A(), WHY)).statusCode).toBe(400);
    expect((await pay(stores.e!, id, { ticketNumber: '' })).statusCode).toBe(400);
    expect((await invoicesOf(stores.e!)).find((i) => i.id === id)!.status).toBe('belum_dibayar');
  });

  it('two admins marking the same invoice at once extend the period once', async () => {
    const id = await unpaid(stores.f!, '2027-10-01');
    const before = (await sub(stores.f!)).currentPeriodEndsAt!;
    const results = await Promise.all([pay(stores.f!, id), pay(stores.f!, id)]);
    expect(results.map((r) => r.statusCode).sort()).toEqual([200, 409]);
    const after = (await sub(stores.f!)).currentPeriodEndsAt!;
    expect(after.toISOString()).toBe(new Date(Date.UTC(before.getUTCFullYear(), before.getUTCMonth() + 1, before.getUTCDate(), 5)).toISOString());
  });

  it('one marks it paid while another cancels it: one wins, the other gets 409, and the end state is consistent', async () => {
    const id = await unpaid(stores.e!, '2027-11-01');
    const before = (await sub(stores.e!)).currentPeriodEndsAt!.getTime();
    const [a, b] = await Promise.all([pay(stores.e!, id), cancel(stores.e!, id)]);
    expect([a.statusCode, b.statusCode].sort()).toEqual([200, 409]);
    const status = (await invoicesOf(stores.e!)).find((i) => i.id === id)!.status;
    const moved = (await sub(stores.e!)).currentPeriodEndsAt!.getTime() !== before;
    expect(status === 'lunas').toBe(moved);
  });

  it('one marks it paid while another changes the plan by hand: both finish, in some order, and the subscription is one of the two end states', async () => {
    const id = await unpaid(stores.d!, '2027-12-01');
    const change = call('POST', `/v1/admin/stores/${stores.d}/subscription/change`, A(), { plan: 'juragan', cycle: 'bulanan', periodEndsAt: '2030-01-01T00:00:00.000Z', ...WHY });
    const [a, b] = await Promise.all([pay(stores.d!, id), change]);
    expect([a.statusCode, b.statusCode]).toEqual([200, 200]);
    const end = await sub(stores.d!);
    // Paid last: Pedagang from the invoice, the period moved on from the manual date. Changed last: Juragan until 2030, as set by hand.
    const paidLast = end.plan === 'pedagang' && end.currentPeriodEndsAt!.getUTCFullYear() === 2030;
    const changedLast = end.plan === 'juragan' && end.currentPeriodEndsAt!.toISOString() === '2030-01-01T00:00:00.000Z';
    expect(paidLast || changedLast).toBe(true);
    expect((await invoicesOf(stores.d!)).find((i) => i.id === id)!.status).toBe('lunas');
  });

  it('audits it with the amount, the reference and the plan before and after', async () => {
    const [row] = (await audits('admin.tagihan_lunas')).filter((r) => r.result === 'berhasil');
    expect(row).toMatchObject({ category: 'tagihan', ticketNumber: 'TKT-3001' });
    expect(row!.detail).toMatchObject({ amount: expect.any(Number), reference: 'TRF-0912', before: expect.any(Object), after: expect.any(Object) });
  });
});

describe('cancelling', () => {
  it('cancels an unpaid invoice without touching the subscription, and audits it', async () => {
    const before = await sub(stores.c!);
    const mine = (await invoicesOf(stores.c!)).find((i) => i.status === 'belum_dibayar' && i.periodStart === '2027-01-31')!;
    const res = await cancel(stores.c!, mine.id);
    expect(res.statusCode).toBe(200);
    expect(res.json().invoices.find((i: { id: string }) => i.id === mine.id).status).toBe('batal');
    expect(await sub(stores.c!)).toEqual(before);
    expect((await audits('admin.tagihan_batal'))[0]).toMatchObject({ result: 'berhasil', category: 'tagihan' });
  });

  it('answers 404 for an unknown store or invoice', async () => {
    expect((await cancel('00000000-0000-4000-8000-0000000000aa', '00000000-0000-4000-8000-0000000000bb')).statusCode).toBe(404);
    expect((await cancel(stores.c!, '00000000-0000-4000-8000-0000000000bb')).statusCode).toBe(404);
  });
});

describe('what the owner sees', () => {
  it('shows the plan and the invoices in the shape of the contract, without the admin note or the provider reference', async () => {
    const res = await billing(stores.e!, cookies['owner-e']);
    expect(res.statusCode).toBe(200);
    expect(apiSchema.merchantBilling.safeParse(res.json()).success).toBe(true);
    expect(res.json()).toMatchObject({ plan: 'pedagang', cycle: 'bulanan' });
    expect(res.body).not.toContain('TRF-0912');
    expect(res.body).not.toContain('referensi');
  });

  it('gives the account to transfer to only while there is an unpaid invoice, and tells every cache not to keep it', async () => {
    const first = await billing(stores.a!);
    expect(first.headers['cache-control']).toBe('no-store');
    const withUnpaid = first.json();
    expect(withUnpaid.invoices.some((i: { status: string }) => i.status === 'belum_dibayar')).toBe(true);
    expect(withUnpaid.payTo).toEqual({ bankName: 'BCA', accountNumber: '5550123456', accountHolder: 'PT Contoh' });
    const only = (await invoicesOf(stores.a!))[0]!;
    await cancel(stores.a!, only.id);
    expect((await billing(stores.a!)).json().payTo).toBeNull();
  });

  it('refuses an employee, a stranger, and an owner of another store, and shows no one the account of another', async () => {
    expect((await billing(stores.a!, cookies.staff)).statusCode).toBe(403);
    expect((await billing(stores.a!)).statusCode).toBe(200);
    const stranger = await billing(stores.b!, cookies.owner);
    expect(stranger.statusCode).toBe(404);
    expect(stranger.body).not.toContain('5550123456');
    expect((await call('GET', `/v1/merchant/stores/${stores.a}/billing`)).statusCode).toBe(401);
  });

  it('cannot reach the admin routes, whatever is sent', async () => {
    expect((await call('GET', '/v1/admin/platform/bank-account', cookies.owner)).statusCode).toBeGreaterThanOrEqual(403);
  });
});
