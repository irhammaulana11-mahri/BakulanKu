/** Platform WhatsApp gateways: admin only, the key is sealed and never comes back, a changed gateway must pass a test before it is used. */
import { generateKeyPairSync } from 'node:crypto';
import { sql } from 'drizzle-orm';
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
const URL_ = '/v1/admin/wa-gateways';
const ADMIN_PHONE = '+6281977700001';
const { publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const GOOD = { baseUrl: 'https://api-wazap.bolinggo.org/api/v1', sessionId: 'sesi-1', apiKey: 'wzp_rahasia_12345' };

let t: TestDatabase;
const r = createTestRedis();
let app: Awaited<ReturnType<typeof buildApp>>;
let production = false;
const cookies: Record<string, string> = {};
const queued: { gateway: string; to: string }[] = [];
let cooling = false;

const cookieFor = async (userId: string) => `__Host-bk_session=${(await createSession(t.app.db, userId)).token}`;
const build = async (isProduction: boolean, withSeal = true) => {
  await app?.close();
  production = isProduction;
  const otp = createOtpService({ redis: r.redis, secret: 'test-secret-that-is-long-enough-123456', keyPrefix: r.prefix, deliver: async () => {} });
  app = await buildApp({
    services: {
      db: t.app.db, otp, production: isProduction, waSeal: withSeal ? { publicKey, version: 1 } : undefined,
      waTest: {
        enqueue: async () => {}, allow: async () => true,
        enqueueGateway: async (job) => { queued.push(job); }, allowGateway: async () => { const ok = !cooling; cooling = true; return ok; },
      },
    },
    allowedOrigins: [WEB],
  });
  await app.ready();
};

beforeAll(async () => {
  t = await createTestDatabase();
  const [market] = await t.owner.db.insert(s.markets).values({ name: 'Pasar', city: 'Kota' }).returning();
  const store = await createStoreWithData(t.owner.db, 'lapak', market!.id);
  const admin = await createUser(t.owner.db, 'Admin', true);
  await t.owner.db.execute(sql`update pengguna set no_wa = ${ADMIN_PHONE} where id = ${admin.id}`);
  await build(false);
  cookies.admin = await proveAdmin(t, await cookieFor(admin.id));
  cookies.owner = await cookieFor(store.owner.id);
});
afterAll(async () => {
  await app?.close();
  await t?.drop();
  await r.close();
});

const call = (method: 'GET' | 'PUT' | 'POST', url: string, payload?: unknown, cookie: string | null = cookies.admin!) =>
  app.inject({ method, url, headers: { origin: WEB, ...(cookie && { cookie }) }, payload: payload as never });
const wazap = (body: { gateways: { id: string }[] }) => body.gateways.find((x) => x.id === 'wazap') as Record<string, unknown>;
const markTested = async (status = 'terhubung') => {
  const [row] = (await t.owner.db.execute(sql`select diubah_pada from gateway_wa where penyedia = 'wazap'`)).rows as { diubah_pada: string }[];
  await t.owner.db.execute(sql`select gateway_wa_tandai('wazap', ${status}, ${row!.diubah_pada}::timestamptz)`);
};

describe('who may use it', () => {
  it('refuses a visitor and a store owner on every route', async () => {
    for (const [method, url] of [['GET', URL_], ['PUT', `${URL_}/wazap`], ['POST', `${URL_}/wazap/test`], ['POST', `${URL_}/wazap/activate`], ['POST', `${URL_}/deactivate`]] as const) {
      expect((await call(method, url, method === 'PUT' ? GOOD : undefined, null)).statusCode).toBe(401);
      expect([401, 403]).toContain((await call(method, url, method === 'PUT' ? GOOD : undefined, cookies.owner)).statusCode);
    }
  });
});

describe('the list', () => {
  it('shows wazap, starsender, fonnte, watzap and outbox as available, cloud_api as not yet, and nothing active at first', async () => {
    const response = await call('GET', URL_);
    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.activeId).toBeNull();
    expect(body.gateways.map((x: { id: string; available: boolean }) => [x.id, x.available])).toEqual([['wazap', true], ['starsender', true], ['fonnte', true], ['watzap', true], ['cloud_api', false], ['outbox', true]]);
    expect(wazap(body)).toMatchObject({ configured: false, keySet: false, status: null, active: false });
  });
});

