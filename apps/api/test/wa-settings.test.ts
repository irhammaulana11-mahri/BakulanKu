/** W-07d stage 3c-2: the store's own WhatsApp session. Owner only, the key is sealed and never comes back, changes are sensitive (rule 4). */
import { generateKeyPairSync } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openSecret } from '../../../packages/db/src/sealed-key';
import { createSession, hashSessionToken } from '../src/session';
import { contract } from '../src/routes/contract';
import { createHarness, WEB, type Harness } from './harness';

const keys = generateKeyPairSync('rsa', { modulusLength: 2048, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const KEY = 'wz_live_rahasia-sekali-0123456789';
const body = { sessionId: 'lapak_bu-sri', apiKey: KEY };

let h: Harness;
let bare: Harness;
let A: Awaited<ReturnType<Harness['store']>>;
let B: typeof A;
let n = 0;
const U = (storeId: string) => `/v1/merchant/stores/${storeId}/wa-settings`;

beforeAll(async () => {
  // The per-IP limit on these routes is not what this suite is about (the contract test checks it is there), and one
  // test client would trip it.
  h = await createHarness({ waSeal: { publicKey: keys.publicKey, version: 1 }, routes: contract.map(({ rateLimit: _limit, ...route }) => route) });
  bare = await createHarness();
  A = await juragan(h, 'wa-a');
  B = await juragan(h, 'wa-b');
});
afterAll(async () => { await h?.close(); await bare?.close(); });

const put = (payload: object, store = A, target = A) => h.request('PUT', U(target.storeId), store.cookie, payload);
const get = (store = A, target = A) => h.request('GET', U(target.storeId), store.cookie);
const del = (store = A, target = A) => h.request('DELETE', U(target.storeId), store.cookie);
// The stores of this suite are Juragan: a store's own WhatsApp session is a Juragan feature (PO decision, 27 Des 2026).
async function juragan(harness: Harness, slug: string) {
  const store = await harness.store(slug);
  await harness.t.owner.db.update(harness.s.subscriptions).set({ plan: 'juragan' }).where(eq(harness.s.subscriptions.storeId, store.storeId));
  return store;
}
const row = async (store = A) => (await h.t.owner.db.select().from(h.s.storeWaSettings).where(eq(h.s.storeWaSettings.storeId, store.storeId)))[0];
const audits = (store = A) => h.t.owner.db.select().from(h.s.auditLogs)
  .where(and(eq(h.s.auditLogs.storeId, store.storeId), eq(h.s.auditLogs.category, 'pengaturan')));

describe('the plan', () => {
  it('keeps the session to Juragan: a Pedagang store can read its settings and release a session, but not set or test one', async () => {
    const P = await h.store('wa-plan');
    expect((await get(P, P)).statusCode).toBe(200);
    const set = await put(body, P, P);
    expect(set.statusCode).toBe(403);
    expect(set.json().error.code).toBe('fitur_paket');
    expect(await row(P)).toBeUndefined();
    expect((await h.request('POST', `${U(P.storeId)}/test`, P.cookie)).json().error.code).toBe('fitur_paket');
    // A store that had one before it left Juragan can still let go of it.
    await h.t.owner.db.update(h.s.subscriptions).set({ plan: 'juragan' }).where(eq(h.s.subscriptions.storeId, P.storeId));
    expect((await put(body, P, P)).statusCode).toBe(200);
    await h.t.owner.db.update(h.s.subscriptions).set({ plan: 'pedagang' }).where(eq(h.s.subscriptions.storeId, P.storeId));
    expect((await del(P, P)).statusCode).toBe(200);
    expect(await row(P)).toBeUndefined();
  });
});

describe('GET', () => {
  it('says nothing is set for a store that has not set a session', async () => {
    const res = await get();
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ configured: false, provider: null, sessionId: null, baseUrl: null, timeoutMs: null, status: null, testedAt: null });
  });

  it('is refused to an employee and to the owner of another store', async () => {
    const staff = await h.member(A.storeId, 'karyawan', { 'produk.ubah': true });
    expect((await get(staff as never)).statusCode).toBe(403);
    expect((await get(B, A)).statusCode).toBe(404);
  });
});

