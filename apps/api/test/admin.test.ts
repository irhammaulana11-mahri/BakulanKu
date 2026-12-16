/** T09: the admin's registration queue, approve and reject, the onboarding link by WhatsApp; admins only. */
import { rm } from 'node:fs/promises';
import { Writable } from 'node:stream';
import { TRIAL_DAYS } from '@bakulanku/shared';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as s from '../../../packages/db/src/schema';
import { createStoreWithData, createUser } from '../../../packages/db/test/fixtures';
import { createTestDatabase, type TestDatabase } from '../../../packages/db/test/setup';
import { buildApp } from '../src/app';
import { createOtpService, type OtpDelivery } from '../src/otp';
import { createSession } from '../src/session';
import { proveAdmin } from './proven-admin';
import { createTestRedis } from './redis';
import { photoBody, tempStorage } from './stall-photo';

const WEB = 'https://bakulanku.test';
const R = '/v1/merchant-registrations';
const A = '/v1/admin/merchant-registrations';
let t: TestDatabase;
const r = createTestRedis();
let app: Awaited<ReturnType<typeof buildApp>>;
const clock = { now: new Date('2026-12-07T05:00:00Z') };
/** Every WhatsApp message handed over (codes and notifications), never cleared: the log check reads it. */
const outbox: OtpDelivery[] = [];
const phones: string[] = [];
let log = '';
let market: { id: string };
let adminId: string;
let photoDisk: Awaited<ReturnType<typeof tempStorage>>;
const cookies: Record<string, string> = {};

const cookieFor = async (userId: string) => `__Host-bk_session=${(await createSession(t.app.db, userId, clock.now)).token}`;

beforeAll(async () => {
  t = await createTestDatabase();
  const otp = createOtpService({
    redis: r.redis, secret: 'test-secret-that-is-long-enough-123456', keyPrefix: r.prefix,
    deliver: async (message) => { outbox.push(message); },
  });
  const logStream = new Writable({ write(chunk, _encoding, done) { log += chunk; done(); } });
  app = await buildApp({
    services: {
      db: t.app.db, otp, now: () => clock.now, webUrl: WEB, proofs: (photoDisk = await tempStorage()).storage, notify: async (message) => { outbox.push(message); },
    },
    allowedOrigins: [WEB], logger: true, logStream,
  });
  await app.ready();
  market = (await t.owner.db.insert(s.markets).values({ name: 'Pasar Wage', city: 'Purwokerto' }).returning())[0]!;
  const store = await createStoreWithData(t.owner.db, 'lapak-lama', market.id);
  const admin = await createUser(t.owner.db, 'Admin', true);
  adminId = admin.id;
  const member = async (role: 'karyawan' | 'pembeli') => {
    const user = await createUser(t.owner.db, role);
    await t.owner.db.insert(s.memberships).values({ userId: user.id, storeId: store.storeId, role });
    return cookieFor(user.id);
  };
  cookies.admin = await proveAdmin(t, await cookieFor(admin.id), clock.now);
  cookies.owner = await cookieFor(store.owner.id);
  cookies.staff = await member('karyawan');
  cookies.buyer = await member('pembeli');
  cookies.nobody = await cookieFor((await createUser(t.owner.db, 'Orang biasa')).id);
});
afterAll(async () => {
  await app?.close();
  if (photoDisk) await rm(photoDisk.dir, { recursive: true, force: true });
  await t?.drop();
  await r.close();
});

let phoneSeq = 0;
let nameSeq = 0;
const newPhone = () => {
  const phone = `08134${String(++phoneSeq).padStart(6, '0')}`;
  phones.push(phone);
  return phone;
};
const e164 = (local: string) => `+62${local.slice(1)}`;
let ipSeq = 0;
const nextIp = () => `10.8.${Math.floor(++ipSeq / 200)}.${(ipSeq % 200) + 1}`;

const inject = (method: 'GET' | 'POST', url: string, cookie: string, payload?: object) =>
  app.inject({ method, url, payload, headers: { origin: WEB, cookie }, remoteAddress: nextIp() });
const messagesTo = (phone: string) => outbox.filter((m) => m.to === e164(phone));
const codeFor = (phone: string, kind: RegExp) =>
  messagesTo(phone).filter((m) => kind.test(m.text)).at(-1)!.text.match(/\b\d{6}\b/)![0];