describe('saving a gateway', () => {
  it('seals the key, never returns it, and starts untested and off', async () => {
    const response = await call('PUT', `${URL_}/wazap`, GOOD);
    expect(response.statusCode).toBe(200);
    expect(wazap(response.json())).toMatchObject({ configured: true, keySet: true, status: 'belum_diuji', active: false, baseUrl: GOOD.baseUrl, sessionId: 'sesi-1', timeoutMs: 15000 });
    expect(response.body).not.toContain(GOOD.apiKey);
    const [row] = (await t.owner.db.execute(sql`select kunci_tersegel from gateway_wa where penyedia = 'wazap'`)).rows as { kunci_tersegel: Buffer }[];
    expect(row!.kunci_tersegel.includes(Buffer.from(GOOD.apiKey))).toBe(false);
  });

  it('writes an audit row without the key and without the address of a bad request', async () => {
    const rows = (await t.owner.db.execute(sql`select detail::text as d from audit_log where aksi = 'platform.gateway_wa_diubah'`)).rows as { d: string }[];
    expect(rows).toHaveLength(1);
    expect(rows[0]!.d).not.toContain(GOOD.apiKey);
    expect(JSON.parse(rows[0]!.d)).toMatchObject({ kunci_diganti: true, pertama_kali: true });
  });

  it('keeps the stored key when a later save leaves the key out, and still resets the test', async () => {
    await markTested();
    expect(wazap((await call('GET', URL_)).json()).status).toBe('terhubung');
    const response = await call('PUT', `${URL_}/wazap`, { baseUrl: GOOD.baseUrl, sessionId: 'sesi-2' });
    expect(response.statusCode).toBe(200);
    expect(wazap(response.json())).toMatchObject({ keySet: true, sessionId: 'sesi-2', status: 'belum_diuji' });
  });

  it('refuses a first setup without a key', async () => {
    await t.owner.db.execute(sql`delete from gateway_wa`);
    const response = await call('PUT', `${URL_}/wazap`, { baseUrl: GOOD.baseUrl, sessionId: 'sesi-1' });
    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('kunci_wajib');
  });

  it.each([
    ['plain http', { ...GOOD, baseUrl: 'http://api-wazap.bolinggo.org/api/v1' }],
    ['a bare IP address', { ...GOOD, baseUrl: 'https://10.0.0.5/api' }],
    ['localhost', { ...GOOD, baseUrl: 'https://localhost/api' }],
    ['credentials in the address', { ...GOOD, baseUrl: 'https://user:pw@api-wazap.bolinggo.org' }],
    ['a query string', { ...GOOD, baseUrl: 'https://api-wazap.bolinggo.org/?a=b' }],
    ['a short key', { ...GOOD, apiKey: 'pendek' }],
    ['a key with spaces', { ...GOOD, apiKey: 'ada spasi di sini' }],
    ['a session with symbols', { ...GOOD, sessionId: 'sesi lain!' }],
    ['a timeout of 10 ms', { ...GOOD, timeoutMs: 10 }],
    ['an unknown field', { ...GOOD, aktif: true }],
  ])('refuses %s', async (_name, body) => {
    expect((await call('PUT', `${URL_}/wazap`, body)).statusCode).toBe(400);
  });

  it('has nothing to set for cloud_api or outbox, and says so', async () => {
    expect((await call('PUT', `${URL_}/outbox`, GOOD)).json().error.code).toBe('gateway_tanpa_pengaturan');
    expect((await call('PUT', `${URL_}/cloud_api`, GOOD)).json().error.code).toBe('gateway_tanpa_pengaturan');
    expect((await call('PUT', `${URL_}/telegram`, GOOD)).statusCode).toBe(400);
  });

  it('refuses a new key when the server has no sealing key, instead of storing it plainly', async () => {
    await build(false, false);
    const response = await call('PUT', `${URL_}/wazap`, GOOD);
    expect(response.statusCode).toBe(503);
    expect((await t.owner.db.execute(sql`select 1 from gateway_wa`)).rows).toHaveLength(0);
    await build(false);
  });
});

describe('the test', () => {
  it('needs a saved key, queues one message to the admin\'s own number, and is limited to one a minute', async () => {
    expect((await call('POST', `${URL_}/wazap/test`)).json().error.code).toBe('gateway_belum_diisi');
    await call('PUT', `${URL_}/wazap`, GOOD);
    const first = await call('POST', `${URL_}/wazap/test`, { to: '+6281999999999' });
    expect(first.statusCode).toBe(202);
    expect(queued).toEqual([{ gateway: 'wazap', to: ADMIN_PHONE }]);
    expect((await call('POST', `${URL_}/wazap/test`)).statusCode).toBe(429);
  });
});

