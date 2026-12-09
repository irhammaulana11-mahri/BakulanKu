/** W-17d: a fresh WhatsApp code to the signed-in user's own phone opens a five minute window for sensitive actions. */
import { REAUTH_WINDOW_MINUTES, apiSchema, isSensitive } from '@bakulanku/shared';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as s from '../../../packages/db/src/schema';
import { createStoreWithData, createUser } from '../../../packages/db/test/fixtures';
import { createTestDatabase, type TestDatabase } from '../../../packages/db/test/setup';
import { buildApp } from '../src/app';
import { contract, type RouteContract } from '../src/routes/contract';
import { createOtpService, type OtpDelivery } from '../src/otp';
import { createSession, hashSessionToken } from '../src/session';
import { proveAdmin } from './proven-admin';
import { createTestRedis } from './redis';

const WEB = 'https://bakulanku.test';
const SENSITIVE_PAID: RouteContract = {
  method: 'GET', url: '/v1/merchant/stores/:storeId/tes-sensitif-berbayar', tag: 'Tes', summary: 'Rute tes sensitif berbayar',
  auth: 'session', permission: 'kas.koreksi', feature: 'profit_report', success: { status: 200 },
};
const T0 = new Date('2026-12-09T05:00:00Z');
const at = (minutes: number, seconds = 0) => new Date(T0.getTime() + minutes * 60_000 + seconds * 1000);
let t: TestDatabase;
const r = createTestRedis();
let app: Awaited<ReturnType<typeof buildApp>>;
const clock = { now: T0 };
const outbox: OtpDelivery[] = [];
let ip = 0;
let store: Awaited<ReturnType<typeof createStoreWithData>>;
const who: Record<string, { id: string; phone: string }> = {};
const tokens: Record<string, string> = {};

beforeAll(async () => {
  t = await createTestDatabase();
  const otp = createOtpService({
    redis: r.redis, secret: 'test-secret-that-is-long-enough-123456', keyPrefix: r.prefix, deliver: async (m) => { outbox.push(m); },
  });
  app = await buildApp({ services: { db: t.app.db, otp, now: () => clock.now }, allowedOrigins: [WEB], routes: [...contract, SENSITIVE_PAID] });
  await app.ready();
  const market = (await t.owner.db.insert(s.markets).values({ name: 'Pasar', city: 'Kota' }).returning())[0]!;
  store = await createStoreWithData(t.owner.db, 'toko-a', market.id);
  const owner = (await t.owner.db.select().from(s.users).where(eq(s.users.id, store.owner.id)))[0]!;
  who.owner = { id: owner.id, phone: owner.phone };
  const buyer = await createUser(t.owner.db, 'Pembeli');
  who.buyer = { id: buyer.id, phone: buyer.phone };
  const admin = await createUser(t.owner.db, 'Admin', true);
  who.admin = { id: admin.id, phone: admin.phone };
  for (const name of ['owner', 'buyer']) tokens[name] = (await createSession(t.app.db, who[name]!.id, T0)).token;
  tokens.admin = (await createSession(t.app.db, who.admin!.id, T0)).token;
  await proveAdmin(t, `__Host-bk_session=${tokens.admin}`, T0);
});
afterAll(async () => {
  await app?.close();
  await t?.drop();
  await r.close();
});

const call = (method: 'GET' | 'POST', url: string, token?: string, payload?: object) => app.inject({
  method, url, payload, headers: { origin: WEB, ...(token ? { cookie: `__Host-bk_session=${token}` } : {}) },
  remoteAddress: `10.4.0.${(++ip % 200) + 1}`,
});
const request = (token?: string, body?: object) => call('POST', '/v1/auth/reauth/request', token, body);
const verify = (token: string | undefined, code: string) => call('POST', '/v1/auth/reauth/verify', token, { code });
const codeSentTo = (phone: string) => outbox.filter((m) => m.to === phone).at(-1)?.text.match(/\b\d{6}\b/)?.[0];
const cancel = (token: string) => call('POST', `/v1/merchant/stores/${store.storeId}/orders/${store.orderId}/cancel`, token, { reason: 'Pembeli tidak jadi' });
const sessionRow = async (token: string) =>
  (await t.owner.db.select().from(s.sessions).where(eq(s.sessions.tokenHash, hashSessionToken(token))))[0]!;
