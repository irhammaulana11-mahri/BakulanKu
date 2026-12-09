/**
 * W-07d 3c-3: the test message of a store's own WhatsApp session. Only the worker can open the sealed key, so the test runs
 * here. It sends one message to the owner's own number (given by the API from the signed-in owner) and records the result:
 * `terhubung` when WAZAP took it, `gagal` when WAZAP refused it. A fault on our side (no private key, a sealed value that does
 * not open) is thrown and leaves the status alone: it says nothing about the owner's key.
 */
import { phoneSchema, WA_TEST_QUEUE } from '@bakulanku/shared';
import { WazapError } from '@bakulanku/wa';
import { UnrecoverableError, Worker } from 'bullmq';
import type { Redis } from 'ioredis';
import { z } from 'zod';
import type { StoreSenders } from '../store-sender';

export { WA_TEST_QUEUE };

export const waTestJobSchema = z.object({ storeId: z.uuid(), to: phoneSchema });

export const WA_TEST_TEXT = 'Uji WhatsApp dari BakulanKu: sesi WhatsApp lapak Anda tersambung dan siap mengirim pesan ke pembeli.';

export async function handleWaTest(data: unknown, stores: StoreSenders): Promise<'terhubung' | 'gagal' | 'tidak_ada'> {
  const parsed = waTestJobSchema.safeParse(data);
  if (!parsed.success) throw new UnrecoverableError('Invalid WhatsApp test job data');
  const session = await stores.open(parsed.data.storeId);
  // Released between the request and now: nothing to record.
  if (!session) return 'tidak_ada';
  try {
    await session.sender.sendText({ to: parsed.data.to, text: WA_TEST_TEXT });
  } catch (error) {
    // Anything WAZAP answers or does not answer counts against the session; the owner can test again.
    if (error instanceof WazapError) {
      await session.markFailed();
      return 'gagal';
    }
    throw error;
  }
  await session.markConnected();
  return 'terhubung';
}

export interface WaTestWorkerOptions {
  connection: Redis;
  stores: StoreSenders;
  prefix?: string;
  log?: (line: string) => void;
}

export function createWaTestWorker({ connection, stores, prefix, log = console.error }: WaTestWorkerOptions) {
  const worker = new Worker(WA_TEST_QUEUE, (job) => handleWaTest(job.data, stores), { connection, prefix, concurrency: 1 });
  // Ids and the error's class only: job data holds a phone number.
  worker.on('failed', (job, error) => log(`[${WA_TEST_QUEUE}] job ${job?.id} failed: ${error.name}`));
  return worker;
}