describe('PUT', () => {
  it('stores the key sealed, answers without it, and the store starts untested', async () => {
    const res = await put(body);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ configured: true, provider: 'wazap', sessionId: 'lapak_bu-sri', baseUrl: null, timeoutMs: null, status: 'belum_diuji', testedAt: null });
    expect(res.body).not.toContain(KEY);
    const stored = (await row())!;
    expect(stored.sealedKey.includes(Buffer.from(KEY))).toBe(false);
    expect(stored.keyVersion).toBe(1);
    // Only the private key, which the API never has, opens it, and only for this store.
    expect(openSecret(stored.sealedKey, keys.privateKey, { storeId: A.storeId, version: 1 })).toBe(KEY);
    expect(() => openSecret(stored.sealedKey, keys.privateKey, { storeId: B.storeId, version: 1 })).toThrow();
    expect((await get()).body).not.toContain(KEY);
  });

  it('starts over at untested when the session is changed, even if it had been tested', async () => {
    const C = await juragan(h, 'wa-c');
    await put(body, C, C);
    const stamp = (await row(C))!.updatedAt;
    await h.t.worker.pool.query("select wa_toko_tandai($1, 'terhubung', $2)", [C.storeId, stamp]);
    expect((await get(C, C)).json().status).toBe('terhubung');
    const res = await put({ ...body, sessionId: 'sesi-lain' }, C, C);
    expect(res.json()).toMatchObject({ sessionId: 'sesi-lain', status: 'belum_diuji', testedAt: null });
  });

  it('is refused with 503 on a server that has no sealing key, and stores nothing', async () => {
    const C = await juragan(bare, 'wa-d');
    const res = await bare.request('PUT', U(C.storeId), C.cookie, body);
    expect(res.statusCode).toBe(503);
    expect(res.json().error.code).toBe('wa_lapak_belum_aktif');
    expect(await bare.t.owner.db.select().from(bare.s.storeWaSettings)).toHaveLength(0);
  });

  it.each<[string, object]>([
    ['a session id with a slash', { ...body, sessionId: 'a/b' }],
    ['a session id with a query', { ...body, sessionId: 'a?x=1' }],
    ['a session id that is too long', { ...body, sessionId: 'x'.repeat(65) }],
    ['a key with a space', { ...body, apiKey: 'kunci dengan spasi' }],
    ['a key that is too short', { ...body, apiKey: 'pendek' }],
    ['an address on the machine itself', { ...body, baseUrl: 'https://localhost/x' }],
    ['no key', { sessionId: 'abc' }],
  ])('refuses %s and changes nothing', async (_name, payload) => {
    const C = await juragan(h, `wa-bad-${++n}`);
    const res = await put(payload, C, C);
    expect(res.statusCode).toBe(400);
    expect(await row(C)).toBeUndefined();
  });

  it('keeps one row when two changes arrive together, and the audit says which was the first time', async () => {
    for (let round = 0; round < 3; round++) {
      const C = await juragan(h, `wa-race-${round}`);
      const results = await Promise.all([put({ ...body, sessionId: 'sesi-1' }, C, C), put({ ...body, sessionId: 'sesi-2' }, C, C)]);
      expect(results.map((r) => r.statusCode)).toEqual([200, 200]);
      expect(await h.t.owner.db.select().from(h.s.storeWaSettings).where(eq(h.s.storeWaSettings.storeId, C.storeId))).toHaveLength(1);
      const entries = (await audits(C)).filter((a) => a.action === 'wa.dipasang').sort((a, b) => a.id - b.id);
      expect(entries.map((e) => (e.detail as { firstTime: boolean }).firstTime)).toEqual([true, false]);
    }
  });
});