/** Signs up through the public API; verified unless told otherwise. */
async function signUp(overrides: Record<string, unknown> = {}, verify = true) {
  const body = {
    name: 'Bu Yati', phone: newPhone(), storeName: `Sembako Bu Yati ${++nameSeq}`, marketId: market.id, goodsCategory: 'sembako', stall: 'B-12',
    location: { latitude: -7.4297, longitude: 109.2475 }, ...overrides,
  };
  const created = await inject('POST', R, '', body);
  expect(created.statusCode).toBe(201);
  const id = created.json().registrationId as string;
  expect((await inject('POST', `${R}/${id}/photo`, '', photoBody())).statusCode).toBe(204);
  if (verify) {
    expect((await inject('POST', `${R}/${id}/otp`, '')).statusCode).toBe(200);
    const checked = await inject('POST', `${R}/${id}/verify`, '', { code: codeFor(body.phone, /pendaftaran/i) });
    expect(checked.statusCode).toBe(200);
  }
  return { id, phone: body.phone };
}
const approve = (id: string, slug: string, cookie = cookies.admin!) => inject('POST', `${A}/${id}/approve`, cookie, { slug });
const reject = (id: string, reason: string, cookie = cookies.admin!) => inject('POST', `${A}/${id}/reject`, cookie, { reason });
const cancel = (id: string, reason: string, cookie = cookies.admin!) => inject('POST', `${A}/${id}/cancel`, cookie, { reason });
const queue = (query = '', cookie = cookies.admin!) => inject('GET', `${A}${query}`, cookie);
const row = async (id: string) =>
  (await t.owner.db.select().from(s.merchantRegistrations).where(eq(s.merchantRegistrations.id, id)))[0]!;
const auditOf = (id: string) => t.owner.db.select().from(s.auditLogs)
  .where(and(eq(s.auditLogs.objectType, 'pendaftaran_pedagang'), eq(s.auditLogs.objectId, id))).orderBy(s.auditLogs.id);
const storesWithSlug = (...slugs: string[]) => t.owner.db.select().from(s.stores).where(inArray(s.stores.slug, slugs));
const approvals = (phone: string) => messagesTo(phone).filter((m) => /disetujui/i.test(m.text));
const rejections = (phone: string) => messagesTo(phone).filter((m) => /belum bisa kami setujui/i.test(m.text));

describe('a registration on an admin number', () => {
  it('cannot be approved: the store could never be opened from the merchant side', async () => {
    const { id, phone } = await signUp();
    await t.owner.db.insert(s.users).values({ name: 'Admin Lain', phone: `+62${phone.slice(1)}`, isPlatformAdmin: true });
    const refused = await approve(id, 'toko-nomor-admin');
    expect([refused.statusCode, refused.json().error.code]).toEqual([409, 'nomor_admin']);
    expect(await storesWithSlug('toko-nomor-admin')).toHaveLength(0);
    expect((await row(id)).status).toBe('menunggu_verifikasi');
    expect((await reject(id, 'Pakai nomor lain')).statusCode).toBe(204);
  });
});

describe('who may decide', () => {
  it.each([
    ['without a session', '', 401, 'perlu_masuk'],
    ['a store owner', 'owner', 403, 'tidak_diizinkan'],
    ['a store employee', 'staff', 403, 'tidak_diizinkan'],
    ['a buyer', 'buyer', 403, 'tidak_diizinkan'],
    ['a user with no store', 'nobody', 403, 'tidak_diizinkan'],
  ])('%s cannot see the queue, approve or reject', async (_label, who, status, code) => {
    const { id, phone } = await signUp();
    const cookie = who ? cookies[who]! : '';
    for (const response of [
      await queue('', cookie), await approve(id, `coba-${phoneSeq}`, cookie), await reject(id, 'Tidak jelas', cookie),
    ]) {
      expect(response.statusCode).toBe(status);
      expect(response.json().error.code).toBe(code);
    }
    expect((await row(id)).status).toBe('menunggu_verifikasi');
    expect(await storesWithSlug(`coba-${phoneSeq}`)).toEqual([]);
    expect(await auditOf(id)).toEqual([]);
    expect(approvals(phone)).toEqual([]);
    expect(rejections(phone)).toEqual([]);
  });
});

describe('the queue', () => {
  it('lists registrations waiting for the admin, oldest first, with what the admin needs to decide', async () => {
    const first = await signUp({ referralCode: 'WAGE01' });
    const second = await signUp({ name: 'Pak Darto', storeName: 'Ikan Pak Darto', goodsCategory: 'daging_ikan' });
    const unverified = await signUp({}, false);

    const response = await queue('?limit=100');
    expect(response.statusCode).toBe(200);
    const items = response.json().items as { id: string }[];
    const ids = items.map((i) => i.id);
    expect(ids.indexOf(first.id)).toBeLessThan(ids.indexOf(second.id));
    expect(ids).not.toContain(unverified.id);
    expect(items.find((i) => i.id === second.id)).toEqual({
      id: second.id, name: 'Pak Darto', phone: e164(second.phone), storeName: 'Ikan Pak Darto', marketName: 'Pasar Wage',
      goodsCategory: 'daging_ikan', referralCode: null, status: 'menunggu_verifikasi',
      otpVerifiedAt: clock.now.toISOString(), createdAt: expect.any(String), customMarketCity: null, isNewMarket: false, warnings: [], stall: 'B-12', location: { latitude: -7.4297, longitude: 109.2475 }, hasPhoto: true,
    });
    expect(items.find((i) => i.id === first.id)).toMatchObject({ referralCode: 'WAGE01' });

    const waitingForCode = (await queue('?status=menunggu_otp')).json().items.map((i: { id: string }) => i.id);
    expect(waitingForCode).toContain(unverified.id);
  });

  it('pages through with the cursor without skipping or repeating', async () => {
    for (let i = 0; i < 3; i++) await signUp();
    const all = (await queue('?limit=100')).json().items.map((i: { id: string }) => i.id);
    expect(all.length).toBeGreaterThan(3);
    const seen: string[] = [];
    let cursor: string | null = null;
    do {
      const page: { items: { id: string }[]; nextCursor: string | null } =
        (await queue(`?limit=2${cursor ? `&cursor=${cursor}` : ''}`)).json();
      seen.push(...page.items.map((i: { id: string }) => i.id));
      cursor = page.nextCursor;
    } while (cursor);
    expect(seen).toEqual(all);
  });

  it('refuses a cursor that is not one of its ids', async () => {
    const response = await queue('?cursor=bukan-id');
    expect(response.statusCode).toBe(400);
  });
});

