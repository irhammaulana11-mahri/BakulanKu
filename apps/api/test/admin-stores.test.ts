/** W-07a: the admin's read-only views of stores and users. Admins only, phone numbers masked, no finance data, details audited. */
import { eq } from 'drizzle-orm';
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
let marketId: string;
const stores: Record<string, { storeId: string; owner: { id: string; name: string; phone: string } }> = {};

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
  app.inject({ method: 'GET', url, headers: { origin: WEB, cookie }, remoteAddress: `10.9.0.${(++ipSeq % 200) + 1}` });
const asAdmin = (url: string) => get(url, cookies.admin!);
/** "+6281200000012" as the admin should see it: "0812*****012" (first four and last three digits). */
const masked = (phone: string) => { const local = `0${phone.slice(3)}`; return `${local.slice(0, 4)}${'*'.repeat(local.length - 7)}${local.slice(-3)}`; };
const auditOf = (objectType: string, objectId: string) => t.owner.db.select().from(s.auditLogs)
  .where(eq(s.auditLogs.objectId, objectId)).then((rows) => rows.filter((row) => row.objectType === objectType));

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

  for (const slug of ['sayur-bu-sri', 'sembako-pak-joko', 'buah-segar']) {
    stores[slug] = await createStoreWithData(t.owner.db, slug, marketId);
  }
  // Every store starts on pemula. Joko moves to pedagang with a trial, the third to juragan.
  await t.owner.db.update(s.subscriptions).set({ plan: 'pedagang', trialEndsAt: new Date('2026-12-30T00:00:00Z') })
    .where(eq(s.subscriptions.storeId, stores['sembako-pak-joko']!.storeId));
  await t.owner.db.update(s.subscriptions).set({ plan: 'juragan' }).where(eq(s.subscriptions.storeId, stores['buah-segar']!.storeId));
  await t.owner.db.update(s.stores).set({ status: 'nonaktif' }).where(eq(s.stores.id, stores['buah-segar']!.storeId));
  const staff = await createUser(t.owner.db, 'Karyawan Sri');
  await t.owner.db.insert(s.memberships).values({ userId: staff.id, storeId: stores['sayur-bu-sri']!.storeId, role: 'karyawan' });
  const buyer = await createUser(t.owner.db, 'Pembeli Sri');
  await t.owner.db.insert(s.memberships).values({ userId: buyer.id, storeId: stores['sayur-bu-sri']!.storeId, role: 'pembeli' });
  // Sri also has a hidden product and a tobacco product: the admin must not see them counted.
  const [shown] = await t.owner.db.select().from(s.products).where(eq(s.products.storeId, stores['sayur-bu-sri']!.storeId));
  await t.owner.db.insert(s.products).values([
    { storeId: shown!.storeId, name: 'Bawang disembunyikan', kind: 'timbang', categoryId: shown!.categoryId, unit: 'kg', isActive: false },
    { storeId: shown!.storeId, name: 'Rokok', kind: 'kemasan', categoryId: shown!.categoryId, unit: 'bungkus', tobacco: true, tracksStock: true },
  ]);
  cookies.owner = await cookieFor(stores['sayur-bu-sri']!.owner.id);
  cookies.staff = await cookieFor(staff.id);
  cookies.buyer = await cookieFor(buyer.id);
});
afterAll(async () => {
  await app?.close();
  await t?.drop();
  await r.close();
});

describe('who may look', () => {
  const urls = () => ['/v1/admin/stores', `/v1/admin/stores/${stores['sayur-bu-sri']!.storeId}`, '/v1/admin/users', `/v1/admin/users/${adminId}`];

  it.each(['owner', 'staff', 'buyer'])('refuses a %s on every route', async (who) => {
    for (const url of urls()) {
      const res = await get(url, cookies[who]!);
      expect(res.statusCode, url).toBe(403);
      expect(res.json().error.code).toBe('tidak_diizinkan');
    }
  });

  it('refuses a request without a session', async () => {
    for (const url of urls()) expect((await app.inject({ method: 'GET', url, headers: { origin: WEB } })).statusCode, url).toBe(401);
  });

  it('refuses an admin who has not entered the authenticator code', async () => {
    const unproven = await cookieFor((await createUser(t.owner.db, 'Admin tanpa kode', true)).id); // one session per admin
    for (const url of urls()) expect((await get(url, unproven)).statusCode, url).toBe(403);
  });
});

