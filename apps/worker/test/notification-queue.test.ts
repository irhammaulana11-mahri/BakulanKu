import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { NOTIFICATION_JOB_OPTIONS, NOTIFICATION_POLICY, NOTIFICATION_QUEUE, notificationBackoffMs, notificationJobOptions } from '@bakulanku/shared';
import { type TextMessage, WazapError, type WhatsAppSender } from '@bakulanku/wa';
import { Queue, QueueEvents, type Worker } from 'bullmq';
import { Redis } from 'ioredis';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createNotificationWorker, isGatewayFault, type NotificationWorkerOptions } from '../src/jobs/notification';

const envFile = path.resolve(import.meta.dirname, '../../../.env');
if (existsSync(envFile)) process.loadEnvFile(envFile);

const PHONE = '+6281234562210';
const TEXT = 'Kode masuk BakulanKu: 482910';
// Retries keep the real attempt count; only the wait between them is shortened.
const FAST = { ...NOTIFICATION_JOB_OPTIONS, backoff: { type: 'fixed', delay: 20 } };

const connection = new Redis(process.env.TEST_REDIS_URL ?? 'redis://localhost:6379', { maxRetriesPerRequest: null });
const prefix = `test:${randomBytes(6).toString('hex')}`;
const queue = new Queue(NOTIFICATION_QUEUE, { connection, prefix });
const events = new QueueEvents(NOTIFICATION_QUEUE, { connection: connection.duplicate(), prefix });
let worker: Worker | undefined;
let logs: string[] = [];

beforeAll(() => events.waitUntilReady());
afterEach(async () => { await worker?.close(); worker = undefined; logs = []; });
afterAll(async () => {
  await queue.close();
  await events.close();
  const keys = await connection.keys(`${prefix}:*`);
  if (keys.length > 0) await connection.del(...keys);
  await connection.quit();
});

function start(sendText: (message: TextMessage & { idempotencyKey?: string }) => Promise<{ messageId: string }>, report?: NotificationWorkerOptions['report']) {
  const sender: WhatsAppSender = { provider: 'wazap', sendText };
  worker = createNotificationWorker({ connection, sender, prefix, log: (line) => logs.push(line), report });
}

function expectSafeLogs() {
  const all = logs.join('\n');
  for (const secret of [PHONE, PHONE.slice(1), '81234562210', TEXT, '482910']) expect(all).not.toContain(secret);
}

describe('notification job options', () => {
  it('retry three times with backoff and leave Redis soon', () => {
    expect(NOTIFICATION_JOB_OPTIONS).toMatchObject({
      attempts: 3, backoff: { type: 'exponential' }, removeOnComplete: true, removeOnFail: { age: 600 },
    });
  });
});

describe('how long a message is tried', () => {
  it('keeps a security notice for a quarter of an hour, and the tries last that long', () => {
    expect(NOTIFICATION_POLICY.keamanan.ttlSeconds).toBe(15 * 60);
    const covered = Array.from({ length: NOTIFICATION_POLICY.keamanan.attempts }, (_, i) => notificationBackoffMs(i + 1)).reduce((a, b) => a + b, 0);
    expect(covered).toBeGreaterThanOrEqual(15 * 60 * 1000);
    expect(notificationJobOptions('keamanan')).toMatchObject({ attempts: NOTIFICATION_POLICY.keamanan.attempts, removeOnComplete: true });
  });

  it('waits 5, 10, 20, 40 seconds and then a minute between tries', () => {
    expect([1, 2, 3, 4, 5, 9].map(notificationBackoffMs)).toEqual([5_000, 10_000, 20_000, 40_000, 60_000, 60_000]);
  });

  it('keeps a code for two minutes, an order confirmation for an hour, and the rest for a few hours', () => {
    expect(NOTIFICATION_POLICY.kode.ttlSeconds).toBe(120);
    expect(NOTIFICATION_POLICY.pesanan.ttlSeconds).toBe(3600);
    expect(NOTIFICATION_POLICY.status.ttlSeconds).toBe(3 * 3600);
    for (const kind of ['kode', 'pesanan', 'status'] as const) {
      expect(notificationJobOptions(kind)).toMatchObject({ attempts: NOTIFICATION_POLICY[kind].attempts, backoff: { type: 'custom' }, removeOnComplete: true });
    }
    // The tries cover the whole life of the message, so the time limit is what stops it, not the count.
    const covered = (kind: 'pesanan' | 'status') => Array.from({ length: NOTIFICATION_POLICY[kind].attempts }, (_, i) => notificationBackoffMs(i + 1)).reduce((a, b) => a + b, 0);
    expect(covered('pesanan')).toBeGreaterThanOrEqual(3600 * 1000);
    expect(covered('status')).toBeGreaterThanOrEqual(3 * 3600 * 1000);
  });
});

