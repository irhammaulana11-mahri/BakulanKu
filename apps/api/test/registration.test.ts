/** T07: merchant registration — markets, sign up, resend code, verify the number, status. */
import { rm } from 'node:fs/promises';
import { Writable } from 'node:stream';
import { GOODS_CATEGORIES, OTP_MAX_ATTEMPTS, OTP_MAX_REQUESTS_PER_HOUR } from '@bakulanku/shared';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as s from '../../../packages/db/src/schema';
import { createStoreWithData } from '../../../packages/db/test/fixtures';
import { createTestDatabase, type TestDatabase } from '../../../packages/db/test/setup';
import { buildApp } from '../src/app';
import { createOtpService, type OtpDelivery } from '../src/otp';
import { createTestRedis } from './redis';
import { photoBody, tempStorage } from './stall-photo';

const WEB = 'https://bakulanku.test';
const R = '/v1/merchant-registrations';
let t: TestDatabase;
const r = createTestRedis();
let app: Awaited<ReturnType<typeof buildApp>>;
const clock = { now: new Date('2026-12-07T05:00:00Z') };
/** Every WhatsApp message the API handed over, never cleared: the log check at the end reads it. */
const outbox: OtpDelivery[] = [];
const phones: string[] = [];
let log = '';
let pasarWage: { id: string };
let pasarBaru: { id: string };

beforeAll(async () => {
  t = await createTestDatabase();
  const otp = createOtpService({
    redis: r.redis, secret: 'test-secret-that-is-long-enough-123456', keyPrefix: r.prefix,
    deliver: async (message) => { outbox.push(message); },
  });
  const logStream = new Writable({ write(chunk, _encoding, done) { log += chunk; done(); } });
  app = await buildApp({
    services: { db: t.app.db, otp, now: () => clock.now, proofs: (store = await tempStorage()).storage }, allowedOrigins: [WEB], logger: true, logStream,
  });
  await app.ready();
  pasarWage = (await t.owner.db.insert(s.markets)
    .values({ name: 'Pasar Wage', city: 'Purwokerto', referralCode: 'WAGE01' }).returning())[0]!;
  pasarBaru = (await t.owner.db.insert(s.markets).values({ name: 'Pasar Baru', city: 'Bandung' }).returning())[0]!;
});
afterAll(async () => {
  await app?.close();
  if (store) await rm(store.dir, { recursive: true, force: true });
  await t?.drop();
  await r.close();
});

let phoneSeq = 0;
const newPhone = () => {
  const phone = `08133${String(++phoneSeq).padStart(6, '0')}`;
  phones.push(phone);
  return phone;
};
const e164 = (local: string) => `+62${local.slice(1)}`;
// A fresh address per request: the per-IP limit has its own test.
let store: Awaited<ReturnType<typeof tempStorage>>;
let ipSeq = 0;
const nextIp = () => `10.7.${Math.floor(++ipSeq / 200)}.${(ipSeq % 200) + 1}`;

const post = (url: string, payload?: object, remoteAddress = nextIp()) =>
  app.inject({ method: 'POST', url, payload, headers: { origin: WEB }, remoteAddress });
const get = (url: string) => app.inject({ method: 'GET', url, remoteAddress: nextIp() });

const form = (overrides: Record<string, unknown> = {}) => ({
  name: 'Bu Yati', phone: newPhone(), storeName: 'Sembako Bu Yati', marketId: pasarWage.id, goodsCategory: 'sembako', stall: 'B-12',
  ...overrides,
});
async function register(body: Record<string, unknown> = form(), withPhoto = true) {
  const response = await post(R, body);
  // The photo of the stall comes first, then the code is asked for, as the sign-up screen does it.
  if (response.statusCode === 201 && withPhoto) {
    expect((await post(`${R}/${response.json().registrationId}/photo`, photoBody())).statusCode).toBe(204);
    expect((await post(`${R}/${response.json().registrationId}/otp`)).statusCode).toBe(200);
  }
  return { body, response, id: response.json().registrationId as string, phone: body.phone as string };
}
const messagesTo = (phone: string) => outbox.filter((m) => m.to === e164(phone));
const codeFor = (phone: string, kind: RegExp = /pendaftaran/i) =>
  messagesTo(phone).filter((m) => kind.test(m.text)).at(-1)!.text.match(/\b\d{6}\b/)![0];