describe('approving', () => {
  it('creates the store, its owner, a 30-day trial and an audit entry, then sends the onboarding link', async () => {
    const { id, phone } = await signUp({ storeName: 'Sembako Bu Yati' });
    const response = await approve(id, 'sembako-bu-yati');
    expect(response.statusCode).toBe(200);
    const { storeId } = response.json();

    const [store] = await storesWithSlug('sembako-bu-yati');
    expect(store).toMatchObject({
      id: storeId, name: 'Sembako Bu Yati', marketId: market.id, goodsCategory: 'sembako', phone: e164(phone), status: 'aktif',
    });
    const [owner] = await t.owner.db.select().from(s.users).where(eq(s.users.phone, e164(phone)));
    expect(owner).toMatchObject({ name: 'Bu Yati', isPlatformAdmin: false });
    const members = await t.owner.db.select().from(s.memberships).where(eq(s.memberships.storeId, storeId));
    expect(members).toMatchObject([{ userId: owner!.id, role: 'pemilik' }]);
    const [subscription] = await t.owner.db.select().from(s.subscriptions).where(eq(s.subscriptions.storeId, storeId));
    expect(subscription!.plan).toBe('pemula');
    const trialDays = (subscription!.trialEndsAt!.getTime() - Date.now()) / 86_400_000;
    expect(trialDays).toBeGreaterThan(TRIAL_DAYS - 0.1);
    expect(trialDays).toBeLessThan(TRIAL_DAYS + 0.1);
    expect(await t.owner.db.select().from(s.categories).where(eq(s.categories.storeId, storeId))).toHaveLength(15);

    expect(await row(id)).toMatchObject({ status: 'disetujui', storeId, processedBy: adminId });
    expect(await auditOf(id)).toMatchObject([{
      action: 'pendaftaran.disetujui', actorUserId: adminId, actorRole: 'admin_platform', category: 'akun',
      result: 'berhasil', storeId,
    }]);

    const [message] = approvals(phone);
    expect(message!.text).toContain('Sembako Bu Yati');
    expect(message!.text).toContain(`${WEB}/pedagang`);
    expect(message!.text).toContain(`${TRIAL_DAYS} hari`);
    expect((await inject('GET', `${R}/${id}`, '')).json().status).toBe('disetujui');
  });

  it('the new owner logs in with the number and finds the store on the trial', async () => {
    const { id, phone } = await signUp();
    const { storeId } = (await approve(id, 'toko-baru-masuk')).json();
    expect((await inject('POST', '/v1/auth/otp/request', '', { phone })).statusCode).toBe(200);
    const login = await inject('POST', '/v1/auth/otp/verify', '', { phone, code: codeFor(phone, /kode masuk/i) });
    const cookie = `__Host-bk_session=${(login.cookies as { name: string; value: string }[]).find((c) => c.name === '__Host-bk_session')!.value}`;
    const [entry] = (await inject('GET', '/v1/me', cookie)).json().stores;
    expect(entry).toMatchObject({ storeId, slug: 'toko-baru-masuk', role: 'pemilik', plan: 'pemula' });
    expect(entry.trialEndsAt).not.toBeNull();
  });

  it('a second approval is refused and changes nothing', async () => {
    const { id, phone } = await signUp();
    expect((await approve(id, 'dua-kali-a')).statusCode).toBe(200);
    const again = await approve(id, 'dua-kali-b');
    expect(again.statusCode).toBe(409);
    expect(again.json().error).toMatchObject({ code: 'sudah_diproses' });
    expect(again.json().error.message).toMatch(/sudah disetujui/);
    expect(await storesWithSlug('dua-kali-a', 'dua-kali-b')).toHaveLength(1);
    expect(await auditOf(id)).toHaveLength(1);
    expect(approvals(phone)).toHaveLength(1);
  });

  it('two approvals at the same moment make one store', async () => {
    const { id, phone } = await signUp();
    const answers = await Promise.all([approve(id, 'serentak-a'), approve(id, 'serentak-b')]);
    expect(answers.map((a) => a.statusCode).sort()).toEqual([200, 409]);
    expect(await storesWithSlug('serentak-a', 'serentak-b')).toHaveLength(1);
    expect(await auditOf(id)).toHaveLength(1);
    expect(approvals(phone)).toHaveLength(1);
  });

  it('an already rejected registration cannot be approved', async () => {
    const { id, phone } = await signUp();
    expect((await reject(id, 'Lapak tidak ditemukan')).statusCode).toBe(204);
    const response = await approve(id, 'sudah-ditolak');
    expect(response.statusCode).toBe(409);
    expect(response.json().error.message).toMatch(/sudah ditolak/);
    expect(await storesWithSlug('sudah-ditolak')).toEqual([]);
    expect(await row(id)).toMatchObject({ status: 'ditolak', rejectionReason: 'Lapak tidak ditemukan', storeId: null });
    expect(approvals(phone)).toEqual([]);
  });

  it('a number not verified yet cannot be approved', async () => {
    const { id } = await signUp({}, false);
    const response = await approve(id, 'belum-verifikasi');
    expect(response.statusCode).toBe(409);
    expect(response.json().error.code).toBe('belum_diverifikasi');
    expect(await storesWithSlug('belum-verifikasi')).toEqual([]);
  });

  it('an unknown registration is not found', async () => {
    const response = await approve(crypto.randomUUID(), 'tidak-ada');
    expect(response.statusCode).toBe(404);
    expect(response.json().error.code).toBe('pendaftaran_tidak_ditemukan');
  });

  it('a store link already taken is refused, and the registration keeps waiting', async () => {
    const { id, phone } = await signUp();
    const taken = await approve(id, 'lapak-lama');
    expect(taken.statusCode).toBe(409);
    expect(taken.json().error.code).toBe('slug_dipakai');
    expect((await row(id)).status).toBe('menunggu_verifikasi');
    expect(await auditOf(id)).toEqual([]);
    expect(approvals(phone)).toEqual([]);
    expect((await approve(id, 'lapak-lama-dua')).statusCode).toBe(200);
  });

  it('a reserved link is refused as input', async () => {
    const { id } = await signUp();
    expect((await approve(id, 'admin')).statusCode).toBe(400);
    expect((await row(id)).status).toBe('menunggu_verifikasi');
  });
});

