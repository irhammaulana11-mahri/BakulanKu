/** Feature 6: further stalls under one Juragan subscription: who may add them, how many, the shared plan, and sleeping stalls. */
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { contract } from '../src/routes/contract';
import { createHarness, type Harness } from './harness';

let h: Harness;
type Store = Awaited<ReturnType<Harness['store']>>;
const db = () => h.t.owner.db;
let n = 0;
const U = (store: { storeId: string }, tail = '') => `/v1/merchant/stores/${store.storeId}${tail}`;

beforeAll(async () => { h = await createHarness({ routes: contract.map(({ rateLimit: _limit, ...route }) => route) }); });
afterAll(() => h?.close());

async function main(plan: 'pemula' | 'pedagang' | 'juragan' = 'juragan') {
  const store = await h.store(`lpk-${++n}`);
  await db().update(h.s.subscriptions).set({ plan }).where(eq(h.s.subscriptions.storeId, store.storeId));
  return store;
}
const marketId = async () => (await db().select().from(h.s.markets))[0]!.id;
const body = async (extra: object = {}) => ({ name: `Lapak ${++n}`, marketId: await marketId(), goodsCategory: 'sembako', ...extra });
const add = async (store: Store, extra: object = {}, cookie = store.cookie) => h.request('POST', U(store, '/stalls'), cookie, await body(extra));
const audits = (store: Store, result: 'berhasil' | 'ditolak') => db().select().from(h.s.auditLogs)
  .where(and(eq(h.s.auditLogs.storeId, store.storeId), eq(h.s.auditLogs.action, 'lapak.tambah'), eq(h.s.auditLogs.result, result)));

describe('adding a stall', () => {
  it('makes a store of its own that the owner runs, with a link made from the name, and audits it', async () => {
    const A = await main();
    const res = await add(A, { name: 'Warung Bu Sri Dua', stall: 'B-12' });
    expect(res.statusCode).toBe(201);
    const stall = res.json();
    expect(stall).toMatchObject({ name: 'Warung Bu Sri Dua', isMain: false, asleep: false });
    expect(stall.slug).toMatch(/^warung-bu-sri-dua-[0-9a-f]{6}$/);
    const [row] = await db().select().from(h.s.stores).where(eq(h.s.stores.id, stall.storeId));
    expect(row).toMatchObject({ parentId: A.storeId, stall: 'B-12', phone: A.owner.phone });
    expect((await audits(A, 'berhasil'))).toHaveLength(1);
    // The owner can work in it straight away.
    expect((await h.request('GET', U(stall, '/products'), A.cookie)).statusCode).toBe(200);
  });

  it('refuses a further stall with the name of any other stall, whatever the case or spaces', async () => {
    const A = await main();
    expect((await add(A, await body({ name: 'Warung Taken Dua' }))).statusCode).toBe(201);
    const res = await add(A, await body({ name: '  WARUNG taken  dua ' }));
    expect([res.statusCode, res.json().error.code]).toEqual([409, 'nama_toko_dipakai']);
    expect((await add(A, await body({ name: 'Warung Taken Dua' }))).statusCode).toBe(409);
  });
  it('is listed from either stall, main first, with the limit of the plan', async () => {
    const A = await main();
    const stall = (await add(A)).json();
    for (const from of [A, stall]) {
      const list = (await h.request('GET', U(from, '/stalls'), A.cookie)).json();
      expect(list.limit).toBe(3);
      expect(list.items.map((i: { storeId: string; isMain: boolean }) => [i.storeId, i.isMain])).toEqual([[A.storeId, true], [stall.storeId, false]]);
    }
  });

  it('shows in /me with the main stall\'s plan', async () => {
    const A = await main();
    const stall = (await add(A)).json();
    const me = (await h.request('GET', '/v1/me', A.cookie)).json();
    const mine = me.stores.find((x: { storeId: string }) => x.storeId === stall.storeId);
    expect(mine).toMatchObject({ plan: 'juragan', parentStoreId: A.storeId, asleep: false, role: 'pemilik' });
  });

  it('stops at three stalls, the refusal audited', async () => {
    const A = await main();
    expect((await add(A)).statusCode).toBe(201);
    expect((await add(A)).statusCode).toBe(201);
    const fourth = await add(A);
    expect(fourth.statusCode).toBe(409);
    expect(fourth.json().error.code).toBe('batas_lapak');
    expect(await audits(A, 'ditolak')).toHaveLength(1);
  });

  it('two at the same moment cannot pass the limit together', async () => {
    const A = await main();
    await add(A);
    const results = await Promise.all([add(A), add(A)]);
    expect(results.map((r) => r.statusCode).sort()).toEqual([201, 409]);
  });

  it('is not done from a further stall, an unknown market, or on a plan without it', async () => {
    const A = await main();
    const stall = (await add(A)).json();
    expect((await add(stall as Store, {}, A.cookie)).json().error.code).toBe('bukan_lapak_utama');
    expect((await add(A, { marketId: crypto.randomUUID() })).json().error.code).toBe('pasar_tidak_ada');
    const small = await main('pedagang');
    const res = await add(small);
    expect(res.statusCode).toBe(403);
    expect(res.json().error.code).toBe('fitur_paket');
  });

  it('is for the owner only: an employee is refused and the attempt audited', async () => {
    const A = await main();
    const worker = await h.member(A.storeId, 'karyawan', {});
    const res = await add(A, {}, worker.cookie);
    expect(res.statusCode).toBe(403);
    const refused = await db().select().from(h.s.auditLogs).where(and(eq(h.s.auditLogs.actorUserId, worker.user.id), eq(h.s.auditLogs.result, 'ditolak')));
    expect(refused[0]).toMatchObject({ action: 'lapak.kelola', storeId: A.storeId });
  });

  it('takes a given link, and refuses one that is taken', async () => {
    const A = await main();
    const slug = `lapak-unik-${++n}`;
    expect((await add(A, { slug })).json().slug).toBe(slug);
    const again = await add(A, { slug });
    expect(again.statusCode).toBe(409);
    expect(again.json().error.code).toBe('slug_dipakai');
  });
});