const verify = (id: string, code: string) => post(`${R}/${id}/verify`, { code });
const resend = (id: string) => post(`${R}/${id}/otp`);
const status = (id: string) => get(`${R}/${id}`);
const row = async (id: string) =>
  (await t.owner.db.select().from(s.merchantRegistrations).where(eq(s.merchantRegistrations.id, id)))[0];
const rowsFor = (phone: string) =>
  t.owner.db.select().from(s.merchantRegistrations).where(eq(s.merchantRegistrations.phone, e164(phone)));
/** Lets the resend wait pass, as if 45 seconds went by. */
async function skipResendWait() {
  const keys = await r.redis.keys(`${r.prefix}pendaftaran:*:jeda`);
  if (keys.length > 0) await r.redis.del(...keys);
}
const wrong = (code: string) => String((Number(code) + 1) % 1_000_000).padStart(6, '0');

async function verified(body: Record<string, unknown> = form()) {
  const registration = await register(body);
  expect((await verify(registration.id, codeFor(registration.phone))).statusCode).toBe(200);
  return registration;
}

describe('markets', () => {
  it('lists every market by name, with only its name and city', async () => {
    const response = await get('/v1/markets');
    expect(response.statusCode).toBe(200);
    // Besides the two markets made here, migration 0056 seeds locations outside a market for Kraksaan.
    expect(response.json().items.filter((m: { city: string }) => m.city !== 'Kraksaan')).toEqual([
      { id: pasarBaru.id, name: 'Pasar Baru', city: 'Bandung' },
      { id: pasarWage.id, name: 'Pasar Wage', city: 'Purwokerto' },
    ]);
    expect(response.json().items.filter((m: { city: string }) => m.city === 'Kraksaan').map((m: { name: string }) => m.name).sort())
      .toEqual(['Pinggir jalan', 'Ruko atau kios']);
  });
});