describe('rejecting', () => {
  it('records the reason, who and when, writes the audit log and tells the applicant', async () => {
    const { id, phone } = await signUp({ storeName: 'Sembako Bu Yati Ditolak' });
    const response = await reject(id, 'Nama toko belum jelas');
    expect(response.statusCode).toBe(204);
    expect(await row(id)).toMatchObject({
      status: 'ditolak', rejectionReason: 'Nama toko belum jelas', processedBy: adminId, processedAt: clock.now, storeId: null,
    });
    expect(await auditOf(id)).toMatchObject([{
      action: 'pendaftaran.ditolak', actorUserId: adminId, actorRole: 'admin_platform', category: 'akun',
      result: 'berhasil', reason: 'Nama toko belum jelas', storeId: null,
    }]);
    const [message] = rejections(phone);
    expect(message!.text).toContain('Nama toko belum jelas');
    expect(message!.text).toContain(`${WEB}/daftar`);
    expect((await inject('GET', `${R}/${id}`, '')).json())
      .toEqual({ status: 'ditolak', storeName: 'Sembako Bu Yati Ditolak', rejectionReason: 'Nama toko belum jelas' });
  });

  it('happens once, and not after approval', async () => {
    const rejected = await signUp();
    expect((await reject(rejected.id, 'Alasan pertama')).statusCode).toBe(204);
    const twice = await reject(rejected.id, 'Alasan kedua');
    expect(twice.statusCode).toBe(409);
    expect((await row(rejected.id)).rejectionReason).toBe('Alasan pertama');
    expect(await auditOf(rejected.id)).toHaveLength(1);

    const approved = await signUp();
    expect((await approve(approved.id, 'sudah-jadi')).statusCode).toBe(200);
    expect((await reject(approved.id, 'Terlambat')).statusCode).toBe(409);
    expect((await row(approved.id)).status).toBe('disetujui');
  });

  it('never answers success before the change is committed', async () => {
    const { id } = await signUp();
    // A deferred trigger fails at COMMIT, after every statement in the transaction has succeeded.
    await t.owner.db.execute(sql`create function gagal_saat_commit() returns trigger language plpgsql
      as $$ begin raise exception 'commit gagal'; end $$`);
    await t.owner.db.execute(sql`create constraint trigger gagal_saat_commit after insert on audit_log
      deferrable initially deferred for each row execute function gagal_saat_commit()`);
    try {
      expect((await reject(id, 'Nama toko belum jelas')).statusCode).toBe(500);
      expect((await row(id)).status).toBe('menunggu_verifikasi');
    } finally {
      await t.owner.db.execute(sql`drop trigger gagal_saat_commit on audit_log`);
      await t.owner.db.execute(sql`drop function gagal_saat_commit()`);
    }
  });

  it('needs a reason', async () => {
    const { id } = await signUp();
    expect((await inject('POST', `${A}/${id}/reject`, cookies.admin!, {})).statusCode).toBe(400);
    expect((await reject(id, 'ab')).statusCode).toBe(400);
    expect((await row(id)).status).toBe('menunggu_verifikasi');
  });

  it('an unknown or unverified registration is refused', async () => {
    expect((await reject(crypto.randomUUID(), 'Tidak ada')).statusCode).toBe(404);
    const { id } = await signUp({}, false);
    expect((await reject(id, 'Belum verifikasi')).json().error.code).toBe('belum_diverifikasi');
  });
});