describe('GET /v1/admin/stores', () => {
  it('lists every store, newest first, with plan, market and a masked owner phone', async () => {
    const res = await asAdmin('/v1/admin/stores');
    expect(res.statusCode).toBe(200);
    const { items, nextCursor } = res.json();
    expect(nextCursor).toBeNull();
    expect(items.map((i: { slug: string }) => i.slug)).toEqual(['buah-segar', 'sembako-pak-joko', 'sayur-bu-sri']);
    const sri = items.find((i: { slug: string }) => i.slug === 'sayur-bu-sri');
    expect(sri).toMatchObject({
      name: 'sayur-bu-sri', marketName: 'Pasar Wage', status: 'aktif', plan: 'pemula',
      owner: { id: stores['sayur-bu-sri']!.owner.id, name: 'Owner sayur-bu-sri', phone: masked(stores['sayur-bu-sri']!.owner.phone) },
    });
    expect(items.find((i: { slug: string }) => i.slug === 'sembako-pak-joko').plan).toBe('pedagang');
    expect(items.find((i: { slug: string }) => i.slug === 'buah-segar')).toMatchObject({ plan: 'juragan', status: 'nonaktif' });
  });

  it('never returns a full phone number or anything about money', async () => {
    const body = (await asAdmin('/v1/admin/stores')).body;
    for (const store of Object.values(stores)) expect(body).not.toContain(store.owner.phone);
    expect(body).not.toMatch(/bank|rekening|accountNumber|cash|saldo|balance|revenue/i);
  });

  it('searches by part of the name or slug, ignoring case', async () => {
    const byName = (await asAdmin('/v1/admin/stores?q=SEMBAKO')).json().items;
    expect(byName.map((i: { slug: string }) => i.slug)).toEqual(['sembako-pak-joko']);
    const bySlug = (await asAdmin('/v1/admin/stores?q=bu-sri')).json().items;
    expect(bySlug.map((i: { slug: string }) => i.slug)).toEqual(['sayur-bu-sri']);
  });

  it('treats % and _ in the search as plain characters', async () => {
    expect((await asAdmin('/v1/admin/stores?q=%25%25')).json().items).toEqual([]);
    expect((await asAdmin('/v1/admin/stores?q=sayur_bu')).json().items).toEqual([]);
  });

  it('finds a store by the whole phone number of its owner, written either way', async () => {
    const phone = stores['sembako-pak-joko']!.owner.phone;
    for (const q of [phone, `0${phone.slice(3)}`]) {
      const found = (await asAdmin(`/v1/admin/stores?q=${encodeURIComponent(q)}`)).json().items;
      expect(found.map((i: { slug: string }) => i.slug), q).toEqual(['sembako-pak-joko']);
    }
  });

  it('filters by status and by plan', async () => {
    const inactive = (await asAdmin('/v1/admin/stores?status=nonaktif')).json().items;
    expect(inactive.map((i: { slug: string }) => i.slug)).toEqual(['buah-segar']);
    const free = (await asAdmin('/v1/admin/stores?plan=pemula')).json().items;
    expect(free.map((i: { slug: string }) => i.slug)).toEqual(['sayur-bu-sri']);
    const paid = (await asAdmin('/v1/admin/stores?plan=pedagang')).json().items;
    expect(paid.map((i: { slug: string }) => i.slug)).toEqual(['sembako-pak-joko']);
  });

  it('pages with a cursor and ends with a null one', async () => {
    const first = (await asAdmin('/v1/admin/stores?limit=2')).json();
    expect(first.items).toHaveLength(2);
    expect(first.nextCursor).not.toBeNull();
    const second = (await asAdmin(`/v1/admin/stores?limit=2&cursor=${first.nextCursor}`)).json();
    expect(second.items.map((i: { slug: string }) => i.slug)).toEqual(['sayur-bu-sri']);
    expect(second.nextCursor).toBeNull();
  });

  it('refuses a cursor that is not an id, and a search that is too short', async () => {
    expect((await asAdmin('/v1/admin/stores?cursor=bukan-id')).statusCode).toBe(400);
    expect((await asAdmin('/v1/admin/stores?q=a')).statusCode).toBe(400);
  });
});