describe('a change is a sensitive action (rule 4)', () => {
  it('is audited without the key, a session id or an earlier value', async () => {
    const C = await juragan(h, 'wa-e');
    await put({ sessionId: 'rahasia-sesi-xyz', apiKey: KEY }, C, C);
    const entry = (await audits(C)).find((a) => a.action === 'wa.dipasang')!;
    expect(entry).toMatchObject({ category: 'pengaturan', result: 'berhasil', objectType: 'wa_toko', actorUserId: C.owner.id, actorRole: 'pemilik' });
    expect(entry.detail).toEqual({ firstTime: true, keyVersion: 1, provider: 'wazap', ownAddress: false });
    expect(JSON.stringify(entry)).not.toContain(KEY);
    expect(JSON.stringify(entry)).not.toContain('rahasia-sesi-xyz');
  });

  it('asks for the WhatsApp code first: without it nothing changes and there is no success row', async () => {
    const C = await juragan(h, 'wa-f');
    const unconfirmed = `__Host-bk_session=${(await createSession(h.t.app.db, C.owner.id, h.clock.now)).token}`;
    for (const method of ['PUT', 'DELETE'] as const) {
      const res = await h.app.inject({ method, url: U(C.storeId), payload: method === 'PUT' ? body : undefined, headers: { cookie: unconfirmed, origin: WEB } });
      expect(res.statusCode).toBe(403);
      expect(res.json().error.code).toBe('reauth_required');
    }
    expect(await row(C)).toBeUndefined();
    expect(await audits(C)).toEqual([]);
  });

  it('refuses an employee, even with a forged grant, and records the attempt as refused under pengaturan', async () => {
    const C = await juragan(h, 'wa-g');
    await put(body, C, C);
    const staff = await h.member(C.storeId, 'karyawan', { 'wa.ubah': true, 'toko.pengaturan': true });
    const before = await row(C);
    expect((await h.request('PUT', U(C.storeId), staff.cookie, { ...body, sessionId: 'dibajak' })).statusCode).toBe(403);
    expect((await h.request('DELETE', U(C.storeId), staff.cookie)).statusCode).toBe(403);
    expect(await row(C)).toEqual(before);
    const refused = (await audits(C)).filter((a) => a.result === 'ditolak');
    expect(refused.map((a) => a.action)).toEqual(['wa.ubah', 'wa.ubah']);
    expect(refused[0]).toMatchObject({ actorRole: 'karyawan' });
  });

  it('cannot change or release another store\'s session', async () => {
    await put(body, B, B);
    const before = await row(B);
    expect((await put({ ...body, sessionId: 'dibajak' }, A, B)).statusCode).toBe(404);
    expect((await del(A, B)).statusCode).toBe(404);
    expect(await row(B)).toEqual(before);
  });

  it('does not end the owner\'s other sessions', async () => {
    const C = await juragan(h, 'wa-h');
    const other = (await createSession(h.t.app.db, C.owner.id, h.clock.now)).token;
    await put(body, C, C);
    await del(C, C);
    const [stored] = await h.t.owner.db.select().from(h.s.sessions).where(eq(h.s.sessions.tokenHash, hashSessionToken(other)));
    expect(stored!.revokedAt).toBeNull();
  });
});

describe('DELETE', () => {
  it('releases the session, audits it, and answers as if none were set', async () => {
    const C = await juragan(h, 'wa-i');
    await put(body, C, C);
    const res = await del(C, C);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ configured: false, provider: null, sessionId: null, baseUrl: null, timeoutMs: null, status: null, testedAt: null });
    expect(await row(C)).toBeUndefined();
    expect((await audits(C)).find((a) => a.action === 'wa.dilepas')).toMatchObject({ result: 'berhasil', category: 'pengaturan' });
  });

  it('answers the same when nothing is set, and writes no audit row', async () => {
    const C = await juragan(h, 'wa-j');
    expect((await del(C, C)).statusCode).toBe(200);
    expect(await audits(C)).toEqual([]);
  });
});