describe('privacy', () => {
  it('never writes a phone number or a code to the log', async () => {
    const codes = outbox.flatMap((m) => m.text.match(/\b\d{6}\b/g) ?? []);
    expect(codes.length).toBeGreaterThan(5);
    expect(log).toContain('/approve');
    // Durations and timestamps are long runs of digits that can spell a phone number or a code by chance.
    const written = log.replace(/"(time|pid|responseTime)":[\d.]+/g, '');
    for (const phone of phones) {
      for (const form of [phone, phone.slice(1), e164(phone).slice(1)]) expect(written).not.toContain(form);
    }
    for (const code of codes) expect(written).not.toMatch(new RegExp(`(?<!\\d)${code}(?!\\d)`));
  });
});

describe('a market that is not listed', () => {
  const proposal = (name: string, city: string, overrides: Record<string, unknown> = {}) =>
    signUp({ marketId: undefined, customMarketName: name, customMarketCity: city, ...overrides });
  const marketsNamed = async (name: string, city?: string) =>
    (await t.owner.db.select().from(s.markets)).filter((m) =>
      m.name.trim().toLowerCase() === name.toLowerCase() && (city === undefined || m.city.trim().toLowerCase() === city.toLowerCase()));
  const marketCount = async () => (await t.owner.db.select().from(s.markets)).length;
  const marketAudit = (marketId: string) => t.owner.db.select().from(s.auditLogs)
    .where(and(eq(s.auditLogs.objectType, 'pasar'), eq(s.auditLogs.objectId, marketId)));

  it('stays in the queue under the name that was typed, marked as new, with its city', async () => {
    const listed = await signUp();
    const typed = await proposal('Pasar Legi', 'Solo');
    const items = (await queue('?limit=100')).json().items as Record<string, unknown>[];
    expect(items.find((i) => i.id === typed.id)).toMatchObject({
      marketName: 'Pasar Legi', customMarketCity: 'Solo', isNewMarket: true,
    });
    expect(items.find((i) => i.id === listed.id)).toMatchObject({
      marketName: 'Pasar Wage', customMarketCity: null, isNewMarket: false,
    });
  });

  it('makes the market when the admin approves, puts the store in it and writes an audit entry', async () => {
    const before = await marketCount();
    const { id } = await proposal('Pasar Ngarsopuro', 'Surakarta');
    expect(await marketsNamed('Pasar Ngarsopuro')).toEqual([]);

    const response = await approve(id, 'lapak-ngarsopuro');
    expect(response.statusCode).toBe(200);
    const [created] = await marketsNamed('Pasar Ngarsopuro', 'Surakarta');
    expect(created).toBeDefined();
    expect(await marketCount()).toBe(before + 1);
    const [store] = await storesWithSlug('lapak-ngarsopuro');
    expect(store).toMatchObject({ marketId: created!.id });
    expect(await marketAudit(created!.id)).toMatchObject([{
      action: 'pasar.dibuat', actorUserId: adminId, actorRole: 'admin_platform', category: 'pengaturan', result: 'berhasil',
    }]);
  });

  it('uses the market that is already there when the name and city match, whatever the case or spaces', async () => {
    const before = await marketCount();
    const { id } = await proposal('  PASAR wage ', 'purwokerto  ');
    expect((await approve(id, 'lapak-wage-kedua')).statusCode).toBe(200);
    expect(await marketCount()).toBe(before);
    expect((await storesWithSlug('lapak-wage-kedua'))[0]).toMatchObject({ marketId: market.id });
    expect(await marketAudit(market.id)).toEqual([]);
  });

  it('the same name in another city is another market', async () => {
    const before = await marketCount();
    const { id } = await proposal('Pasar Wage', 'Solo');
    expect((await approve(id, 'lapak-wage-solo')).statusCode).toBe(200);
    expect(await marketCount()).toBe(before + 1);
    expect((await storesWithSlug('lapak-wage-solo'))[0]!.marketId).not.toBe(market.id);
  });

  it('two approvals for the same new market at the same moment make one market', async () => {
    const first = await proposal('Pasar Kliwon', 'Surakarta');
    const second = await proposal(' pasar kliwon', 'SURAKARTA ');
    const answers = await Promise.all([approve(first.id, 'lapak-kliwon-satu'), approve(second.id, 'lapak-kliwon-dua')]);
    expect(answers.map((a) => a.statusCode)).toEqual([200, 200]);
    const made = await marketsNamed('Pasar Kliwon', 'Surakarta');
    expect(made).toHaveLength(1);
    const stores = await storesWithSlug('lapak-kliwon-satu', 'lapak-kliwon-dua');
    expect(stores.map((st) => st.marketId)).toEqual([made[0]!.id, made[0]!.id]);
    expect(await marketAudit(made[0]!.id)).toHaveLength(1);
  });

  it('leaves no market behind when the approval is refused', async () => {
    const before = await marketCount();
    const { id } = await proposal('Pasar Gede', 'Surakarta');
    const taken = await approve(id, 'lapak-lama');
    expect(taken.statusCode).toBe(409);
    expect(await marketsNamed('Pasar Gede')).toEqual([]);
    expect(await marketCount()).toBe(before);
    expect((await row(id)).status).toBe('menunggu_verifikasi');
  });

  it('makes no market when the admin rejects it', async () => {
    const before = await marketCount();
    const { id } = await proposal('Pasar Depok', 'Surakarta');
    expect((await reject(id, 'Pasar tidak dikenal')).statusCode).toBe(204);
    expect(await marketsNamed('Pasar Depok')).toEqual([]);
    expect(await marketCount()).toBe(before);
  });
});

