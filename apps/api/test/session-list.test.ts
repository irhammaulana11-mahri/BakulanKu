/** The signed-in devices of a person: list the live sessions, end one at a time. Never another person's, never a token. */
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as s from '../../../packages/db/src/schema';
import { createUser } from '../../../packages/db/test/fixtures';
import { createTestDatabase, type TestDatabase } from '../../../packages/db/test/setup';
import { buildApp } from '../src/app';
import { createOtpService } from '../src/otp';
import { createSession, hashSessionToken, SESSION_COOKIE } from '../src/session';
import { createTestRedis } from './redis';

const WEB = 'https://bakulanku.test';
const LIST = '/v1/auth/sessions';
let t: TestDatabase;
const r = createTestRedis();
let app: Awaited<ReturnType<typeof buildApp>>;
let ip = 0;

beforeAll(async () => {
  t = await createTestDatabase();
  const otp = createOtpService({ redis: r.redis, secret: 'test-secret-that-is-long-enough-123456', keyPrefix: r.prefix, deliver: async () => {} });
  app = await buildApp({ services: { db: t.app.db, otp }, allowedOrigins: [WEB] });
  await app.ready();
});
afterAll(async () => { await app?.close(); await t?.drop(); await r.close(); });

let n = 0;
const newUser = () => createUser(t.owner.db, `Pemilik ${++n}`);
const start = (userId: string, label: string) => createSession(t.app.db, userId, new Date(), {}, { hash: `hash-${userId}-${label}`, label });
const cookie = (token: string) => `${SESSION_COOKIE}=${token}`;
const get = (token: string) => app.inject({ method: 'GET', url: LIST, headers: { cookie: cookie(token) }, remoteAddress: `10.20.0.${++ip}` });
const del = (token: string, id: string) => app.inject({ method: 'DELETE', url: `${LIST}/${id}`, headers: { cookie: cookie(token), origin: WEB }, remoteAddress: `10.20.0.${++ip}` });
const rowOfToken = async (token: string) => (await t.owner.db.select().from(s.sessions).where(eq(s.sessions.tokenHash, hashSessionToken(token))))[0]!;

describe('listing the devices', () => {
  it('shows only the live sessions of this person, marks the one in use, and says nothing secret', async () => {
    const me = await newUser();
    const other = await newUser();
    const here = await start(me.id, 'Chrome di Android');
    const there = await start(me.id, 'Firefox di Windows');
    const ended = await start(me.id, 'Safari di iPhone');
    const lapsed = await start(me.id, 'Edge di Windows');
    await start(other.id, 'Chrome di Mac');
    await t.owner.db.update(s.sessions).set({ revokedAt: new Date() }).where(eq(s.sessions.tokenHash, hashSessionToken(ended.token)));
    await t.owner.db.update(s.sessions).set({ expiresAt: new Date(Date.now() - 60_000) }).where(eq(s.sessions.tokenHash, hashSessionToken(lapsed.token)));

    const res = await get(here.token);
    expect(res.statusCode, res.body).toBe(200);
    const { items } = res.json() as { items: Record<string, unknown>[] };
    expect(items.map((i) => i.label).sort()).toEqual(['Chrome di Android', 'Firefox di Windows']);
    for (const item of items) expect(Object.keys(item).sort()).toEqual(['createdAt', 'current', 'id', 'label', 'lastActiveAt']);
    expect(items.filter((i) => i.current).map((i) => i.label)).toEqual(['Chrome di Android']);
    expect(items.map((i) => i.id)).toEqual(expect.arrayContaining([(await rowOfToken(there.token)).id]));
    for (const secret of [here.token, there.token, hashSessionToken(here.token), hashSessionToken(there.token), 'hash-']) {
      expect(res.body).not.toContain(secret);
    }
  });

  it('leaves out a device that has been idle longer than its limit, as the guard would already refuse it', async () => {
    const me = await newUser();
    const here = await start(me.id, 'Chrome di Android');
    const idle = await start(me.id, 'Firefox di Windows');
    const recent = await start(me.id, 'Edge di Windows');
    const byToken = (token: string) => eq(s.sessions.tokenHash, hashSessionToken(token));
    await t.owner.db.update(s.sessions).set({ policy: 'pemilik' }).where(eq(s.sessions.userId, me.id));
    await t.owner.db.update(s.sessions).set({ lastActiveAt: new Date(Date.now() - 31 * 60_000) }).where(byToken(idle.token));
    await t.owner.db.update(s.sessions).set({ lastActiveAt: new Date(Date.now() - 20 * 60_000) }).where(byToken(recent.token));
    const { items } = (await get(here.token)).json() as { items: { label: string }[] };
    expect(items.map((i) => i.label).sort()).toEqual(['Chrome di Android', 'Edge di Windows']);
  });

  it('lists the newest first, at most 20, and gives an old session without a label a plain name', async () => {
    const me = await newUser();
    const first = await createSession(t.app.db, me.id, new Date());
    for (let i = 0; i < 22; i += 1) await start(me.id, `Perangkat ${i}`);
    const { items } = (await get(first.token)).json() as { items: { label: string; current: boolean; createdAt: string }[] };
    expect(items).toHaveLength(20);
    const times = items.map((i) => Date.parse(i.createdAt));
    expect(times).toEqual([...times].sort((a, b) => b - a));
    const old = await createSession(t.app.db, (await newUser()).id, new Date());
    const [only] = ((await get(old.token)).json() as { items: { label: string }[] }).items;
    expect(only!.label).toBe('Perangkat tidak dikenal');
  });

  it('asks to sign in without a session', async () => {
    const res = await app.inject({ method: 'GET', url: LIST, remoteAddress: `10.20.0.${++ip}` });
    expect(res.statusCode).toBe(401);
  });
});

