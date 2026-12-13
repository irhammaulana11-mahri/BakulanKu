import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { NOTIFICATION_JOB_OPTIONS, NOTIFICATION_POLICY, NOTIFICATION_QUEUE, notificationBackoffMs, notificationJobOptions } from '@bakulanku/shared';
import { type TextMessage, WazapError, type WhatsAppSender } from '@bakulanku/wa';
import { Queue, QueueEvents, type Worker } from 'bullmq';
import { Redis } from 'ioredis';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createNotificationWorker } from '../src/jobs/notification';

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

function start(sendText: (message: TextMessage & { idempotencyKey?: string }) => Promise<{ messageId: string }>) {
  const sender: WhatsAppSender = { provider: 'wazap', sendText };
  worker = createNotificationWorker({ connection, sender, prefix, log: (line) => logs.push(line) });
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