describe('hints on the queue', () => {
  const apply = async (extra: Partial<typeof s.merchantRegistrations.$inferInsert>) => (await t.owner.db.insert(s.merchantRegistrations).values({
    name: 'Calon', phone: `+62812660${String(Math.floor(Math.random() * 1e5)).padStart(5, '0')}`, storeName: 'Toko Calon', marketId: market.id, goodsCategory: 'sembako',
    status: 'menunggu_verifikasi', otpVerifiedAt: clock.now, stall: 'A-1', latitude: '-7.429700', longitude: '109.247500', stallPhotoType: 'image/jpeg', ...extra,
  }).returning())[0]!;
  const warningsOf = async (id: string) => {
    const res = await app.inject({ method: 'GET', url: `${A}?limit=50`, headers: { cookie: cookies.admin!, origin: WEB } });
    expect(res.statusCode, res.body).toBe(200);
    return (res.json().items as { id: string; warnings: { code: string; detail: string | null }[] }[]).find((i) => i.id === id)?.warnings;
  };

  it('names an application with nothing to note by an empty list', async () => {
    expect(await warningsOf((await apply({ storeName: 'Zzyzx Qwerty' })).id)).toEqual([]);
  });

  it('flags a store name much like one already in the same market, and says which', async () => {
    const found = await warningsOf((await apply({ storeName: 'Lapak Lama' })).id);
    expect(found).toContainEqual({ code: 'nama_toko_mirip', detail: 'lapak-lama' });
  });

  it('flags a number that was turned down before, and a number that ends like another account’s', async () => {
    const phone = '+6281233340001';
    await apply({ phone, storeName: 'Toko Lain A', status: 'ditolak', rejectionReason: 'Tidak dikenal' });
    const again = await apply({ phone, storeName: 'Toko Lain B' });
    expect((await warningsOf(again.id))?.map((w) => w.code)).toContain('nomor_pernah_ditolak');
    const alike = await apply({ phone: '+6285533340001', storeName: 'Toko Lain C' });
    expect((await warningsOf(alike.id))?.map((w) => w.code)).toContain('nomor_mirip');
  });

  it('shows no phone number or address in a hint', async () => {
    const found = await warningsOf((await apply({ storeName: 'Lapak Lama' })).id);
    expect(JSON.stringify(found)).not.toMatch(/\+62|\d{6}/);
  });
});