describe('signing up', () => {
  it('goes from the form, through the WhatsApp code, to waiting for the admin', async () => {
    const body = form({ referralCode: 'WAGE01' });
    const { response, id, phone } = await register(body);
    expect(response.statusCode).toBe(201);
    expect(response.json()).toEqual({ registrationId: id });

    const sent = messagesTo(phone);
    expect(sent).toHaveLength(1);
    expect(sent[0]!.text).toMatch(/pendaftaran/i);
    expect((await status(id)).json()).toEqual({ status: 'menunggu_otp', storeName: 'Sembako Bu Yati', rejectionReason: null });

    const checked = await verify(id, codeFor(phone));
    expect(checked.statusCode).toBe(200);
    expect(checked.json()).toEqual({ status: 'menunggu_verifikasi', storeName: 'Sembako Bu Yati', rejectionReason: null });
    expect((await status(id)).json().status).toBe('menunggu_verifikasi');

    expect(await row(id)).toMatchObject({
      name: 'Bu Yati', phone: e164(phone), storeName: 'Sembako Bu Yati', marketId: pasarWage.id, goodsCategory: 'sembako',
      referralCode: 'WAGE01', status: 'menunggu_verifikasi', otpVerifiedAt: clock.now,
      processedBy: null, storeId: null,
    });
  });

  it('the referral code is optional', async () => {
    const { response, id } = await register(form({ marketId: pasarBaru.id, goodsCategory: 'sayur_buah' }));
    expect(response.statusCode).toBe(201);
    expect(await row(id)).toMatchObject({ referralCode: null, marketId: pasarBaru.id, goodsCategory: 'sayur_buah' });
  });

  it.each(GOODS_CATEGORIES)('accepts the kind of goods "%s"', async (goodsCategory) => {
    const { response, id } = await register(form({ goodsCategory }));
    expect(response.statusCode).toBe(201);
    expect(await row(id)).toMatchObject({ goodsCategory });
  });

  it.each([
    ['a missing field', { marketId: undefined }],
    ['a number that is not a mobile number', { phone: '123' }],
    ['an unknown kind of goods', { goodsCategory: 'elektronik' }],
    ['a one-letter name', { name: 'Y' }],
    ['a long referral code', { referralCode: 'X'.repeat(21) }],
    ['a field of its own', { status: 'disetujui' }],
  ])('refuses %s before sending anything', async (_label, overrides) => {
    const body = form(overrides);
    const response = await post(R, body);
    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('input_tidak_valid');
    expect(messagesTo(body.phone as string)).toEqual([]);
  });

  it('refuses a market that does not exist, and sends no code', async () => {
    const body = form({ marketId: crypto.randomUUID() });
    const response = await post(R, body);
    expect(response.statusCode).toBe(400);
    expect(response.json().error).toMatchObject({ code: 'pasar_tidak_ditemukan' });
    expect(messagesTo(body.phone as string)).toEqual([]);
    expect(await rowsFor(body.phone as string)).toEqual([]);
  });

  it('asks to wait when the same number signs up again too soon, without keeping a second registration', async () => {
    const first = await register();
    // The second sign-up is only a row until its code is asked for; it is the code that is limited per number.
    const again = await register(form({ phone: first.phone }), false);
    expect(again.response.statusCode).toBe(201);
    expect((await post(`${R}/${again.id}/photo`, photoBody())).statusCode).toBe(204);
    const tooSoon = await resend(again.id);
    expect(tooSoon.statusCode).toBe(429);
    expect(tooSoon.json().error).toMatchObject({ code: 'terlalu_sering' });
    expect(tooSoon.json().error.message).toMatch(/detik/);
    expect(Number(tooSoon.headers['retry-after'])).toBeGreaterThan(0);
    expect(messagesTo(first.phone)).toHaveLength(1);
  });

  it('sends no code at the first step, none before the photo is in, and one after it', async () => {
    const { id, phone } = await register(form(), false);
    expect(messagesTo(phone)).toHaveLength(0);
    const early = await resend(id);
    expect([early.statusCode, early.json().error.code]).toEqual([409, 'foto_belum_ada']);
    expect(messagesTo(phone)).toHaveLength(0);
    expect((await post(`${R}/${id}/photo`, photoBody())).statusCode).toBe(204);
    expect(messagesTo(phone)).toHaveLength(0);
    const sent = await resend(id);
    expect(sent.statusCode).toBe(200);
    expect(sent.json()).toEqual({ resendAfterSeconds: 45, expiresInSeconds: 300 });
    expect(messagesTo(phone)).toHaveLength(1);
  });

  it(`takes at most ${OTP_MAX_REQUESTS_PER_HOUR} sign-ups an hour from one address`, async () => {
    const address = '10.99.0.1';
    const codes: number[] = [];
    for (let i = 0; i <= OTP_MAX_REQUESTS_PER_HOUR; i++) codes.push((await post(R, form(), address)).statusCode);
    expect(codes.slice(0, -1)).toEqual(Array(OTP_MAX_REQUESTS_PER_HOUR).fill(201));
    expect(codes.at(-1)).toBe(429);
  });
});

