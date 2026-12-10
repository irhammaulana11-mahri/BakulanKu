/** W-07d 3c-4: the test message of a store's WhatsApp session through a real queue: the job runs once, and logs hold no number. */
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { WA_TEST_JOB_OPTIONS, WA_TEST_QUEUE } from '@bakulanku/shared';
import { WazapError, type WhatsAppSender } from '@bakulanku/wa';
import { Queue, QueueEvents, type Worker } from 'bullmq';
import { Redis } from 'ioredis';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createWaTestWorker, WA_TEST_TEXT } from '../src/jobs/wa-test';
import type { StoreSenders, StoreSession } from '../src/store-sender';

const envFile = path.resolve(import.meta.dirname, '../../../.env');
if (existsSync(envFile)) process.loadEnvFile(envFile);

const PHONE = '+6281234562210';
const STORE = '11111111-1111-4111-8111-111111111111';
const connection = new Redis(process.env.TEST_REDIS_URL ?? 'redis://localhost:6379', { maxRetriesPerRequest: null });
const prefix = `test:${randomBytes(6).toString('hex')}`;
const queue = new Queue(WA_TEST_QUEUE, { connection, prefix, defaultJobOptions: WA_TEST_JOB_OPTIONS });
const events = new QueueEvents(WA_TEST_QUEUE, { connection: connection.duplicate(), prefix });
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

function start(sendText: WhatsAppSender['sendText']) {
  const markConnected = vi.fn().mockResolvedValue(undefined);
  const markFailed = vi.fn().mockResolvedValue(undefined);
  const session = { sender: { provider: 'wazap', sendText }, markConnected, markFailed, status: 'belum_diuji' } as StoreSession;
  const stores = { open: vi.fn().mockResolvedValue(session) } as unknown as StoreSenders;
  worker = createWaTestWorker({ connection, stores, prefix, log: (line) => logs.push(line) });
  return { markConnected, markFailed };
}

describe('the test queue', () => {
  it('has one try and leaves Redis soon', () => {
    expect(WA_TEST_JOB_OPTIONS).toEqual({ attempts: 1, removeOnComplete: true, removeOnFail: { age: 600 } });
  });

  it('sends the test text to the number in the job once and records the store as connected', async () => {
    const sendText = vi.fn().mockResolvedValue({ messageId: '1' });
    const { markConnected, markFailed } = start(sendText);
    const job = await queue.add('uji', { storeId: STORE, to: PHONE });
    await job.waitUntilFinished(events, 5000);
    expect(sendText).toHaveBeenCalledTimes(1);
    expect(sendText).toHaveBeenCalledWith({ to: PHONE, text: WA_TEST_TEXT });
    expect(markConnected).toHaveBeenCalledTimes(1);
    expect(markFailed).not.toHaveBeenCalled();
  });

  it('records the store as failed when WAZAP refuses, without a second try', async () => {
    const sendText = vi.fn().mockRejectedValue(new WazapError('WAZAP refused the message', { status: 401, code: 'INVALID_API_KEY' }));
    const { markFailed } = start(sendText);
    const job = await queue.add('uji', { storeId: STORE, to: PHONE });
    await job.waitUntilFinished(events, 5000);
    expect(markFailed).toHaveBeenCalledTimes(1);
    expect(sendText).toHaveBeenCalledTimes(1);
  });

  it('logs no number or text when a job fails for our own reasons', async () => {
    start(vi.fn().mockRejectedValue(new Error(`boom ${PHONE}`)));
    const job = await queue.add('uji', { storeId: STORE, to: PHONE });
    await expect(job.waitUntilFinished(events, 5000)).rejects.toThrow();
    // The queue's event can arrive a moment before the worker writes its log line.
    await vi.waitFor(() => expect(logs.join('\n')).toContain(WA_TEST_QUEUE));
    const all = logs.join('\n');
    for (const secret of [PHONE, '81234562210', WA_TEST_TEXT, 'boom']) expect(all).not.toContain(secret);
  });
});