describe('evidence of a new merchant', () => {
  const queueItem = async (id: string) => ((await queue('?limit=50')).json().items as { id: string; warnings: { code: string }[]; location: unknown; hasPhoto: boolean; stall: string | null }[]).find((i) => i.id === id);
  const photoOf = (id: string, cookie = cookies.admin!) => inject('GET', `${A}/${id}/photo`, cookie);

  it('is asked at sign-up: the stall is needed, the point is not, and the photo comes before the code', async () => {
    const withoutStall = await inject('POST', R, '', { name: 'Bu Yati', phone: newPhone(), storeName: 'Toko Tanpa Los', marketId: market.id, goodsCategory: 'sembako' });
    expect(withoutStall.statusCode).toBe(400);
    const half = await inject('POST', R, '', { name: 'Bu Yati', phone: newPhone(), storeName: 'Toko Setengah', marketId: market.id, goodsCategory: 'sembako', stall: 'A-3', location: { latitude: -7.4 } });
    expect(half.statusCode).toBe(400);
    const created = await inject('POST', R, '', { name: 'Bu Yati', phone: newPhone(), storeName: 'Toko Belum Foto', marketId: market.id, goodsCategory: 'sembako', stall: 'A-3' });
    expect(created.statusCode).toBe(201);
    const refused = await inject('POST', `${R}/${created.json().registrationId}/verify`, '', { code: '123456' });
    expect([refused.statusCode, refused.json().error.code]).toEqual([409, 'foto_belum_ada']);
  });

  it('shows the admin the stall, the point and the photo, and notes an application without a point', async () => {
    const full = await signUp({ storeName: 'Toko Lengkap Bukti' });
    const item = await queueItem(full.id);
    expect(item).toMatchObject({ stall: 'B-12', hasPhoto: true, location: { latitude: -7.4297, longitude: 109.2475 } });
    expect(item!.warnings.map((w) => w.code)).not.toContain('tanpa_titik_lokasi');
    const noPoint = await signUp({ storeName: 'Toko Tanpa Titik', location: undefined });
    expect((await queueItem(noPoint.id))!.warnings.map((w) => w.code)).toContain('tanpa_titik_lokasi');
    const photo = await photoOf(full.id);
    expect(photo.statusCode).toBe(200);
    expect(photo.headers['content-type']).toBe('image/jpeg');
    expect(photo.headers['cache-control']).toBe('private, no-store');
  });

  it('keeps the photo from everyone but the admin', async () => {
    const one = await signUp({ storeName: 'Toko Foto Rahasia' });
    for (const who of ['owner', 'staff', 'buyer', 'nobody']) expect((await photoOf(one.id, cookies[who]!)).statusCode).toBe(403);
    expect((await inject('GET', `${A}/${one.id}/photo`, '')).statusCode).toBeGreaterThanOrEqual(401);
  });

  it('removes the photo when the application is turned down, and not when it is approved', async () => {
    const turned = await signUp({ storeName: 'Toko Ditolak Foto' });
    expect((await reject(turned.id, 'Foto tidak jelas')).statusCode).toBe(204);
    expect((await row(turned.id)).stallPhotoType).toBeNull();
    expect((await photoOf(turned.id)).statusCode).toBe(404);
    const kept = await signUp({ storeName: 'Toko Disetujui Foto', stall: 'Los 7, blok C' });
    expect((await approve(kept.id, 'toko-disetujui-foto')).statusCode).toBe(200);
    expect((await photoOf(kept.id)).statusCode).toBe(200);
    const [made] = await storesWithSlug('toko-disetujui-foto');
    expect(made).toMatchObject({ stall: 'Los 7, blok C', latitude: '-7.429700', longitude: '109.247500' });
  });

  it('notes several applications from one address, and never keeps or shows the address', async () => {
    const send = (name: string, ip: string) => app.inject({ method: 'POST', url: R, remoteAddress: ip, headers: { origin: WEB },
      payload: { name: 'Bu Yati', phone: newPhone(), storeName: name, marketId: market.id, goodsCategory: 'sembako', stall: 'D-4' } });
    const first = (await send('Warung Kembar Satu', '10.99.0.7')).json().registrationId as string;
    const second = (await send('Warung Kembar Dua', '10.99.0.7')).json().registrationId as string;
    const other = (await send('Warung Orang Lain', '10.99.0.8')).json().registrationId as string;
    for (const id of [first, second, other]) {
      await t.owner.db.update(s.merchantRegistrations).set({ status: 'menunggu_verifikasi', otpVerifiedAt: clock.now, stallPhotoType: 'image/jpeg' }).where(eq(s.merchantRegistrations.id, id));
    }
    expect((await queueItem(first))!.warnings.map((w) => w.code)).toContain('perangkat_sama');
    expect((await queueItem(second))!.warnings.map((w) => w.code)).toContain('perangkat_sama');
    expect((await queueItem(other))!.warnings.map((w) => w.code)).not.toContain('perangkat_sama');
    const kept = JSON.stringify(await row(first));
    expect(kept).not.toContain('10.99.0.7');
    expect(JSON.stringify((await queue('?limit=50')).json())).not.toContain('10.99.0.7');
  });
});

describe('one name for one stall', () => {
  it('refuses a sign-up with the name of a stall, whatever the case or spaces, and says so kindly', async () => {
    const res = await inject('POST', R, '', { name: 'Bu Lain', phone: newPhone(), storeName: '  sembako  BU yati ', marketId: market.id, goodsCategory: 'sembako', stall: 'E-5' });
    expect([res.statusCode, res.json().error.code]).toEqual([409, 'nama_toko_dipakai']);
    expect(res.json().error.message).toContain('sudah dipakai lapak lain');
  });

  it('refuses to approve a name that became a stall’s while the application waited, and the application keeps waiting', async () => {
    const first = await signUp({ storeName: 'Warung Kembar Setuju' });
    const second = await signUp({ storeName: 'warung kembar  setuju' });
    expect((await approve(first.id, 'warung-kembar-satu')).statusCode).toBe(200);
    const res = await approve(second.id, 'warung-kembar-dua');
    expect([res.statusCode, res.json().error.code]).toEqual([409, 'nama_toko_dipakai']);
    expect((await row(second.id)).status).toBe('menunggu_verifikasi');
    expect(await storesWithSlug('warung-kembar-dua')).toEqual([]);
  });

  it('makes one stall when two such applications are approved at the same moment', async () => {
    const first = await signUp({ storeName: 'Warung Serentak' });
    const second = await signUp({ storeName: 'WARUNG SERENTAK' });
    const results = await Promise.all([approve(first.id, 'warung-serentak-a'), approve(second.id, 'warung-serentak-b')]);
    expect(results.map((r) => r.statusCode).sort()).toEqual([200, 409]);
    expect((await storesWithSlug('warung-serentak-a', 'warung-serentak-b')).length).toBe(1);
  });

  it('does not count a turned-down or still waiting application as a name taken', async () => {
    const waiting = await signUp({ storeName: 'Warung Menunggu Nama' });
    const again = await inject('POST', R, '', { name: 'Bu Lain', phone: newPhone(), storeName: 'Warung Menunggu Nama', marketId: market.id, goodsCategory: 'sembako', stall: 'E-6' });
    expect(again.statusCode).toBe(201);
    expect((await reject(waiting.id, 'Foto tidak jelas')).statusCode).toBe(204);
  });
});