describe('what a failure says about the gateway', () => {
  const refused = (status: number, code: string) => new WazapError('WAZAP refused', { status, code });
  it('blames the gateway for a session that is down, a timeout, a server error, and a refused key', () => {
    for (const error of [refused(409, 'SESSION_UNAVAILABLE'), refused(503, 'X'), refused(408, 'X'), refused(401, 'UNAUTHENTICATED'), refused(403, 'FORBIDDEN'), new Error('network')]) {
      expect(isGatewayFault(error)).toBe(true);
    }
  });
  it('does not blame it for a number WhatsApp does not know or a request it refuses', () => {
    for (const error of [refused(400, 'INVALID_NUMBER'), refused(404, 'NOT_FOUND'), refused(422, 'X')]) expect(isGatewayFault(error)).toBe(false);
  });
  it('reports a refusal about the recipient without blaming the gateway', async () => {
    const results: { gatewayFault: boolean; final: boolean }[] = [];
    start(async () => { throw new WazapError('WAZAP refused', { status: 400, code: 'INVALID_NUMBER' }); }, async (r) => { results.push(r); });
    const job = await queue.add('teks', { to: PHONE, text: TEXT }, FAST);
    await expect(job.waitUntilFinished(events, 10_000)).rejects.toThrow();
    await vi.waitFor(() => expect(results).toHaveLength(1));
    expect(results[0]).toMatchObject({ gatewayFault: false, final: true });
  });
});

describe('telling how a message ended', () => {
  const ORDER = '3f2b0c1e-5d4a-4c6b-9a8e-1b2c3d4e5f60';
  const settled = (results: unknown[], count: number) => vi.waitFor(() => expect(results).toHaveLength(count));

  it('reports a sent message with its order', async () => {
    const results: unknown[] = [];
    start(async () => ({ messageId: 'x' }), async (r) => { results.push(r); });
    await (await queue.add('teks', { to: PHONE, text: TEXT, orderId: ORDER }, FAST)).waitUntilFinished(events, 10_000);
    await settled(results, 1);
    expect(results).toEqual([{ ok: true, orderId: ORDER, gatewayFault: false, final: true }]);
  });

  it('reports each failed try, and the last one as final', async () => {
    const results: { final: boolean; gatewayFault: boolean }[] = [];
    start(async () => { throw new WazapError('WAZAP refused', { status: 409, code: 'SESSION_UNAVAILABLE' }); }, async (r) => { results.push(r); });
    const job = await queue.add('teks', { to: PHONE, text: TEXT, orderId: ORDER }, FAST);
    await expect(job.waitUntilFinished(events, 10_000)).rejects.toThrow();
    await settled(results, 3);
    expect(results.map((r) => [r.final, r.gatewayFault])).toEqual([[false, true], [false, true], [true, true]]);
  });

  it('does not blame the gateway for a message that was too late', async () => {
    const results: { final: boolean; gatewayFault: boolean }[] = [];
    start(async () => ({ messageId: 'x' }), async (r) => { results.push(r); });
    const job = await queue.add('teks', { to: PHONE, text: TEXT, expiresAt: Date.now() - 1000 }, FAST);
    await expect(job.waitUntilFinished(events, 10_000)).rejects.toThrow();
    await settled(results, 1);
    expect(results[0]).toMatchObject({ final: true, gatewayFault: false });
  });

  it('keeps sending when the report itself fails', async () => {
    start(async () => ({ messageId: 'x' }), async () => { throw new Error('database is down'); });
    await expect((await queue.add('teks', { to: PHONE, text: TEXT }, FAST)).waitUntilFinished(events, 10_000)).resolves.toBeDefined();
    await vi.waitFor(() => expect(logs.join('\n')).toContain('result was not noted'));
  });
});

