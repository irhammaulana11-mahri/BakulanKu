/** W-07d 3c-3: a store's own WhatsApp session sends its messages once tested; the test runs in the worker. Real database, stub WAZAP. */
import { generateKeyPairSync } from 'node:crypto';
import { sealSecret } from '@bakulanku/db';
import { UnrecoverableError } from 'bullmq';
import { WazapError, type WhatsAppSender } from '@bakulanku/wa';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import * as s from '../../../packages/db/src/schema';
import { createStoreWithData } from '../../../packages/db/test/fixtures';
import { createTestDatabase, type TestDatabase } from '../../../packages/db/test/setup';
import { handleNotification } from '../src/jobs/notification';
import { handleWaTest, WA_TEST_TEXT } from '../src/jobs/wa-test';
import { createStoreSenders, StoreSenderConfigurationError } from '../src/store-sender';

const keys = generateKeyPairSync('rsa', { modulusLength: 2048, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const KEY = 'wz_live_kunci-lapak-rahasia-777';
const PLATFORM_URL = 'https://wazap.example/api/v1';
let t: TestDatabase;
let market: string;
let n = 0;

beforeAll(async () => {
  t = await createTestDatabase();
  market = (await t.owner.db.insert(s.markets).values({ name: 'Pasar', city: 'Kota' }).returning())[0]!.id;
});
afterAll(async () => t?.drop());

const platform = () => ({ provider: 'outbox', sendText: vi.fn().mockResolvedValue({ messageId: 'platform' }) }) as unknown as WhatsAppSender & { sendText: ReturnType<typeof vi.fn> };
const own = (behaviour: () => Promise<unknown> = async () => ({ messageId: 'own' })) => {
  const sendText = vi.fn(behaviour);
  const built: { baseUrl: string; apiKey: string; sessionId: string }[] = [];
  return { sendText, built, buildSender: (options: { baseUrl: string; apiKey: string; sessionId: string }) => { built.push(options); return { provider: 'wazap', sendText } as unknown as WhatsAppSender; } };
};
const senders = (stub: ReturnType<typeof own>, privateKeys: Record<number, string> = { 1: keys.privateKey }) =>
  createStoreSenders({ db: t.worker.db, privateKeys, wazap: { baseUrl: PLATFORM_URL, timeoutMs: 1000 }, buildSender: stub.buildSender });
const store = async (status: 'belum_diuji' | 'terhubung' | 'gagal' | 'none', options: { version?: number; keyOf?: string } = {}) => {
  const a = await createStoreWithData(t.owner.db, `wa-worker-${++n}`, market);
  if (status !== 'none') {
    const version = options.version ?? 1;
    await t.owner.db.insert(s.storeWaSettings).values({
      storeId: a.storeId, sessionId: 'sesi-lapak', sealedKey: sealSecret(KEY, keys.publicKey, { storeId: options.keyOf ?? a.storeId, version }), keyVersion: version,
    });
    // The owner's role writes the status directly here; the API role cannot.
    if (status !== 'belum_diuji') await t.owner.db.update(s.storeWaSettings).set({ status }).where(eq(s.storeWaSettings.storeId, a.storeId));
  }
  return a;
};
const statusOf = async (storeId: string) => (await t.owner.db.select().from(s.storeWaSettings).where(eq(s.storeWaSettings.storeId, storeId)))[0]?.status;
const message = (storeId?: string) => ({ to: '081234562210', text: 'Pesanan siap diambil', ...(storeId && { storeId }) });

describe('a message that belongs to a store', () => {
  it('goes through the store\'s own session once it is connected, to the platform\'s WAZAP address with the store\'s own key', async () => {
    const a = await store('terhubung');
    const platformSender = platform();
    const stub = own();
    await handleNotification(message(a.storeId), platformSender, 'kunci-1', senders(stub));
    expect(stub.built).toEqual([{ baseUrl: PLATFORM_URL, apiKey: KEY, sessionId: 'sesi-lapak', timeoutMs: 1000 }]);
    expect(stub.sendText).toHaveBeenCalledWith({ to: '+6281234562210', text: 'Pesanan siap diambil', idempotencyKey: 'kunci-1' });
    expect(platformSender.sendText).not.toHaveBeenCalled();
  });

  it.each(['none', 'belum_diuji', 'gagal'] as const)('goes through the platform\'s session when the store has %s, without opening any key', async (status) => {
    const a = await store(status);
    const platformSender = platform();
    const stub = own();
    // No private key at all: nothing may need one.
    await handleNotification(message(a.storeId), platformSender, undefined, senders(stub, {}));
    expect(platformSender.sendText).toHaveBeenCalledTimes(1);
    expect(stub.built).toEqual([]);
  });

  it('goes through the platform\'s session when it names no store (OTP, reminders, admin notices)', async () => {
    const platformSender = platform();
    await handleNotification(message(), platformSender, undefined, senders(own()));
    expect(platformSender.sendText).toHaveBeenCalledTimes(1);
  });

  it('marks the session as failed when WAZAP refuses its key for good, and does not hand the message to the platform', async () => {
    const a = await store('terhubung');
    const platformSender = platform();
    const stub = own(async () => { throw new WazapError('WAZAP refused the message', { status: 401, code: 'INVALID_API_KEY' }); });
    await expect(handleNotification(message(a.storeId), platformSender, undefined, senders(stub))).rejects.toThrow(/WAZAP refused/);
    expect(await statusOf(a.storeId)).toBe('gagal');
    expect(platformSender.sendText).not.toHaveBeenCalled();
    // From the next message on the store is not connected, so the platform's session carries it (the owner is told in the app).
    await handleNotification(message(a.storeId), platformSender, undefined, senders(own()));
    expect(platformSender.sendText).toHaveBeenCalledTimes(1);
  });

  it.each([[400, 'INVALID_NUMBER'], [422, 'INVALID_MESSAGE']])('keeps the store connected when WAZAP refuses one message with %i (a buyer\'s number, not the key)', async (status, code) => {
    const a = await store('terhubung');
    const stub = own(async () => { throw new WazapError('WAZAP refused the message', { status, code }); });
    await expect(handleNotification(message(a.storeId), platform(), undefined, senders(stub))).rejects.toThrow(/WAZAP refused/);
    expect(await statusOf(a.storeId)).toBe('terhubung');
  });

  it.each([401, 403])('marks the session failed when WAZAP answers %i (the key or session is refused)', async (status) => {
    const a = await store('terhubung');
    const stub = own(async () => { throw new WazapError('WAZAP refused the message', { status, code: 'FORBIDDEN' }); });
    await expect(handleNotification(message(a.storeId), platform(), undefined, senders(stub))).rejects.toThrow();
    expect(await statusOf(a.storeId)).toBe('gagal');
  });

  it('keeps the status when the failure may pass (WAZAP busy or unreachable)', async () => {
    const a = await store('terhubung');
    const stub = own(async () => { throw new WazapError('WAZAP did not answer in time', { code: 'TIMEOUT' }); });
    await expect(handleNotification(message(a.storeId), platform(), undefined, senders(stub))).rejects.toThrow(/did not answer/);
    expect(await statusOf(a.storeId)).toBe('terhubung');
  });

  it('fails as a server fault, naming no key, when there is no private key for its version', async () => {
    const a = await store('terhubung', { version: 3 });
    const error = await handleNotification(message(a.storeId), platform(), undefined, senders(own())).catch((e: Error) => e);
    // Retrying cannot help: the job stops at once, and the message names the fault but not the key.
    expect(error).toBeInstanceOf(UnrecoverableError);
    expect(String((error as Error).message)).toContain('StoreSenderConfigurationError');
    expect(String((error as Error).message)).not.toContain(KEY);
    expect(await statusOf(a.storeId)).toBe('terhubung');
  });

  it('fails as a server fault when the sealed value was made for another store, and does not mark the store', async () => {
    const other = await store('none');
    const a = await store('terhubung', { keyOf: other.storeId });
    const error = await handleNotification(message(a.storeId), platform(), undefined, senders(own())).catch((e: Error) => e);
    expect(error).toBeInstanceOf(UnrecoverableError);
    expect(await statusOf(a.storeId)).toBe('terhubung');
  });

  it('refuses a store id that is not a UUID before reading anything', async () => {
    await expect(handleNotification({ ...message(), storeId: "x'; drop table toko; --" }, platform(), undefined, senders(own()))).rejects.toThrow(/Invalid/);
  });
});

describe('the test message', () => {
  it('goes to the given number through the store\'s session, and the store becomes connected', async () => {
    const a = await store('belum_diuji');
    const stub = own();
    expect(await handleWaTest({ storeId: a.storeId, to: a.owner.phone }, senders(stub))).toBe('terhubung');
    expect(stub.sendText).toHaveBeenCalledWith({ to: a.owner.phone, text: WA_TEST_TEXT });
    expect(await statusOf(a.storeId)).toBe('terhubung');
  });

  it('marks the store failed when WAZAP refuses', async () => {
    const a = await store('belum_diuji');
    const stub = own(async () => { throw new WazapError('WAZAP refused the message', { status: 409, code: 'SESSION_NOT_CONNECTED' }); });
    expect(await handleWaTest({ storeId: a.storeId, to: a.owner.phone }, senders(stub))).toBe('gagal');
    expect(await statusOf(a.storeId)).toBe('gagal');
  });

  it('leaves the status alone on a fault of ours, and says so', async () => {
    const a = await store('belum_diuji', { version: 9 });
    await expect(handleWaTest({ storeId: a.storeId, to: a.owner.phone }, senders(own()))).rejects.toBeInstanceOf(StoreSenderConfigurationError);
    expect(await statusOf(a.storeId)).toBe('belum_diuji');
  });

  it('does not overwrite settings the owner changed while the test was running', async () => {
    const a = await store('belum_diuji');
    const stub = own(async () => {
      // The owner replaces the key mid-test.
      await t.owner.db.update(s.storeWaSettings).set({ sealedKey: sealSecret('kunci-baru-123', keys.publicKey, { storeId: a.storeId, version: 1 }), updatedAt: new Date(Date.now() + 5000) })
        .where(eq(s.storeWaSettings.storeId, a.storeId));
      return { messageId: 'x' };
    });
    await handleWaTest({ storeId: a.storeId, to: a.owner.phone }, senders(stub));
    expect(await statusOf(a.storeId)).toBe('belum_diuji');
  });

  it('does nothing for a store that released its session', async () => {
    const a = await store('none');
    expect(await handleWaTest({ storeId: a.storeId, to: a.owner.phone }, senders(own()))).toBe('tidak_ada');
  });

  it('refuses bad job data', async () => {
    await expect(handleWaTest({ storeId: 'x', to: '081' }, senders(own()))).rejects.toThrow(/Invalid/);
  });
});