describe('switching a gateway on and off', () => {
  it('refuses an untested gateway, accepts a tested one, and the server falls back when it is switched off', async () => {
    const early = await call('POST', `${URL_}/wazap/activate`);
    expect(early.statusCode).toBe(409);
    expect(early.json().error.code).toBe('gateway_belum_diuji');
    await markTested();
    const on = await call('POST', `${URL_}/wazap/activate`);
    expect(on.statusCode).toBe(200);
    expect(on.json().activeId).toBe('wazap');
    const off = await call('POST', `${URL_}/deactivate`);
    expect(off.json().activeId).toBeNull();
    expect(wazap(off.json())).toMatchObject({ status: 'terhubung', active: false });
  });

  it('switches off again when the settings change after activation', async () => {
    await call('POST', `${URL_}/wazap/activate`);
    const changed = await call('PUT', `${URL_}/wazap`, { ...GOOD, sessionId: 'sesi-3', apiKey: undefined });
    expect(changed.json().activeId).toBeNull();
    expect(wazap(changed.json()).status).toBe('belum_diuji');
  });

  it('refuses cloud_api (not built) and an unsaved wazap', async () => {
    await t.owner.db.execute(sql`delete from gateway_wa`);
    expect((await call('POST', `${URL_}/cloud_api/activate`)).json().error.code).toBe('gateway_belum_tersedia');
    expect((await call('POST', `${URL_}/wazap/activate`)).json().error.code).toBe('gateway_belum_diisi');
  });

  it('lets outbox be used in development and refuses it on a production server', async () => {
    const on = await call('POST', `${URL_}/outbox/activate`);
    expect(on.statusCode).toBe(200);
    expect(on.json().activeId).toBe('outbox');
    await call('POST', `${URL_}/deactivate`);
    await build(true);
    const list = (await call('GET', URL_)).json();
    expect(list.gateways.find((x: { id: string }) => x.id === 'outbox').available).toBe(false);
    const refused = await call('POST', `${URL_}/outbox/activate`);
    expect(refused.statusCode).toBe(409);
    expect(refused.json().error.code).toBe('gateway_hanya_pengembangan');
    expect(production).toBe(true);
  });
});

describe('Fonnte and WatZap', () => {
  const row = (body: { gateways: { id: string }[] }, id: string) => body.gateways.find((x) => x.id === id) as Record<string, unknown>;

  it('Fonnte takes only a token and uses its own address', async () => {
    await t.owner.db.execute(sql`delete from gateway_wa`);
    const response = await call('PUT', `${URL_}/fonnte`, { apiKey: 'fonnte_token_rahasia_1', timeoutMs: 15000 });
    expect(response.statusCode).toBe(200);
    expect(row(response.json(), 'fonnte')).toMatchObject({ configured: true, keySet: true, status: 'belum_diuji', active: false, baseUrl: 'https://api.fonnte.com', sessionId: null });
    expect(response.body).not.toContain('fonnte_token_rahasia_1');
  });

  it('WatZap needs the number key next to the account key, and keeps the key sealed', async () => {
    const response = await call('PUT', `${URL_}/watzap`, { apiKey: 'watzap_kunci_akun_1', sessionId: 'NUMBERKEY1', timeoutMs: 15000 });
    expect(response.statusCode).toBe(200);
    expect(row(response.json(), 'watzap')).toMatchObject({ configured: true, keySet: true, baseUrl: 'https://api.watzap.id/v1', sessionId: 'NUMBERKEY1' });
    expect(response.body).not.toContain('watzap_kunci_akun_1');
    const [stored] = (await t.owner.db.execute(sql`select kunci_tersegel from gateway_wa where penyedia = 'watzap'`)).rows as { kunci_tersegel: Buffer }[];
    expect(stored!.kunci_tersegel.includes(Buffer.from('watzap_kunci_akun_1'))).toBe(false);
  });

  it('refuses an address that is not public for both', async () => {
    expect((await call('PUT', `${URL_}/watzap`, { apiKey: 'kunci_rahasia_123', sessionId: 'NUMBERKEY1', baseUrl: 'https://10.0.0.5/x' })).statusCode).toBe(400);
  });
});