describe('GET /v1/admin/stores/:targetStoreId', () => {
  it('shows the store, its plan and trial, the owner and head counts, and nothing financial', async () => {
    const res = await asAdmin(`/v1/admin/stores/${stores['sembako-pak-joko']!.storeId}`);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({
      id: stores['sembako-pak-joko']!.storeId, slug: 'sembako-pak-joko', marketName: 'Pasar Wage', status: 'aktif',
      plan: 'pedagang', trialEndsAt: '2026-12-30T00:00:00.000Z', acceptsOnlineOrders: true,
      owner: { name: 'Owner sembako-pak-joko', phone: masked(stores['sembako-pak-joko']!.owner.phone) },
      memberCount: 1, productCount: 1,
    });
    expect(res.body).not.toContain(stores['sembako-pak-joko']!.owner.phone);
    expect(res.body).not.toMatch(/bank|rekening|accountNumber|cash|saldo|balance|revenue/i);
  });

  it('tells the plan that applies and the end of the paid period, which differ from the stored plan once a period has run out', async () => {
    const id = stores['buah-segar']!.storeId;
    const setPeriod = (periodEndsAt: Date | null) => t.owner.db.update(s.subscriptions).set({ currentPeriodEndsAt: periodEndsAt })
      .where(eq(s.subscriptions.storeId, id));
    try {
      await setPeriod(null);
      expect((await asAdmin(`/v1/admin/stores/${id}`)).json()).toMatchObject({ plan: 'juragan', effectivePlan: 'juragan', periodEndsAt: null });
      const longAgo = new Date(clock.now.getTime() - 40 * 86_400_000);
      await setPeriod(longAgo);
      expect((await asAdmin(`/v1/admin/stores/${id}`)).json()).toMatchObject({
        plan: 'juragan', effectivePlan: 'pemula', periodEndsAt: longAgo.toISOString(),
      });
    } finally {
      await setPeriod(null);
    }
  });

  it('counts the owner and employees, not buyers', async () => {
    const res = await asAdmin(`/v1/admin/stores/${stores['sayur-bu-sri']!.storeId}`);
    expect(res.json().memberCount).toBe(2);
  });

  it('counts only products the public catalogue shows, because the database hides the rest from an admin', async () => {
    const res = await asAdmin(`/v1/admin/stores/${stores['buah-segar']!.storeId}`);
    expect(res.json()).toMatchObject({ status: 'nonaktif', productCount: 0 });
  });

  it('does not count a hidden or tobacco product of an active store', async () => {
    expect((await asAdmin(`/v1/admin/stores/${stores['sayur-bu-sri']!.storeId}`)).json().productCount).toBe(1);
  });

  it('answers 404 for a store that does not exist', async () => {
    const res = await asAdmin('/v1/admin/stores/00000000-0000-4000-8000-000000000000');
    expect(res.statusCode).toBe(404);
    // Not the guard's own code (toko_tidak_ditemukan), so a missing store is never mistaken for a refused request.
    expect(res.json().error.code).toBe('toko_tidak_terdaftar');
    expect((await asAdmin('/v1/admin/stores/bukan-id')).statusCode).toBe(400);
  });

  it('writes the opening to the audit log without personal data, and only when a store was found', async () => {
    const storeId = stores['buah-segar']!.storeId;
    await asAdmin(`/v1/admin/stores/${storeId}`);
    await asAdmin('/v1/admin/stores/00000000-0000-4000-8000-000000000000');
    const entries = await auditOf('toko', storeId);
    expect(entries.length).toBeGreaterThanOrEqual(1);
    expect(entries.at(-1)).toMatchObject({
      actorUserId: adminId, actorRole: 'admin_platform', action: 'admin.toko_dibuka', category: 'akun', result: 'berhasil', storeId,
    });
    expect(JSON.stringify(entries)).not.toContain(stores['buah-segar']!.owner.phone);
    expect(await auditOf('toko', '00000000-0000-4000-8000-000000000000')).toEqual([]);
  });
});