describe('suggested store links', () => {
  const suggestions = async (id: string, cookie = cookies.admin!) => inject('GET', `${A}/${id}/slug-suggestions`, cookie);

  it('gives free links, best first: the name, then with market, stall and city, then numbered, never one that is taken', async () => {
    const first = await signUp({ storeName: 'Toko Saran Satu', stall: 'B-12' });
    let res = await suggestions(first.id);
    expect(res.statusCode, res.body).toBe(200);
    const items = res.json().items as string[];
    expect(items[0]).toBe('toko-saran-satu');
    expect(items).toContain('toko-saran-satu-pasar-wage');
    expect(items).toContain('toko-saran-satu-b-12');
    expect(items.length).toBeLessThanOrEqual(5);
    expect((await approve(first.id, 'toko-saran-satu')).statusCode).toBe(200);
    const second = await signUp({ storeName: 'Toko  Saran  Satu!', stall: 'B-13' });
    res = await suggestions(second.id);
    const next = res.json().items as string[];
    expect(next).not.toContain('toko-saran-satu');
    expect(next[0]).toBe('toko-saran-satu-pasar-wage');
  });

  it('never offers a reserved or invalid link, and takes a name with nothing usable in it', async () => {
    const odd = await signUp({ storeName: 'Cari' });
    const items = (await suggestions(odd.id)).json().items as string[];
    expect(items.length).toBeGreaterThan(0);
    expect(items).not.toContain('cari');
    expect(items.every((slug) => /^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug) && slug.length >= 3)).toBe(true);
  });

  it('is for the admin only, and an unknown application is 404', async () => {
    const one = await signUp({ storeName: 'Toko Saran Rahasia' });
    for (const who of ['owner', 'staff', 'buyer', 'nobody']) expect((await suggestions(one.id, cookies[who]!)).statusCode).toBe(403);
    expect((await suggestions(crypto.randomUUID())).statusCode).toBe(404);
  });
});

describe('cancelling a registration that never entered its WhatsApp code', () => {
  it('records the reason and the audit entry, and sends no message to the unverified number', async () => {
    const { id, phone } = await signUp({}, false);
    expect((await row(id)).status).toBe('menunggu_otp');
    const before = messagesTo(phone).length;
    expect((await cancel(id, 'Tidak pernah mengisi kode')).statusCode).toBe(204);
    expect(await row(id)).toMatchObject({ status: 'ditolak', rejectionReason: 'Tidak pernah mengisi kode', processedBy: adminId, storeId: null });
    expect(await auditOf(id)).toMatchObject([{
      action: 'pendaftaran.dibatalkan', actorUserId: adminId, actorRole: 'admin_platform', category: 'akun', result: 'berhasil', reason: 'Tidak pernah mengisi kode',
    }]);
    expect(messagesTo(phone)).toHaveLength(before);
  });

  it('is refused once the code was entered (that one is decided with approve or reject), and happens once', async () => {
    const verified = await signUp();
    const refused = await cancel(verified.id, 'Terlalu cepat');
    expect([refused.statusCode, refused.json().error.code]).toEqual([409, 'sudah_diverifikasi']);
    expect((await row(verified.id)).status).toBe('menunggu_verifikasi');
    const waiting = await signUp({}, false);
    expect((await cancel(waiting.id, 'Pertama')).statusCode).toBe(204);
    expect((await cancel(waiting.id, 'Kedua')).statusCode).toBe(409);
    expect((await row(waiting.id)).rejectionReason).toBe('Pertama');
  });

  it.each([
    ['without a session', '', 401],
    ['a store owner', 'owner', 403],
    ['a store employee', 'staff', 403],
    ['a buyer', 'buyer', 403],
  ])('%s cannot cancel', async (_label, who, status) => {
    const { id } = await signUp({}, false);
    const response = await cancel(id, 'Coba saja', who ? cookies[who]! : '');
    expect(response.statusCode).toBe(status);
    expect((await row(id)).status).toBe('menunggu_otp');
  });
});