const audit = (action: string) => t.owner.db.select().from(s.auditLogs).where(eq(s.auditLogs.action, action));
const advance = async (to: Date, work: () => Promise<void>) => {
  clock.now = to;
  // Keep the sessions alive: this suite is about the window, not about idle.
  await t.owner.db.update(s.sessions).set({ lastActiveAt: to });
  try { await work(); } finally { clock.now = T0; }
};

describe('asking for a code', () => {
  it('sends it to the phone of the signed-in owner, even when the body names another number', async () => {
    const res = await request(tokens.owner, { phone: '+6281999999999' });
    expect(res.statusCode).toBe(200);
    apiSchema.otpSent.parse(res.json());
    expect(codeSentTo(who.owner!.phone)).toMatch(/^\d{6}$/);
    expect(outbox.some((m) => m.to === '+6281999999999')).toBe(false);
  });

  it('says what the code is for, so nobody mistakes it for a sign-in code', () => {
    const text = outbox.filter((m) => m.to === who.owner!.phone).at(-1)!.text;
    expect(text).toMatch(/konfirmasi/i);
    expect(text).not.toMatch(/kode masuk/i);
  });

  it('refuses a visitor, an admin and a plain buyer, and sends nothing to them', async () => {
    const before = outbox.length;
    expect((await request()).statusCode).toBe(401);
    for (const name of ['buyer', 'admin']) {
      const res = await request(tokens[name]);
      expect(res.statusCode).toBe(403);
      expect(res.json().error.code).toBe('tidak_diizinkan');
    }
    expect(outbox.length).toBe(before);
  });

  it('asks to wait when asked again too soon', async () => {
    const res = await request(tokens.owner);
    expect(res.statusCode).toBe(429);
    expect(res.headers['retry-after']).toBeDefined();
  });
});

describe('proving the code', () => {
  it('opens the window for this session only, and says when it ends', async () => {
    const other = (await createSession(t.app.db, who.owner!.id, T0)).token;
    const res = await verify(tokens.owner, codeSentTo(who.owner!.phone)!);
    expect(res.statusCode).toBe(200);
    expect(apiSchema.reauthDone.parse(res.json()).reauthUntil).toBe(at(REAUTH_WINDOW_MINUTES).toISOString());
    expect((await sessionRow(tokens.owner!)).reauthAt?.getTime()).toBe(T0.getTime());
    expect((await sessionRow(other)).reauthAt).toBeNull();
    expect(await audit('auth.reauth')).toHaveLength(1);
  });

  it('refuses a wrong code, records it, and does not open the window', async () => {
    const fresh = (await createSession(t.app.db, who.owner!.id, T0)).token;
    const res = await verify(fresh, '000000' === codeSentTo(who.owner!.phone) ? '000001' : '000000');
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toMatch(/kode_salah|kode_tidak_berlaku/);
    expect((await sessionRow(fresh)).reauthAt).toBeNull();
    expect((await audit('auth.reauth')).some((row) => row.result === 'ditolak')).toBe(true);
  });

  it('does not accept a sign-in code as a confirmation code: the two purposes are kept apart', async () => {
    const buyerPhone = who.owner!.phone;
    // A code asked for through the login route is for login only.
    await app.inject({ method: 'POST', url: '/v1/auth/otp/request', payload: { phone: buyerPhone.replace('+62', '0') },
      headers: { origin: WEB }, remoteAddress: '10.3.0.1' });
    const loginCode = codeSentTo(buyerPhone)!;
    const fresh = (await createSession(t.app.db, who.owner!.id, T0)).token;
    const res = await verify(fresh, loginCode);
    expect(res.statusCode).toBe(400);
    expect((await sessionRow(fresh)).reauthAt).toBeNull();
  });

  it('needs a session, and a six digit code', async () => {
    expect((await verify(undefined, '123456')).statusCode).toBe(401);
    expect((await call('POST', '/v1/auth/reauth/verify', tokens.owner, { code: '12' })).statusCode).toBe(400);
  });
});

