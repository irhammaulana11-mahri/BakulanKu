import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { NOTIFICATION_JOB_OPTIONS, NOTIFICATION_QUEUE } from '@bakulanku/shared';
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

describe('notification worker', () => {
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