describe('POST test', () => {
  const test = (store = A, target = A) => h.request('POST', `${U(target.storeId)}/test`, store.cookie);

  it('queues one test for the store, to the signed-in owner\'s own number, and answers 202', async () => {
    const C = await juragan(h, 'wa-t1');
    await put(body, C, C);
    h.waTests.length = 0;
    const res = await test(C, C);
    expect(res.statusCode).toBe(202);
    expect(res.json()).toEqual({ queued: true });
    expect(h.waTests).toEqual([{ storeId: C.storeId, to: C.owner.phone }]);
  });

  it('takes no number from the request: a body naming one changes nothing', async () => {
    const C = await juragan(h, 'wa-t2');
    await put(body, C, C);
    h.waTests.length = 0;
    await h.request('POST', `${U(C.storeId)}/test`, C.cookie, { to: '+6281999999999' });
    expect(h.waTests.map((j) => j.to)).toEqual([C.owner.phone]);
  });

  it('asks the owner to set a session first, and queues nothing', async () => {
    const C = await juragan(h, 'wa-t3');
    h.waTests.length = 0;
    const res = await test(C, C);
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe('wa_belum_dipasang');
    expect(h.waTests).toEqual([]);
  });

  it('allows one test a minute per store, and another store is not held back', async () => {
    const C = await juragan(h, 'wa-t4');
    const D = await juragan(h, 'wa-t5');
    await put(body, C, C);
    await put(body, D, D);
    h.waTests.length = 0;
    expect((await test(C, C)).statusCode).toBe(202);
    const again = await test(C, C);
    expect(again.statusCode).toBe(429);
    expect(again.json().error.code).toBe('terlalu_sering');
    expect((await test(D, D)).statusCode).toBe(202);
    expect(h.waTests).toHaveLength(2);
    h.clock.now = new Date(h.clock.now.getTime() + 61_000);
    expect((await test(C, C)).statusCode).toBe(202);
  });

  it('is refused to an employee and cannot reach another store', async () => {
    const C = await juragan(h, 'wa-t6');
    await put(body, C, C);
    const staff = await h.member(C.storeId, 'karyawan', { 'toko.pengaturan': true });
    h.waTests.length = 0;
    expect((await h.request('POST', `${U(C.storeId)}/test`, staff.cookie)).statusCode).toBe(403);
    expect((await test(A, C)).statusCode).toBe(404);
    expect(h.waTests).toEqual([]);
  });

  it('answers 503 on a server with no test queue', async () => {
    const bare2 = await createHarness({ waSeal: { publicKey: keys.publicKey, version: 1 }, waTest: false });
    try {
      const C = await juragan(bare2, 'wa-t7');
      expect((await bare2.request('POST', `${U(C.storeId)}/test`, C.cookie)).statusCode).toBe(503);
    } finally {
      await bare2.close();
    }
  });
});

describe('a session on Fonnte or WatZap', () => {
  it('keeps a Fonnte session without a session id', async () => {
    const C = await juragan(h, 'wa-fonnte');
    const res = await put({ provider: 'fonnte', apiKey: KEY }, C, C);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ configured: true, provider: 'fonnte', sessionId: null, baseUrl: null });
    expect(res.body).not.toContain(KEY);
    expect((await put({ provider: 'fonnte', apiKey: KEY, sessionId: 'x1' }, C, C)).statusCode).toBe(400);
  });

  it('keeps a WatZap session only with its number key, and seals the account key', async () => {
    const C = await juragan(h, 'wa-watzap');
    expect((await put({ provider: 'watzap', apiKey: KEY }, C, C)).statusCode).toBe(400);
    const res = await put({ provider: 'watzap', apiKey: KEY, sessionId: 'NUMBERKEY1' }, C, C);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ provider: 'watzap', sessionId: 'NUMBERKEY1' });
    const stored = (await row(C))!;
    expect(stored).toMatchObject({ provider: 'watzap', sessionId: 'NUMBERKEY1', config: {} });
    expect(openSecret(stored.sealedKey, keys.privateKey, { storeId: C.storeId, version: 1 })).toBe(KEY);
  });
});