describe('a number that already has a registration', () => {
  it('answers sign-up the same for a new number, a merchant, and a number waiting for the admin', async () => {
    const store = await createStoreWithData(t.owner.db, 'sudah-dagang', pasarWage.id);
    const waiting = await verified();
    const merchantPhone = `0${store.owner.phone.slice(3)}`;
    phones.push(merchantPhone);
    await skipResendWait();
    const answers = await Promise.all([newPhone(), merchantPhone, waiting.phone].map((phone) => register(form({ phone }))));
    expect(answers.map((a) => a.response.statusCode)).toEqual([201, 201, 201]);
    const shapes = answers.map((a) => ({ ...a.response.json(), registrationId: 'x' }));
    expect(shapes[1]).toEqual(shapes[0]);
    expect(shapes[2]).toEqual(shapes[0]);
  });

  it('is refused kindly once the code proves it is theirs, and the first registration stays', async () => {
    const first = await verified();
    await skipResendWait();
    const second = await register(form({ phone: first.phone, storeName: 'Toko Kedua' }));
    expect(second.response.statusCode).toBe(201);

    const refused = await verify(second.id, codeFor(first.phone));
    expect(refused.statusCode).toBe(409);
    expect(refused.json().error.code).toBe('pendaftaran_aktif');
    expect(refused.json().error.message).toMatch(/sudah punya pendaftaran/i);
    expect(await row(first.id)).toMatchObject({ status: 'menunggu_verifikasi', storeName: 'Sembako Bu Yati' });
    expect(await row(second.id)).toMatchObject({ status: 'menunggu_otp', otpVerifiedAt: null });
  });

  it('may sign up again after a rejection', async () => {
    const first = await verified();
    await t.owner.db.update(s.merchantRegistrations).set({ status: 'ditolak', rejectionReason: 'Foto lapak belum ada' })
      .where(eq(s.merchantRegistrations.id, first.id));
    await skipResendWait();
    await verified(form({ phone: first.phone }));
  });
});

describe('the code', () => {
  it('a wrong code is refused and says how many tries are left', async () => {
    const { id, phone } = await register();
    const response = await verify(id, wrong(codeFor(phone)));
    expect(response.statusCode).toBe(400);
    expect(response.json().error).toMatchObject({ code: 'kode_salah' });
    expect(response.json().error.message).toMatch(`${OTP_MAX_ATTEMPTS - 1} kali`);
    expect((await row(id))!.status).toBe('menunggu_otp');
  });

  it('a login code does not verify a registration', async () => {
    const { id, phone } = await register();
    expect((await post('/v1/auth/otp/request', { phone })).statusCode).toBe(200);
    const loginCode = codeFor(phone, /kode masuk/i);
    if (loginCode !== codeFor(phone)) {
      expect((await verify(id, loginCode)).statusCode).toBe(400);
      expect((await row(id))!.status).toBe('menunggu_otp');
    }
  });

  it('a registration never sent a code cannot be verified', async () => {
    const id = crypto.randomUUID();
    const phone = newPhone();
    await t.owner.db.insert(s.merchantRegistrations).values({
      id, name: 'Pak Darto', phone: e164(phone), storeName: 'Ikan Pak Darto', marketId: pasarWage.id, goodsCategory: 'daging_ikan',
      stall: 'C-1', stallPhotoType: 'image/jpeg',
    });
    const response = await verify(id, '123456');
    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('kode_tidak_berlaku');
  });

  it('can be sent again after the wait; the new code replaces the old one', async () => {
    const { id, phone } = await register();
    const first = codeFor(phone);
    const tooSoon = await resend(id);
    expect(tooSoon.statusCode).toBe(429);
    expect(Number(tooSoon.headers['retry-after'])).toBeGreaterThan(0);

    await skipResendWait();
    const again = await resend(id);
    expect(again.statusCode).toBe(200);
    expect(again.json()).toEqual({ resendAfterSeconds: 45, expiresInSeconds: 300 });
    expect(messagesTo(phone)).toHaveLength(2);
    const second = codeFor(phone);
    if (second !== first) expect((await verify(id, first)).statusCode).toBe(400);
    expect((await verify(id, second)).statusCode).toBe(200);
  });

  it('is not sent again once the number is verified', async () => {
    const { id, phone } = await verified();
    await skipResendWait();
    const response = await resend(id);
    expect(response.statusCode).toBe(409);
    expect(response.json().error.code).toBe('sudah_terverifikasi');
    expect(messagesTo(phone)).toHaveLength(1);
  });

  it('verifying again after a lost answer just tells the status', async () => {
    const { id } = await verified();
    const again = await verify(id, '000000');
    expect(again.statusCode).toBe(200);
    expect(again.json().status).toBe('menunggu_verifikasi');
  });
});