describe('adding a stall at a location that is not listed', () => {
  const typed = async (store: Store, name: string, city: string, extra: object = {}) => {
    const full: Record<string, unknown> = await body(extra);
    delete full.marketId;
    return h.request('POST', U(store, '/stalls'), store.cookie, { ...full, customMarketName: name, customMarketCity: city });
  };
  const marketsNamed = async (name: string) => (await db().select().from(h.s.markets)).filter((m) => m.name === name);

  it('makes the location and the stall together, and the owner finds the location in the list afterwards', async () => {
    const A = await main();
    const res = await typed(A, 'Ruko Melati Baru', 'Kraksaan');
    expect(res.statusCode).toBe(201);
    const [market] = await marketsNamed('Ruko Melati Baru');
    expect(market).toMatchObject({ city: 'Kraksaan' });
    const [row] = await db().select().from(h.s.stores).where(eq(h.s.stores.id, res.json().storeId));
    expect(row!.marketId).toBe(market!.id);
    const listed = (await h.request('GET', '/v1/markets', A.cookie)).json().items as { name: string }[];
    expect(listed.map((m) => m.name)).toContain('Ruko Melati Baru');
  });

  it('uses the location that exists for the same name and city, however it is typed', async () => {
    const A = await main();
    expect((await typed(A, 'Pasar Ketik Dua', 'Kota Ketik')).statusCode).toBe(201);
    expect((await typed(A, '  PASAR ketik   dua ', 'kota ketik')).statusCode).toBe(201);
    expect(await marketsNamed('Pasar Ketik Dua')).toHaveLength(1);
  });

  it('refuses a name or city that is too short, and both a listed market and a typed one together', async () => {
    const A = await main();
    expect((await typed(A, 'X', 'Kota')).statusCode).toBe(400);
    expect((await typed(A, 'Lokasi Pendek', 'K')).statusCode).toBe(400);
    const both = await h.request('POST', U(A, '/stalls'), A.cookie, { ...(await body()), customMarketName: 'Lokasi Dobel', customMarketCity: 'Kota' });
    expect(both.statusCode).toBe(400);
    expect(await marketsNamed('Lokasi Dobel')).toHaveLength(0);
  });

  it('makes no location when the stall is refused, and an employee or a smaller plan cannot make one', async () => {
    const A = await main();
    expect((await add(A)).statusCode).toBe(201);
    expect((await add(A)).statusCode).toBe(201);
    expect((await typed(A, 'Lokasi Penuh', 'Kota')).statusCode).toBe(409);
    expect(await marketsNamed('Lokasi Penuh')).toHaveLength(0);
    const small = await main('pedagang');
    expect((await typed(small, 'Lokasi Kecil', 'Kota')).statusCode).toBe(403);
    expect(await marketsNamed('Lokasi Kecil')).toHaveLength(0);
  });

  it('stops after five new locations from one owner with a clear message, the refusal audited', async () => {
    const A = await main();
    // Five locations are made straight in the database for this owner, as five earlier additions would have.
    for (const name of [1, 2, 3, 4, 5].map((i) => `Lokasi Batas ${n}-${i}`)) {
      await db().insert(h.s.markets).values({ name, city: 'Kota' });
      await db().insert(h.s.auditLogs).values({ actorUserId: A.owner.id, actorRole: 'pemilik', action: 'pasar.dibuat', category: 'pengaturan', storeId: A.storeId, objectType: 'pasar', objectId: name, result: 'berhasil' });
    }
    const res = await typed(A, 'Lokasi Keenam', 'Kota');
    expect([res.statusCode, res.json().error.code]).toEqual([409, 'batas_lokasi']);
    expect(await marketsNamed('Lokasi Keenam')).toHaveLength(0);
    expect(await audits(A, 'ditolak')).toHaveLength(1);
  });
});