describe('a sensitive action', () => {
  it('is refused with reauth_required before the owner has confirmed, and the refusal is not an audit row', async () => {
    const before = (await audit('pesanan.batalkan')).length;
    const fresh = (await createSession(t.app.db, who.owner!.id, T0)).token;
    const res = await cancel(fresh);
    expect(res.statusCode).toBe(403);
    expect(res.json().error.code).toBe('reauth_required');
    expect((await audit('pesanan.batalkan')).length).toBe(before);
  });

  it('goes through while the window lasts, and is refused again after five minutes', async () => {
    const session = (await createSession(t.app.db, who.owner!.id, T0)).token;
    await t.owner.db.update(s.sessions).set({ reauthAt: T0 }).where(eq(s.sessions.tokenHash, hashSessionToken(session)));
    await advance(at(4, 59), async () => {
      const res = await cancel(session);
      expect(res.json().error?.code).not.toBe('reauth_required');
    });
    await advance(at(5), async () => {
      expect((await cancel(session)).json().error.code).toBe('reauth_required');
    });
  });

  it('is not opened by the confirmation of another session of the same owner', async () => {
    const a = (await createSession(t.app.db, who.owner!.id, T0)).token;
    const b = (await createSession(t.app.db, who.owner!.id, T0)).token;
    await t.owner.db.update(s.sessions).set({ reauthAt: T0 }).where(eq(s.sessions.tokenHash, hashSessionToken(a)));
    expect((await cancel(b)).json().error.code).toBe('reauth_required');
  });

  it('does not believe a confirmation time in the future', async () => {
    const session = (await createSession(t.app.db, who.owner!.id, T0)).token;
    await t.owner.db.update(s.sessions).set({ reauthAt: at(60) }).where(eq(s.sessions.tokenHash, hashSessionToken(session)));
    expect((await cancel(session)).json().error.code).toBe('reauth_required');
  });

  it('asks about the plan first: an action the plan does not allow is not worth a code', async () => {
    const session = (await createSession(t.app.db, who.owner!.id, T0)).token;
    const res = await app.inject({
      method: 'GET', url: `/v1/merchant/stores/${store.storeId}/tes-sensitif-berbayar`,
      headers: { origin: WEB, cookie: `__Host-bk_session=${session}` }, remoteAddress: '10.4.9.9',
    });
    expect(res.statusCode).toBe(403);
    expect(res.json().error.code).toBe('fitur_paket');
  });

  it('leaves actions that are not sensitive alone: no code is asked for reading the board', async () => {
    const session = (await createSession(t.app.db, who.owner!.id, T0)).token;
    const res = await call('GET', `/v1/merchant/stores/${store.storeId}/orders`, session);
    expect(res.statusCode).toBe(200);
  });
});

describe('coverage of the guard', () => {
  it('every route behind a sensitive permission sits under a store, where the guard looks for the permission', () => {
    // guardFor only checks permission, plan and confirmation on routes with :storeId. A sensitive route elsewhere would slip by.
    const sensitive = contract.filter((r) => r.permission && isSensitive(r.permission));
    expect(sensitive.length).toBeGreaterThan(0);
    for (const route of sensitive) expect(route.url, `${route.method} ${route.url}`).toContain(':storeId');
  });
});

describe('a code is used once', () => {
  it('the same code does not open a second session window', async () => {
    const session = (await createSession(t.app.db, who.owner!.id, T0)).token;
    clock.now = at(40);
    await t.owner.db.update(s.sessions).set({ lastActiveAt: clock.now });
    try {
      await request(session);
      const code = codeSentTo(who.owner!.phone)!;
      expect((await verify(session, code)).statusCode).toBe(200);
      const again = await verify(session, code);
      expect(again.statusCode).toBe(400);
      expect(again.json().error.code).toBe('kode_tidak_berlaku');
    } finally { clock.now = T0; }
  });
});