describe('a registration that does not exist', () => {
  it.each([
    ['status', (id: string) => status(id)],
    ['verify', (id: string) => verify(id, '123456')],
    ['resend', (id: string) => resend(id)],
  ])('%s answers 404', async (_label, call) => {
    const response = await call(crypto.randomUUID());
    expect(response.statusCode).toBe(404);
    expect(response.json().error.code).toBe('pendaftaran_tidak_ditemukan');
  });

  it('a malformed id is refused as input', async () => {
    expect((await get(`${R}/bukan-uuid`)).statusCode).toBe(400);
  });
});

describe('privacy', () => {
  it('the status shows nothing personal', async () => {
    const { id } = await register();
    expect(Object.keys((await status(id)).json()).sort()).toEqual(['rejectionReason', 'status', 'storeName']);
  });

  it('never writes a phone number or a code to the log', async () => {
    // The paths above all ran through this app's log; add the refusal paths once more to be sure.
    const first = await verified();
    await skipResendWait();
    const second = await register(form({ phone: first.phone }));
    expect((await verify(second.id, wrong(codeFor(first.phone)))).statusCode).toBe(400);
    expect((await verify(second.id, codeFor(first.phone))).statusCode).toBe(409);

    expect(log).toContain('"statusCode":409');
    const codes = outbox.flatMap((m) => m.text.match(/\b\d{6}\b/g) ?? []);
    expect(codes.length).toBeGreaterThan(5);
    // Durations and timestamps are long runs of digits that can spell a phone number or a code by chance.
    const written = log.replace(/"(time|pid|responseTime)":[\d.]+/g, '');
    for (const phone of phones) {
      for (const form of [phone, phone.slice(1), e164(phone).slice(1)]) expect(written).not.toContain(form);
    }
    // Standalone six digits only: the same digits inside a timestamp are not a code.
    for (const code of codes) expect(written).not.toMatch(new RegExp(`(?<!\\d)${code}(?!\\d)`));
  });
});

describe('a market that is not listed', () => {
  // `marketId: undefined` is left out of the JSON, so the body names no listed market.
  const custom = (overrides: Record<string, unknown> = {}) =>
    form({ marketId: undefined, customMarketName: 'Pasar Legi', customMarketCity: 'Solo', ...overrides });
  const marketCount = async () => (await t.owner.db.select().from(s.markets)).length;

  it('keeps the name and city as a proposal, without making a market yet', async () => {
    const before = await marketCount();
    const { response, id, phone } = await register(custom({ customMarketName: '  Pasar Legi ', customMarketCity: ' Solo ' }));
    expect(response.statusCode).toBe(201);
    expect(await row(id)).toMatchObject({
      marketId: null, proposedMarketName: 'Pasar Legi', proposedMarketCity: 'Solo', status: 'menunggu_otp',
    });
    expect(await marketCount()).toBe(before);
    expect(messagesTo(phone)).toHaveLength(1);
  });

  it('an admin number gets its code like any number, and is told only after the code that it cannot be a store', async () => {
    const phone = newPhone();
    await t.owner.db.insert(s.users).values({ name: 'Admin Uji', phone: e164(phone), isPlatformAdmin: true });
    const { id, response } = await register(form({ phone }));
    // Sign-up and the code are answered as for any number: nobody can find out who is an admin without holding the number.
    expect(response.statusCode).toBe(201);
    expect(messagesTo(phone)).toHaveLength(1);
    const refused = await verify(id, codeFor(phone));
    expect([refused.statusCode, refused.json().error.code]).toEqual([409, 'nomor_admin']);
    expect(refused.json().error.message).toMatch(/admin platform/);
    expect((await row(id))!.status).toBe('menunggu_otp');
  });

  it('goes through the code to waiting for the admin, like any other sign-up', async () => {
    const registration = await verified(custom());
    expect((await status(registration.id)).json().status).toBe('menunggu_verifikasi');
  });

  it('a listed market keeps no proposal', async () => {
    const { id } = await register(form());
    expect(await row(id)).toMatchObject({ marketId: pasarWage.id, proposedMarketName: null, proposedMarketCity: null });
  });

  it.each<[string, Record<string, unknown>]>([
    ['a listed market and a proposal together', { marketId: 'LISTED' }],
    ['a name without a city', { customMarketCity: undefined }],
    ['a city without a name', { customMarketName: undefined }],
    ['a one-letter name', { customMarketName: 'P' }],
    ['a name of only spaces', { customMarketName: '    ' }],
    ['a name longer than 80 characters', { customMarketName: 'P'.repeat(81) }],
    ['a one-letter city', { customMarketCity: 'S' }],
  ])('refuses %s before sending anything', async (_label, overrides) => {
    const body = custom(overrides.marketId === 'LISTED' ? { ...overrides, marketId: pasarWage.id } : overrides);
    const before = await marketCount();
    const response = await post(R, body);
    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('input_tidak_valid');
    expect(messagesTo(body.phone as string)).toEqual([]);
    expect(await rowsFor(body.phone as string)).toEqual([]);
    expect(await marketCount()).toBe(before);
  });
});