describe('a session on StarSender, or on an address of the owner\'s own', () => {
  const star = { provider: 'starsender', apiKey: KEY };

  it('keeps a StarSender session without a session id, with the key sealed and nothing secret in the settings', async () => {
    const C = await juragan(h, 'wa-star');
    const res = await put({ ...star, baseUrl: 'https://api.starsender.online/api', timeoutMs: 20000 }, C, C);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ configured: true, provider: 'starsender', sessionId: null, baseUrl: 'https://api.starsender.online/api', timeoutMs: 20000, status: 'belum_diuji', testedAt: null });
    expect(res.body).not.toContain(KEY);
    const stored = (await row(C))!;
    expect(stored).toMatchObject({ provider: 'starsender', sessionId: null, config: { baseUrl: 'https://api.starsender.online/api', timeoutMs: 20000 } });
    expect(JSON.stringify(stored.config)).not.toContain(KEY);
    expect(openSecret(stored.sealedKey, keys.privateKey, { storeId: C.storeId, version: 1 })).toBe(KEY);
  });

  it('answers with no address when none was given', async () => {
    const C = await juragan(h, 'wa-star2');
    expect((await put(star, C, C)).json()).toMatchObject({ provider: 'starsender', baseUrl: null, timeoutMs: null });
    expect((await row(C))!.config).toEqual({});
  });

  it('starts over at untested when the gateway or the address changes, even if it had been tested', async () => {
    const C = await juragan(h, 'wa-star3');
    await put(star, C, C);
    await h.t.worker.pool.query("select wa_toko_tandai($1, 'terhubung', $2)", [C.storeId, (await row(C))!.updatedAt]);
    expect((await get(C, C)).json().status).toBe('terhubung');
    expect((await put({ ...star, baseUrl: 'https://api.contoh.id/api' }, C, C)).json()).toMatchObject({ status: 'belum_diuji', baseUrl: 'https://api.contoh.id/api' });
    await h.t.worker.pool.query("select wa_toko_tandai($1, 'terhubung', $2)", [C.storeId, (await row(C))!.updatedAt]);
    expect((await put({ ...body, provider: 'wazap' }, C, C)).json()).toMatchObject({ provider: 'wazap', sessionId: 'lapak_bu-sri', status: 'belum_diuji' });
    expect((await row(C))!.config).toEqual({});
  });

  it.each([
    ['a plain http address', { ...star, baseUrl: 'http://api.contoh.id/api' }],
    ['the machine itself', { ...star, baseUrl: 'https://localhost/api' }],
    ['a private address', { ...star, baseUrl: 'https://10.0.0.5/api' }],
    ['the metadata address', { ...star, baseUrl: 'https://169.254.169.254/latest' }],
    ['an address with credentials', { ...star, baseUrl: 'https://u:p@api.contoh.id/api' }],
    ['a host in capitals, which the database would refuse', { ...star, baseUrl: 'https://API.StarSender.online/api' }],
    ['the standard port written out', { ...star, baseUrl: 'https://api.starsender.online:443/api' }],
    ['an IDN host', { ...star, baseUrl: 'https://tökö.example/api' }],
    ['a session id on StarSender', { ...star, sessionId: 'sesi-1' }],
    ['Wazap without a session id', { provider: 'wazap', apiKey: KEY }],
    ['a gateway that is not on the list', { ...star, provider: 'telegram' }],
    ['a gateway that is the platform\'s only', { ...star, provider: 'outbox' }],
    ['a time limit that is too long', { ...star, timeoutMs: 600000 }],
    ['a field the request does not have', { ...star, config: { apiKey: KEY } }],
  ])('refuses %s and stores nothing', async (_name, payload) => {
    const C = await juragan(h, `wa-bad-${++n}`);
    expect((await put(payload, C, C)).statusCode).toBe(400);
    expect(await row(C)).toBeUndefined();
  });

  it('audits the gateway and whether an own address was given, never the address or the key', async () => {
    const C = await juragan(h, 'wa-star4');
    await put({ ...star, baseUrl: 'https://api.rahasia-host.example/api' }, C, C);
    const entry = (await audits(C)).find((a) => a.action === 'wa.dipasang')!;
    expect(entry.detail).toEqual({ firstTime: true, keyVersion: 1, provider: 'starsender', ownAddress: true });
    expect(JSON.stringify(entry)).not.toContain(KEY);
    expect(JSON.stringify(entry)).not.toContain('rahasia-host');
  });
});