describe('POST /v1/admin/stores/:targetStoreId/status', () => {
  const sent: { to: string; text: string }[] = [];
  let statusApp: Awaited<ReturnType<typeof buildApp>>;
  let statusStoreId: string;
  let ownerPhone: string;

  beforeAll(async () => {
    const otp = createOtpService({
      redis: r.redis, secret: 'test-secret-that-is-long-enough-123456', keyPrefix: r.prefix, deliver: async () => {},
    });
    statusApp = await buildApp({
      services: {
        db: t.app.db, otp, now: () => clock.now, webUrl: WEB,
        notify: async (m) => { sent.push({ to: m.to, text: m.text }); },
      },
      allowedOrigins: [WEB],
    });
    await statusApp.ready();
    const store = await createStoreWithData(t.owner.db, 'toko-status', marketId);
    statusStoreId = store.storeId;
    ownerPhone = store.owner.phone;
  });
  afterAll(async () => statusApp?.close());
  const callStatus = (storeId: string, body: object, cookie = cookies.admin!) =>
    statusApp.inject({ method: 'POST', url: `/v1/admin/stores/${storeId}/status`, payload: body, headers: { origin: WEB, cookie } });

  it('refuses a non-admin and a request with no reason', async () => {
    expect((await callStatus(statusStoreId, { status: 'nonaktif', reason: 'Diduga toko palsu' }, cookies.owner)).statusCode).toBe(403);
    expect((await callStatus(statusStoreId, { status: 'nonaktif' })).statusCode).toBe(400);
    expect((await callStatus(statusStoreId, { status: 'nonaktif', reason: 'x' })).statusCode).toBe(400);
  });

  it('deactivates a store, audits it, tells the owner over WhatsApp, and hides it from the public', async () => {
    const res = await callStatus(statusStoreId, { status: 'nonaktif', reason: 'Diduga toko palsu, menunggu verifikasi ulang' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({
      status: 'nonaktif', deactivatedBy: 'admin_platform', deactivationReason: 'Diduga toko palsu, menunggu verifikasi ulang',
    });
    const row = (await t.owner.db.select().from(s.stores).where(eq(s.stores.id, statusStoreId)))[0]!;
    expect(row).toMatchObject({ status: 'nonaktif', deactivatedBy: 'admin_platform' });
    const entries = await auditOf('toko', statusStoreId);
    expect(entries.at(-1)).toMatchObject({
      action: 'toko.dinonaktifkan_admin', actorUserId: adminId, actorRole: 'admin_platform', category: 'akun',
      reason: 'Diduga toko palsu, menunggu verifikasi ulang', storeId: statusStoreId,
    });
    expect(sent).toEqual([{ to: ownerPhone, text: expect.stringContaining('dinonaktifkan oleh admin') }]);
    // A store that is not `aktif` is hidden from the public catalogue (row-level security).
    expect((await app.inject({ method: 'GET', url: '/v1/stores/toko-status', headers: { origin: WEB } })).statusCode).toBe(404);
  });

  it('reactivates a store, audits it, and tells the owner', async () => {
    sent.length = 0;
    const res = await callStatus(statusStoreId, { status: 'aktif', reason: 'Verifikasi ulang selesai, data valid' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ status: 'aktif', deactivatedBy: null, deactivationReason: null });
    const entries = await auditOf('toko', statusStoreId);
    expect(entries.at(-1)).toMatchObject({ action: 'toko.diaktifkan_admin', actorRole: 'admin_platform' });
    expect(sent).toEqual([{ to: ownerPhone, text: expect.stringContaining('diaktifkan kembali') }]);
  });

  it('answers 404 for a store that does not exist', async () => {
    const res = await callStatus('00000000-0000-4000-8000-000000000000', { status: 'nonaktif', reason: 'Alasan apa saja' });
    expect(res.statusCode).toBe(404);
  });
});

describe('GET /v1/admin/users', () => {
  it('lists users with a masked phone, whether they are an admin, and how many stores they work in', async () => {
    const res = await asAdmin('/v1/admin/users');
    expect(res.statusCode).toBe(200);
    const { items } = res.json();
    const owner = items.find((i: { id: string }) => i.id === stores['sayur-bu-sri']!.owner.id);
    expect(owner).toMatchObject({
      name: 'Owner sayur-bu-sri', phone: masked(stores['sayur-bu-sri']!.owner.phone), isPlatformAdmin: false, storeCount: 1,
    });
    expect(items.find((i: { id: string }) => i.id === adminId)).toMatchObject({ isPlatformAdmin: true, storeCount: 0 });
    expect(items.find((i: { name: string }) => i.name === 'Pembeli Sri').storeCount).toBe(0);
    expect(res.body).not.toContain(stores['sayur-bu-sri']!.owner.phone);
  });

  it('searches by name and by the whole phone number', async () => {
    const byName = (await asAdmin('/v1/admin/users?q=karyawan')).json().items;
    expect(byName.map((i: { name: string }) => i.name)).toEqual(['Karyawan Sri']);
    const phone = stores['buah-segar']!.owner.phone;
    const byPhone = (await asAdmin(`/v1/admin/users?q=${encodeURIComponent(phone)}`)).json().items;
    expect(byPhone.map((i: { id: string }) => i.id)).toEqual([stores['buah-segar']!.owner.id]);
  });

  it('treats % and _ in the search as plain characters, and refuses a bad cursor or a short search', async () => {
    expect((await asAdmin('/v1/admin/users?q=%25%25')).json().items).toEqual([]);
    expect((await asAdmin('/v1/admin/users?q=Owner_sayur')).json().items).toEqual([]);
    expect((await asAdmin('/v1/admin/users?cursor=bukan-id')).statusCode).toBe(400);
    expect((await asAdmin('/v1/admin/users?q=a')).statusCode).toBe(400);
  });

  it('ends with a null cursor on the last page', async () => {
    const all = (await asAdmin('/v1/admin/users?limit=100')).json();
    expect(all.nextCursor).toBeNull();
    const first = (await asAdmin('/v1/admin/users?limit=1')).json();
    let cursor: string | null = first.nextCursor;
    let seen = first.items.length;
    while (cursor) {
      const page = (await asAdmin(`/v1/admin/users?limit=1&cursor=${cursor}`)).json();
      seen += page.items.length;
      cursor = page.nextCursor;
    }
    expect(seen).toBe(all.items.length);
  });

  it('pages with a cursor', async () => {
    const first = (await asAdmin('/v1/admin/users?limit=3')).json();
    expect(first.items).toHaveLength(3);
    const second = (await asAdmin(`/v1/admin/users?limit=3&cursor=${first.nextCursor}`)).json();
    const ids = new Set([...first.items, ...second.items].map((i: { id: string }) => i.id));
    expect(ids.size).toBe(first.items.length + second.items.length);
  });
});

describe('GET /v1/admin/users/:userId', () => {
  it('shows the stores a user works in, with the role', async () => {
    const res = await asAdmin(`/v1/admin/users/${stores['sayur-bu-sri']!.owner.id}`);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({
      id: stores['sayur-bu-sri']!.owner.id, name: 'Owner sayur-bu-sri', phone: masked(stores['sayur-bu-sri']!.owner.phone),
      isPlatformAdmin: false,
      memberships: [{ storeId: stores['sayur-bu-sri']!.storeId, slug: 'sayur-bu-sri', storeName: 'sayur-bu-sri', role: 'pemilik' }],
    });
    expect(res.body).not.toContain(stores['sayur-bu-sri']!.owner.phone);
  });

  it('answers 404 for a user that does not exist', async () => {
    const res = await asAdmin('/v1/admin/users/00000000-0000-4000-8000-000000000000');
    expect(res.statusCode).toBe(404);
    expect(res.json().error.code).toBe('pengguna_tidak_ditemukan');
  });

  it('refuses an id that is not an id, and writes no audit entry for a user that is not there', async () => {
    expect((await asAdmin('/v1/admin/users/bukan-id')).statusCode).toBe(400);
    expect(await auditOf('pengguna', '00000000-0000-4000-8000-000000000000')).toEqual([]);
  });

  it('writes the opening to the audit log without personal data', async () => {
    const userId = stores['sembako-pak-joko']!.owner.id;
    await asAdmin(`/v1/admin/users/${userId}`);
    const entries = await auditOf('pengguna', userId);
    expect(entries.at(-1)).toMatchObject({
      actorUserId: adminId, actorRole: 'admin_platform', action: 'admin.pengguna_dibuka', category: 'akun', result: 'berhasil',
    });
    expect(JSON.stringify(entries)).not.toContain(stores['sembako-pak-joko']!.owner.phone);
  });
});

describe('store reviews: moderation (admin only, reason required, audited)', () => {
  const post = (url: string, body: object, cookie = cookies.admin!) =>
    app.inject({ method: 'DELETE', url, payload: body, headers: { origin: WEB, cookie } });
  let reviewStoreId: string;
  let reviewId: string;
  let buyerPhone: string;

  beforeAll(async () => {
    const store = await createStoreWithData(t.owner.db, 'toko-ulasan', marketId);
    reviewStoreId = store.storeId;
    buyerPhone = '+6281200000777';
    const [order] = await t.owner.db.insert(s.orders).values({
      storeId: reviewStoreId, buyerName: 'Rina', buyerPhone, source: 'web', status: 'selesai',
      estimatedTotal: 1000, finalTotal: 1000, completedAt: clock.now, trackingTokenHash: crypto.randomUUID(),
    }).returning();
    const [review] = await t.owner.db.insert(s.storeReviews).values({
      storeId: reviewStoreId, orderId: order!.id, rating: 4, comment: 'Barangnya segar',
    }).returning();
    reviewId = review!.id;
  });

  it('lists reviews for an admin, with the phone masked and the reason-worthy fields present', async () => {
    const res = await asAdmin(`/v1/admin/stores/${reviewStoreId}/reviews`);
    expect(res.statusCode).toBe(200);
    expect(res.json().items).toMatchObject([
      { id: reviewId, rating: 4, comment: 'Barangnya segar', buyerName: 'Rina', buyerPhone: masked(buyerPhone) },
    ]);
    expect(res.body).not.toContain(buyerPhone);
  });

  it('refuses a non-admin', async () => {
    expect((await get(`/v1/admin/stores/${reviewStoreId}/reviews`, cookies.owner!)).statusCode).toBe(403);
  });

  it('refuses to delete without a reason, and 404s a review that does not exist', async () => {
    expect((await post(`/v1/admin/stores/${reviewStoreId}/reviews/${reviewId}`, {})).statusCode).toBe(400);
    expect((await post(`/v1/admin/stores/${reviewStoreId}/reviews/00000000-0000-4000-8000-000000000000`, { reason: 'Spam' })).statusCode).toBe(404);
  });

  it('deletes an inappropriate review and writes the reason to the audit log', async () => {
    const res = await post(`/v1/admin/stores/${reviewStoreId}/reviews/${reviewId}`, { reason: 'Komentar tidak pantas' });
    expect(res.statusCode).toBe(204);
    expect(await t.owner.db.select().from(s.storeReviews).where(eq(s.storeReviews.id, reviewId))).toEqual([]);
    const entries = await auditOf('ulasan_toko', reviewId);
    expect(entries.at(-1)).toMatchObject({
      action: 'toko.ulasan_dihapus', actorUserId: adminId, actorRole: 'admin_platform', category: 'akun',
      reason: 'Komentar tidak pantas', storeId: reviewStoreId,
    });
  });

  it('is not for the store\'s own owner: there is no such route for them', async () => {
    expect((await post(`/v1/admin/stores/${reviewStoreId}/reviews/${reviewId}`, { reason: 'Coba' }, cookies.owner!)).statusCode).toBe(403);
  });
});