describe('the photo of the stall', () => {
  const photo = (id: string, payload: object = photoBody()) => post(`${R}/${id}/photo`, payload);

  it('is needed before the code counts: the code is not spent without it', async () => {
    const { id, phone } = await register(form(), false);
    // The code is not even sent without the photo; a guessed one is refused for the same reason, before it is looked at.
    const early = await verify(id, '123456');
    expect([early.statusCode, early.json().error.code]).toEqual([409, 'foto_belum_ada']);
    expect((await resend(id)).json().error.code).toBe('foto_belum_ada');
    expect((await row(id))!.status).toBe('menunggu_otp');
    expect((await photo(id)).statusCode).toBe(204);
    expect((await resend(id)).statusCode).toBe(200);
    expect((await verify(id, codeFor(phone))).statusCode).toBe(200);
  });

  it('may be replaced before the code, and is then closed', async () => {
    const { id, phone } = await register(form(), false);
    expect((await photo(id)).statusCode).toBe(204);
    expect((await photo(id, photoBody(Buffer.concat([Buffer.from('RIFF'), Buffer.from([0, 0, 0, 0]), Buffer.from('WEBP'), Buffer.alloc(200)]), 'image/webp'))).statusCode).toBe(204);
    expect((await row(id))!.stallPhotoType).toBe('image/webp');
    expect((await resend(id)).statusCode).toBe(200);
    expect((await verify(id, codeFor(phone))).statusCode).toBe(200);
    const late = await photo(id);
    expect([late.statusCode, late.json().error.code]).toEqual([409, 'sudah_terverifikasi']);
  });

  it('must be a real picture: not a PDF, not text that says it is a picture, not too big', async () => {
    const { id } = await register(form(), false);
    const pdf = Buffer.concat([Buffer.from('%PDF-1.4 '), Buffer.alloc(300)]);
    expect((await photo(id, photoBody(pdf, 'image/jpeg'))).statusCode).toBe(400);
    expect((await photo(id, photoBody(Buffer.from('bukan foto '.repeat(40))))).statusCode).toBe(400);
    expect((await photo(id, photoBody(Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(5 * 1024 * 1024)])))).statusCode).toBe(400);
    expect((await row(id))!.stallPhotoType).toBeNull();
  });

  it('cannot be put on another registration, and keeps the point and the stall as given', async () => {
    expect((await photo(crypto.randomUUID())).statusCode).toBe(404);
    const { id } = await register(form({ stall: ' Los 12 ', location: { latitude: -7.4297, longitude: 109.2475 } }), false);
    expect(await row(id)).toMatchObject({ stall: 'Los 12', latitude: '-7.429700', longitude: '109.247500' });
    expect((await row(id))!.deviceTrace).toMatch(/^[0-9a-f]{32}$/);
  });
});