describe('a further stall and the plan', () => {
  it('gives its employee the main stall\'s plan, without access to the main stall', async () => {
    const A = await main();
    const stall = (await add(A)).json();
    const worker = await h.member(stall.storeId, 'karyawan', {});
    expect((await h.request('GET', U(stall, '/products'), worker.cookie)).statusCode).toBe(200);
    expect((await h.request('GET', U(A, '/products'), worker.cookie)).statusCode).toBe(404);
    const me = (await h.request('GET', '/v1/me', worker.cookie)).json();
    expect(me.stores[0]).toMatchObject({ storeId: stall.storeId, plan: 'juragan', parentStoreId: A.storeId });
  });

  it('sleeps when the main stall leaves Juragan: it can be looked at, nothing new is written, and the main stall carries on', async () => {
    const A = await main();
    const stall = (await add(A)).json();
    await db().update(h.s.subscriptions).set({ plan: 'pedagang' }).where(eq(h.s.subscriptions.storeId, A.storeId));
    expect((await h.request('GET', U(stall, '/products'), A.cookie)).statusCode).toBe(200);
    const write = await h.request('POST', U(stall, '/expenses'), A.cookie, { category: 'kulakan', amount: 1_000 });
    expect(write.statusCode).toBe(409);
    expect(write.json().error.code).toBe('lapak_tidur');
    expect((await h.request('POST', U(A, '/expenses'), A.cookie, { category: 'kulakan', amount: 1_000 })).statusCode).toBe(201);
    const me = (await h.request('GET', '/v1/me', A.cookie)).json();
    expect(me.stores.find((x: { storeId: string }) => x.storeId === stall.storeId).asleep).toBe(true);
    expect(me.stores.find((x: { storeId: string }) => x.storeId === A.storeId).asleep).toBe(false);
  });

  it('wakes again when Juragan is back', async () => {
    const A = await main();
    const stall = (await add(A)).json();
    await db().update(h.s.subscriptions).set({ plan: 'pedagang' }).where(eq(h.s.subscriptions.storeId, A.storeId));
    expect((await h.request('POST', U(stall, '/expenses'), A.cookie, { category: 'kulakan', amount: 1_000 })).statusCode).toBe(409);
    await db().update(h.s.subscriptions).set({ plan: 'juragan' }).where(eq(h.s.subscriptions.storeId, A.storeId));
    expect((await h.request('POST', U(stall, '/expenses'), A.cookie, { category: 'kulakan', amount: 1_000 })).statusCode).toBe(201);
  });

  it('keeps the subscription at the main stall', async () => {
    const A = await main();
    const stall = (await add(A)).json();
    const res = await h.request('GET', U(stall, '/billing'), A.cookie);
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe('langganan_di_lapak_utama');
    expect((await h.request('GET', U(A, '/billing'), A.cookie)).statusCode).toBe(200);
  });

  it('keeps an employee in one stall only: adding the same person to a second stall is refused without saying where they work, and audited', async () => {
    const A = await main();
    const stall = (await add(A)).json();
    const worker = await h.member(A.storeId, 'karyawan', {});
    const phone = (await db().select().from(h.s.users).where(eq(h.s.users.id, worker.user.id)))[0]!.phone;
    const res = await h.request('POST', U(stall, '/staff'), A.cookie, { name: 'Sri', phone });
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe('nomor_tidak_bisa_ditambahkan');
    expect(JSON.stringify(res.json())).not.toMatch(/lapak lain/);
    const refused = await db().select().from(h.s.auditLogs).where(and(eq(h.s.auditLogs.storeId, stall.storeId), eq(h.s.auditLogs.action, 'karyawan.ditambah'), eq(h.s.auditLogs.result, 'ditolak')));
    expect(refused).toHaveLength(1);
  });

  it('a sleeping stall still lets the owner take an employee away, and an employee there who tries an owner action is refused and audited', async () => {
    const A = await main();
    const stall = (await add(A)).json();
    const worker = await h.member(stall.storeId, 'karyawan', {});
    await db().update(h.s.subscriptions).set({ plan: 'pedagang' }).where(eq(h.s.subscriptions.storeId, A.storeId));
    const tried = await h.request('POST', U(stall, '/stalls'), worker.cookie, await body());
    expect(tried.statusCode).toBe(403);
    expect((await db().select().from(h.s.auditLogs).where(and(eq(h.s.auditLogs.actorUserId, worker.user.id), eq(h.s.auditLogs.result, 'ditolak')))).length).toBe(1);
    const removed = await h.request('DELETE', U(stall, `/staff/${worker.user.id}`), A.cookie);
    expect(removed.statusCode).toBeLessThan(300);
  });
});