describe('notification worker', () => {
  it('does not send a message that outlived its time, and does not try again', async () => {
    let calls = 0;
    start(async () => { calls += 1; return { messageId: 'x' }; });
    const job = await queue.add('teks', { to: PHONE, text: TEXT, kind: 'kode', expiresAt: Date.now() - 1000 }, FAST);
    await expect(job.waitUntilFinished(events, 10_000)).rejects.toThrow(/expired/);
    expect(calls).toBe(0);
    await vi.waitFor(() => expect(logs).toHaveLength(1));
    expectSafeLogs();
  });

  it('sends a message that is still in time, and a job made before kinds existed', async () => {
    const sent: string[] = [];
    start(async ({ text }) => { sent.push(text); return { messageId: 'x' }; });
    const a = await queue.add('teks', { to: PHONE, text: 'a', kind: 'pesanan', expiresAt: Date.now() + 60_000 }, FAST);
    const b = await queue.add('teks', { to: PHONE, text: 'b' }, FAST);
    await a.waitUntilFinished(events, 10_000);
    await b.waitUntilFinished(events, 10_000);
    expect(sent.sort()).toEqual(['a', 'b']);
  });

  it('retries a failed send, then removes the finished job from Redis', async () => {
    const keys: (string | undefined)[] = [];
    start(async ({ idempotencyKey }) => {
      keys.push(idempotencyKey);
      if (keys.length < 3) throw new WazapError('WAZAP request failed', { status: 503, code: 'SERVICE_UNAVAILABLE' });
      return { messageId: 'ok' };
    });
    const job = await queue.add('teks', { to: PHONE, text: TEXT }, FAST);
    await job.waitUntilFinished(events, 10_000);

    expect(keys).toHaveLength(3);
    // Every retry carries the same key, so WAZAP never sends the same OTP twice.
    expect(new Set(keys).size).toBe(1);
    expect(keys[0]).toContain(job.id!);
    expect(await queue.getJob(job.id!)).toBeUndefined();
    expect(await connection.keys(`${prefix}:${NOTIFICATION_QUEUE}:${job.id}*`)).toEqual([]);
    expect(logs).toHaveLength(2);
    expect(logs[0]).toContain(`job ${job.id}`);
    expect(logs[0]).toContain('WazapError');
    expectSafeLogs();
  });

  it('makes a key that a Redis with a fresh job counter cannot repeat', async () => {
    // WAZAP refuses a key it has seen with other content (422 IDEMPOTENCY_CONFLICT). Job ids restart at 1 after a flushed Redis
    // or on another install sharing the account, so the id alone is not unique: the key also carries the time the job was made.
    const keys: (string | undefined)[] = [];
    start(async ({ idempotencyKey }) => { keys.push(idempotencyKey); return { messageId: 'ok' }; });
    const job = await queue.add('teks', { to: PHONE, text: TEXT }, FAST);
    await job.waitUntilFinished(events, 10_000);

    expect(keys[0]).toBe(`bakulanku-notif-${job.id}-${job.timestamp}`);
  });

  it('keeps a job that failed every attempt in the failed list for a while', async () => {
    let calls = 0;
    start(async () => {
      calls += 1;
      throw new WazapError('WAZAP request failed', { status: 500, code: 'INTERNAL_ERROR' });
    });
    const job = await queue.add('teks', { to: PHONE, text: TEXT }, FAST);
    await expect(job.waitUntilFinished(events, 10_000)).rejects.toThrow();
    expect(calls).toBe(3);
    expect(await queue.getJobState(job.id!)).toBe('failed');
    // The queue event can arrive before the worker has logged the last failure.
    await vi.waitFor(() => expect(logs).toHaveLength(3));
    expectSafeLogs();
  });

  it('does not retry an error WAZAP will repeat', async () => {
    let calls = 0;
    start(async () => {
      calls += 1;
      throw new WazapError('WAZAP request failed', { status: 401, code: 'UNAUTHENTICATED' });
    });
    const job = await queue.add('teks', { to: PHONE, text: TEXT }, FAST);
    await expect(job.waitUntilFinished(events, 10_000)).rejects.toThrow();
    expect(calls).toBe(1);
    expectSafeLogs();
  });

  it('drops bad job data at once without echoing it in the log', async () => {
    let calls = 0;
    start(async () => { calls += 1; return { messageId: 'x' }; });
    const job = await queue.add('teks', { to: '+1555' + PHONE, text: TEXT }, FAST);
    await expect(job.waitUntilFinished(events, 10_000)).rejects.toThrow();
    expect(calls).toBe(0);
    await vi.waitFor(() => expect(logs).toHaveLength(1));
    expect(logs.join('\n')).not.toContain('1555');
    expectSafeLogs();
  });
});