describe('StarSender', () => {
  const STAR = { apiKey: 'ss_rahasia_perangkat_1' };
  const star = (body: { gateways: { id: string }[] }) => body.gateways.find((x) => x.id === 'starsender') as Record<string, unknown>;
  const markStarTested = async () => {
    const [row] = (await t.owner.db.execute(sql`select diubah_pada from gateway_wa where penyedia = 'starsender'`)).rows as { diubah_pada: string }[];
    await t.owner.db.execute(sql`select gateway_wa_tandai('starsender', 'terhubung', ${row!.diubah_pada}::timestamptz)`);
  };

  it('takes only a key: it uses its own address, has no session id, and starts untested and off', async () => {
    await t.owner.db.execute(sql`delete from gateway_wa`);
    const response = await call('PUT', `${URL_}/starsender`, { ...STAR, timeoutMs: 15000 });
    expect(response.statusCode).toBe(200);
    expect(star(response.json())).toMatchObject({
      configured: true, keySet: true, status: 'belum_diuji', active: false, baseUrl: 'https://api.starsender.online/api', sessionId: null, timeoutMs: 15000,
    });
    expect(response.body).not.toContain(STAR.apiKey);
    const [row] = (await t.owner.db.execute(sql`select kunci_tersegel from gateway_wa where penyedia = 'starsender'`)).rows as { kunci_tersegel: Buffer }[];
    expect(row!.kunci_tersegel.includes(Buffer.from(STAR.apiKey))).toBe(false);
  });

  it('keeps an address of its own, and the key when a later save leaves it out', async () => {
    const response = await call('PUT', `${URL_}/starsender`, { baseUrl: 'https://api.starsender.contoh.id/api', timeoutMs: 20000 });
    expect(response.statusCode).toBe(200);
    expect(star(response.json())).toMatchObject({ baseUrl: 'https://api.starsender.contoh.id/api', timeoutMs: 20000, keySet: true });
    await call('PUT', `${URL_}/starsender`, { ...STAR, timeoutMs: 15000 });
  });

  it.each([
    ['a session id', { ...STAR, sessionId: 'sesi-1' }],
    ['plain http', { ...STAR, baseUrl: 'http://api.starsender.online/api' }],
    ['a bare IP address', { ...STAR, baseUrl: 'https://10.0.0.5/api' }],
    ['the metadata address', { ...STAR, baseUrl: 'https://169.254.169.254/latest' }],
    ['a host in capitals', { ...STAR, baseUrl: 'https://API.StarSender.online/api' }],
    ['the standard port written out', { ...STAR, baseUrl: 'https://api.starsender.online:443/api' }],
    ['a name that is internal', { ...STAR, baseUrl: 'https://redis.internal/api' }],
    ['another port', { ...STAR, baseUrl: 'https://api.contoh.id:8443/api' }],
    ['a short key', { apiKey: 'pendek' }],
  ])('refuses %s', async (_name, body) => {
    expect((await call('PUT', `${URL_}/starsender`, body)).statusCode).toBe(400);
  });

  it('refuses a first setup without a key', async () => {
    await t.owner.db.execute(sql`delete from gateway_wa`);
    const response = await call('PUT', `${URL_}/starsender`, {});
    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('kunci_wajib');
  });

  it('is tested by a message to the admin\'s own number, and switched on only after it passes', async () => {
    await call('PUT', `${URL_}/starsender`, STAR);
    cooling = false;
    queued.length = 0;
    expect((await call('POST', `${URL_}/starsender/test`)).statusCode).toBe(202);
    expect(queued).toEqual([{ gateway: 'starsender', to: ADMIN_PHONE }]);
    const early = await call('POST', `${URL_}/starsender/activate`);
    expect(early.statusCode).toBe(409);
    expect(early.json().error.code).toBe('gateway_belum_diuji');
    await markStarTested();
    const on = await call('POST', `${URL_}/starsender/activate`);
    expect(on.json().activeId).toBe('starsender');
    // Switching on one gateway switches the other off.
    await call('PUT', `${URL_}/wazap`, GOOD);
    await markTested();
    expect((await call('POST', `${URL_}/wazap/activate`)).json().activeId).toBe('wazap');
    expect(star((await call('GET', URL_)).json()).active).toBe(false);
  });

  it('switches off again when its address changes after activation', async () => {
    await markStarTested();
    expect((await call('POST', `${URL_}/starsender/activate`)).json().activeId).toBe('starsender');
    const changed = await call('PUT', `${URL_}/starsender`, { baseUrl: 'https://api.contoh.id/api' });
    expect(changed.json().activeId).toBeNull();
    expect(star(changed.json()).status).toBe('belum_diuji');
  });

  it('audits the change without the key', async () => {
    const rows = (await t.owner.db.execute(sql`select detail from audit_log where objek_id = 'starsender' and aksi = 'platform.gateway_wa_diubah'`)).rows as { detail: object }[];
    expect(rows.length).toBeGreaterThan(0);
    expect(JSON.stringify(rows)).not.toContain(STAR.apiKey);
  });
});