describe('the combined cash report of all stalls', () => {
  const R = (store: { storeId: string }, query = '') => `/v1/merchant/stores/${store.storeId}/stalls/cash-report${query}`;
  async function moneyIn(store: { storeId: string; owner?: { id: string } }, amount: number, date: string, by = store.owner!.id) {
    await db().insert(h.s.cashEntries).values({ storeId: store.storeId, direction: 'masuk', amount, source: 'kasir', channel: 'tunai', date, recordedBy: by });
  }
  async function spend(store: { storeId: string; owner?: { id: string } }, amount: number, date: string, by = store.owner!.id) {
    const [expense] = await db().insert(h.s.expenses).values({ storeId: store.storeId, category: 'transport', amount, date, recordedBy: by }).returning();
    await db().insert(h.s.cashEntries).values({ storeId: store.storeId, direction: 'keluar', amount, source: 'pengeluaran', expenseId: expense!.id, date, recordedBy: by });
  }
  const Q = '?from=2026-12-01&to=2026-12-06';

  it('adds the stalls of the owner together and shows each one, main first, from either stall', async () => {
    const A = await main();
    const stall = (await add(A)).json();
    const other = await main(); // someone else's Juragan store never mixes in
    await moneyIn(A, 100_000, '2026-12-02'); await spend(A, 30_000, '2026-12-03');
    await moneyIn(stall, 50_000, '2026-12-02', A.owner.id); await spend(stall, 10_000, '2026-12-04', A.owner.id);
    await moneyIn(stall, 999, '2026-12-20', A.owner.id); // outside the period
    await moneyIn(other, 777_000, '2026-12-02');
    for (const from of [A, stall]) {
      const res = await h.request('GET', R(from, Q), A.cookie);
      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual({
        from: '2026-12-01', to: '2026-12-06', moneyIn: 150_000, moneyOut: 40_000, net: 110_000,
        stalls: [
          { storeId: A.storeId, name: expect.any(String), isMain: true, moneyIn: 100_000, moneyOut: 30_000, net: 70_000 },
          { storeId: stall.storeId, name: stall.name, isMain: false, moneyIn: 50_000, moneyOut: 10_000, net: 40_000 },
        ],
      });
    }
  });

  it('is for the owner of a Juragan plan only: not a smaller plan, not an employee', async () => {
    const small = await main('pedagang');
    expect((await h.request('GET', R(small, Q), small.cookie)).statusCode).toBe(403);
    const A = await main();
    const worker = await h.member(A.storeId, 'karyawan', {});
    expect((await h.request('GET', R(A, Q), worker.cookie)).statusCode).toBe(403);
  });

  it('keeps the period rules of the report and is refused once the plan falls back', async () => {
    const A = await main();
    const stall = (await add(A)).json();
    await moneyIn(stall, 5_000, '2026-12-02', A.owner.id);
    expect((await h.request('GET', R(A, '?from=2026-12-06&to=2026-12-01'), A.cookie)).statusCode).toBe(400);
    expect((await h.request('GET', R(A, '?from=2025-01-01&to=2026-12-01'), A.cookie)).statusCode).toBe(400);
    await db().update(h.s.subscriptions).set({ plan: 'pedagang' }).where(eq(h.s.subscriptions.storeId, A.storeId));
    expect((await h.request('GET', R(A, Q), A.cookie)).statusCode).toBe(403);
  });
});
