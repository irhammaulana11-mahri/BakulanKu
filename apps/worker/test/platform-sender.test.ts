/** The platform sender follows the gateway chosen on the admin page; `.env`'s sender is the fallback. Real database, stub WAZAP. */
import { generateKeyPairSync } from 'node:crypto';
import { sealSecret } from '@bakulanku/db';
import { StarSenderError, WazapError, type WhatsAppSender } from '@bakulanku/wa';
import { sql } from 'drizzle-orm';
import { UnrecoverableError } from 'bullmq';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { handleWaTest, WA_GATEWAY_TEST_TEXT } from '../src/jobs/wa-test';
import { createPlatformSender, gatewayKeyContext } from '../src/platform-sender';
import { createStoreSenders } from '../src/store-sender';
import * as s from '../../../packages/db/src/schema';
import { createTestDatabase, type TestDatabase } from '../../../packages/db/test/setup';

const keys = generateKeyPairSync('rsa', { modulusLength: 2048, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const KEY = 'wz_live_kunci-gateway-rahasia-999';
const URL_ = 'https://wazap.example/api/v1';
let t: TestDatabase;

beforeAll(async () => { t = await createTestDatabase(); });
afterAll(async () => t?.drop());

const fake = (provider: string, behaviour: () => Promise<unknown> = async () => ({ messageId: provider })) => {
  const sendText = vi.fn(behaviour);
  return { provider, sendText } as unknown as WhatsAppSender & { sendText: ReturnType<typeof vi.fn> };
};
const built: { baseUrl: string; apiKey: string; sessionId: string; timeoutMs: number }[] = [];
let wazapSend = fake('wazap');
let starSend = fake('starsender');
const builtStar: { baseUrl: string; apiKey: string; timeoutMs: number; fetch: typeof fetch }[] = [];
const GUARDED = (async () => new Response('{}')) as unknown as typeof fetch;
const make = (options: { privateKeys?: Record<number, string>; outbox?: boolean; log?: (line: string) => void; clock?: () => number } = {}) => {
  const fallback = fake('env');
  const outbox = fake('outbox');
  const platform = createPlatformSender({
    db: t.worker.db, privateKeys: options.privateKeys ?? { 1: keys.privateKey }, fallback, cacheMs: 5000, now: options.clock,
    outbox: options.outbox === false ? undefined : () => outbox, log: options.log ?? (() => {}),
    buildWazap: (o) => { built.push(o); return wazapSend; },
    buildStarSender: (o) => { builtStar.push(o); return starSend; }, guardedFetch: GUARDED,
  });
  return { platform, fallback, outbox };
};
const save = async (values: Partial<typeof s.waGateways.$inferInsert> = {}) => {
  await t.owner.db.delete(s.waGateways);
  await t.owner.db.insert(s.waGateways).values({
    provider: 'wazap', baseUrl: URL_, sessionId: 'sesi-1', timeoutMs: 8000, keyVersion: 1,
    sealedKey: sealSecret(KEY, keys.publicKey, gatewayKeyContext('wazap', 1)), ...values,
  });
};
const status = async () => (await t.owner.db.select().from(s.waGateways))[0]!;
const pass = async () => { await t.owner.db.execute(sql`update gateway_wa set status = 'terhubung', aktif = true`); };
const message = { to: '+6281234562210', text: 'Kode Anda 123456' };

describe('which sender sends', () => {
  it('is the server\'s own (.env) sender while no gateway is active', async () => {
    await t.owner.db.delete(s.waGateways);
    const { platform, fallback } = make();
    await platform.sender.sendText(message);
    expect(fallback.sendText).toHaveBeenCalledTimes(1);
    await save();
    const second = make();
    await second.platform.sender.sendText(message);
    expect(second.fallback.sendText).toHaveBeenCalledTimes(1);
  });

  it('is the active WAZAP gateway, opened with the sealed key, address, session and timeout from the database', async () => {
    await save();
    await pass();
    built.length = 0;
    wazapSend = fake('wazap');
    const { platform, fallback } = make();
    await platform.sender.sendText({ ...message, idempotencyKey: 'k1' });
    expect(built).toEqual([{ baseUrl: URL_, apiKey: KEY, sessionId: 'sesi-1', timeoutMs: 8000, fetch: GUARDED }]);
    expect(wazapSend.sendText).toHaveBeenCalledWith({ ...message, idempotencyKey: 'k1' });
    expect(fallback.sendText).not.toHaveBeenCalled();
  });

  it('notices a change on the page after the cache time, without a restart', async () => {
    await save();
    await pass();
    let time = 1_000_000;
    const { platform, fallback } = make({ clock: () => time });
    wazapSend = fake('wazap');
    await platform.sender.sendText(message);
    expect(wazapSend.sendText).toHaveBeenCalledTimes(1);
    await t.owner.db.execute(sql`update gateway_wa set aktif = false`);
    await platform.sender.sendText(message);
    expect(wazapSend.sendText).toHaveBeenCalledTimes(2);
    time += 6000;
    await platform.sender.sendText(message);
    expect(fallback.sendText).toHaveBeenCalledTimes(1);
  });

  it('falls back and logs once, without any key, when the key cannot be opened on this server', async () => {
    await save();
    await pass();
    const log = vi.fn();
    const { platform, fallback } = make({ privateKeys: {}, log, clock: () => 1 });
    await platform.sender.sendText(message);
    await platform.sender.sendText(message);
    expect(fallback.sendText).toHaveBeenCalledTimes(2);
    expect(log).toHaveBeenCalledTimes(1);
    expect(log.mock.calls[0]![0]).toContain('No private key for sealing version 1');
    expect(JSON.stringify(log.mock.calls)).not.toContain(KEY);
  });

  it('falls back when the sealed value belongs to another gateway', async () => {
    await save({ sealedKey: sealSecret(KEY, keys.publicKey, gatewayKeyContext('lain', 1)) });
    await pass();
    const { platform, fallback } = make();
    await platform.sender.sendText(message);
    expect(fallback.sendText).toHaveBeenCalledTimes(1);
  });

  it('uses outbox in development and ignores it where it is not allowed', async () => {
    await t.owner.db.delete(s.waGateways);
    await t.owner.db.insert(s.waGateways).values({ provider: 'outbox', active: true });
    const dev = make();
    await dev.platform.sender.sendText(message);
    expect(dev.outbox.sendText).toHaveBeenCalledTimes(1);
    const production = make({ outbox: false });
    await production.platform.sender.sendText(message);
    expect(production.fallback.sendText).toHaveBeenCalledTimes(1);
  });
});

describe('the address stores\' own sessions go to', () => {
  it('is the active WAZAP gateway\'s, else the one from .env', async () => {
    await save();
    await pass();
    const { platform } = make();
    expect(await platform.wazap({ baseUrl: 'https://env.example', timeoutMs: 1 })).toEqual({ baseUrl: URL_, timeoutMs: 8000 });
    await t.owner.db.delete(s.waGateways);
    const none = make();
    expect(await none.platform.wazap({ baseUrl: 'https://env.example', timeoutMs: 1 })).toEqual({ baseUrl: 'https://env.example', timeoutMs: 1 });
    expect(await none.platform.wazap(undefined)).toBeUndefined();
    // Still works as a function for the store senders.
    const stores = createStoreSenders({ db: t.worker.db, privateKeys: {}, wazap: () => none.platform.wazap(undefined) });
    expect(stores).toBeDefined();
  });
});

describe('testing a gateway from the admin page', () => {
  const job = { gateway: 'wazap', to: '+6281977700001' };

  it('sends one message to the admin\'s number with the saved settings and records "terhubung"', async () => {
    await save();
    wazapSend = fake('wazap');
    const { platform } = make();
    expect(await handleWaTest(job, undefined as never, platform)).toBe('terhubung');
    expect(wazapSend.sendText).toHaveBeenCalledWith({ to: job.to, text: WA_GATEWAY_TEST_TEXT });
    expect(await status()).toMatchObject({ status: 'terhubung', active: false });
  });

  it('records "gagal" when WAZAP refuses it, and switches an active gateway off', async () => {
    await save();
    await pass();
    wazapSend = fake('wazap', async () => { throw new WazapError('WAZAP refused the message', { status: 401, code: 'INVALID_KEY' }); });
    const { platform } = make();
    expect(await handleWaTest(job, undefined as never, platform)).toBe('gagal');
    expect(await status()).toMatchObject({ status: 'gagal', active: false });
  });

  it('leaves the status alone when the fault is ours (no private key), and when the settings changed meanwhile', async () => {
    await save();
    const blind = make({ privateKeys: {} });
    await expect(handleWaTest(job, undefined as never, blind.platform)).rejects.toThrow(/No private key/);
    expect(await status()).toMatchObject({ status: 'belum_diuji' });

    wazapSend = fake('wazap', async () => {
      await t.owner.db.execute(sql`update gateway_wa set session_id = 'sesi-baru'`);
      return { messageId: 'x' };
    });
    expect(await handleWaTest(job, undefined as never, make().platform)).toBe('terhubung');
    expect(await status()).toMatchObject({ status: 'belum_diuji', sessionId: 'sesi-baru' });
  });

  it('does nothing for a gateway that is not saved, and refuses a malformed job', async () => {
    await t.owner.db.delete(s.waGateways);
    expect(await handleWaTest(job, undefined as never, make().platform)).toBe('tidak_ada');
    await expect(handleWaTest({ gateway: 'telegram', to: job.to }, undefined as never, make().platform)).rejects.toThrow(UnrecoverableError);
  });
});

describe('StarSender as the platform gateway', () => {
  const saveStar = async (values: Partial<typeof s.waGateways.$inferInsert> = {}) => {
    await t.owner.db.delete(s.waGateways);
    await t.owner.db.insert(s.waGateways).values({
      provider: 'starsender', baseUrl: 'https://api.starsender.online/api', timeoutMs: 9000, keyVersion: 1,
      sealedKey: sealSecret(KEY, keys.publicKey, gatewayKeyContext('starsender', 1)), ...values,
    });
  };

  it('is opened with the sealed key, its address and time limit, and goes through the guarded fetch', async () => {
    await saveStar();
    await pass();
    starSend = fake('starsender');
    builtStar.length = 0;
    const { platform, fallback } = make();
    await platform.sender.sendText(message);
    expect(builtStar).toEqual([{ baseUrl: 'https://api.starsender.online/api', apiKey: KEY, timeoutMs: 9000, fetch: GUARDED }]);
    expect(starSend.sendText).toHaveBeenCalledWith(message);
    expect(fallback.sendText).not.toHaveBeenCalled();
  });

  it('gives stores no WAZAP address, so their own Wazap sessions fall back to .env\'s', async () => {
    await saveStar();
    await pass();
    expect(await make().platform.wazap({ baseUrl: 'https://env.example', timeoutMs: 1 })).toEqual({ baseUrl: 'https://env.example', timeoutMs: 1 });
  });

  it('falls back when its sealed value belongs to another gateway, and says so once without the key', async () => {
    await saveStar({ sealedKey: sealSecret(KEY, keys.publicKey, gatewayKeyContext('wazap', 1)) });
    await pass();
    const lines: string[] = [];
    const { platform, fallback } = make({ log: (line) => lines.push(line) });
    await platform.sender.sendText(message);
    await platform.sender.sendText(message);
    expect(fallback.sendText).toHaveBeenCalledTimes(2);
    expect(lines).toHaveLength(1);
    expect(lines[0]).not.toContain(KEY);
  });

  it('is tested by one message to the admin\'s number: connected when taken, failed (and off) when the key is refused', async () => {
    const job = { gateway: 'starsender', to: '+6281977700001' };
    await saveStar();
    starSend = fake('starsender');
    expect(await handleWaTest(job, undefined as never, make().platform)).toBe('terhubung');
    expect(starSend.sendText).toHaveBeenCalledWith({ to: job.to, text: WA_GATEWAY_TEST_TEXT });
    expect(await status()).toMatchObject({ status: 'terhubung', active: false });

    await pass();
    starSend = fake('starsender', async () => { throw new StarSenderError('StarSender refused the message', { status: 401, code: 'HTTP_401' }); });
    expect(await handleWaTest(job, undefined as never, make().platform)).toBe('gagal');
    expect(await status()).toMatchObject({ status: 'gagal', active: false });
  });

  it('leaves the status alone when the fault is ours (no private key)', async () => {
    await saveStar();
    await expect(handleWaTest({ gateway: 'starsender', to: '+6281977700001' }, undefined as never, make({ privateKeys: {} }).platform)).rejects.toThrow(/No private key/);
    expect(await status()).toMatchObject({ status: 'belum_diuji' });
  });
});

describe('Fonnte and WatZap as the platform gateway', () => {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const spy = (async (url: string, init: RequestInit) => {
    calls.push({ url: String(url), init });
    return new Response(JSON.stringify(String(url).includes('watzap') ? { status: '200' } : { status: true, id: ['9001'] }));
  }) as unknown as typeof fetch;
  const withSpy = () => createPlatformSender({
    db: t.worker.db, privateKeys: { 1: keys.privateKey }, fallback: fake('env'), cacheMs: 0, log: () => {}, guardedFetch: spy,
  });
  const save = async (values: Partial<typeof s.waGateways.$inferInsert> & { provider: 'fonnte' | 'watzap' }) => {
    await t.owner.db.delete(s.waGateways);
    await t.owner.db.insert(s.waGateways).values({
      baseUrl: values.provider === 'fonnte' ? 'https://api.fonnte.com' : 'https://api.watzap.id/v1', timeoutMs: 9000, keyVersion: 1,
      sealedKey: sealSecret(KEY, keys.publicKey, gatewayKeyContext(values.provider, 1)), ...values,
    });
    await pass();
  };

  it('sends through Fonnte with the token as the header, over the guarded fetch', async () => {
    calls.length = 0;
    await save({ provider: 'fonnte' });
    await expect(withSpy().sender.sendText(message)).resolves.toEqual({ messageId: '9001' });
    expect(calls[0]!.url).toBe('https://api.fonnte.com/send');
    expect((calls[0]!.init.headers as Record<string, string>).authorization).toBe(KEY);
  });

  it('sends through WatZap with the number key from the session column and the account key in the body', async () => {
    calls.length = 0;
    await save({ provider: 'watzap', sessionId: 'NUMBERKEY1' });
    await withSpy().sender.sendText(message);
    expect(calls[0]!.url).toBe('https://api.watzap.id/v1/send_message');
    expect(JSON.parse(String(calls[0]!.init.body))).toMatchObject({ api_key: KEY, number_key: 'NUMBERKEY1', phone_no: '6281234562210' });
  });
});