describe('ending a device', () => {
  const sessionId = async (token: string) => (await rowOfToken(token)).id;

  it('ends another device of the same person: it is refused from then on, and the reason and the audit are written', async () => {
    const me = await newUser();
    const here = await start(me.id, 'Chrome di Android');
    const there = await start(me.id, 'Firefox di Windows');
    const res = await del(here.token, await sessionId(there.token));
    expect(res.statusCode, res.body).toBe(204);
    expect((await get(there.token)).statusCode).toBe(401);
    expect((await get(here.token)).statusCode).toBe(200);
    const row = await rowOfToken(there.token);
    expect(row.revokedAt).not.toBeNull();
    expect(row.revokedReason).toBe('diakhiri_pengguna');
    const audit = await t.owner.db.select().from(s.auditLogs).where(and(eq(s.auditLogs.actorUserId, me.id), eq(s.auditLogs.action, 'sesi.diakhiri')));
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({ category: 'akun', result: 'berhasil', objectType: 'sesi', objectId: row.id });
    expect(JSON.stringify(audit)).not.toContain(there.token);
    expect(JSON.stringify(audit)).not.toContain(row.tokenHash);
  });

  it('ending the device in use works like signing out: the cookie is cleared', async () => {
    const me = await newUser();
    const here = await start(me.id, 'Chrome di Android');
    const res = await del(here.token, await sessionId(here.token));
    expect(res.statusCode).toBe(204);
    expect(String(res.headers['set-cookie'])).toMatch(new RegExp(`${SESSION_COOKIE}=;.*Max-Age=0`));
    expect((await get(here.token)).statusCode).toBe(401);
  });

  it('answers the same 404 for a stranger\'s session, a session that is not there and one already ended, and writes the refusal', async () => {
    const me = await newUser();
    const stranger = await newUser();
    const here = await start(me.id, 'Chrome di Android');
    const theirs = await start(stranger.id, 'Chrome di Mac');
    const mine = await start(me.id, 'Firefox di Windows');
    const mineId = await sessionId(mine.token);
    expect((await del(here.token, mineId)).statusCode).toBe(204);

    const answers = [
      await del(here.token, await sessionId(theirs.token)),
      await del(here.token, '00000000-0000-4000-8000-000000000000'),
      await del(here.token, mineId),
    ];
    for (const a of answers) expect(a.statusCode).toBe(404);
    expect(new Set(answers.map((a) => a.body)).size).toBe(1);
    expect(answers[0]!.json().error.code).toBe('tidak_ditemukan');
    expect((await get(theirs.token)).statusCode).toBe(200);
    const refusals = await t.owner.db.select().from(s.auditLogs).where(and(eq(s.auditLogs.actorUserId, me.id), eq(s.auditLogs.result, 'ditolak'), eq(s.auditLogs.action, 'sesi.diakhiri')));
    expect(refusals).toHaveLength(3);
  });

  it('limits how fast one address can try, so refusals cannot fill the audit log', async () => {
    const me = await newUser();
    const here = await start(me.id, 'Chrome di Android');
    const codes: number[] = [];
    for (let i = 0; i < 25; i += 1) {
      const res = await app.inject({ method: 'DELETE', url: `${LIST}/00000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
        headers: { cookie: cookie(here.token), origin: WEB }, remoteAddress: '10.99.0.1' });
      codes.push(res.statusCode);
    }
    expect(codes.slice(0, 20).every((c) => c === 404)).toBe(true);
    expect(codes.slice(20)).toContain(429);
  });

  it('asks to sign in without a session, and refuses a malformed id', async () => {
    const res = await app.inject({ method: 'DELETE', url: `${LIST}/00000000-0000-4000-8000-000000000000`, headers: { origin: WEB }, remoteAddress: `10.20.0.${++ip}` });
    expect(res.statusCode).toBe(401);
    const me = await newUser();
    const here = await start(me.id, 'Chrome di Android');
    expect((await del(here.token, 'bukan-uuid')).statusCode).toBe(400);
  });
});
