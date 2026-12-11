/**
 * W-07d 3c-3: the test message of a store's own WhatsApp session. Only the worker can open the sealed key, so the test runs
 * here. It sends one message to the owner's own number (given by the API from the signed-in owner) and records the result:
 * `terhubung` when WAZAP took it, `gagal` when WAZAP refused it. A fault on our side (no private key, a sealed value that does
 * not open) is thrown and leaves the status alone: it says nothing about the owner's key.
 */
import { phoneSchema, WA_PROVIDER_IDS, WA_TEST_QUEUE } from '@bakulanku/shared';
import { isGatewayError } from '@bakulanku/wa';
import { UnrecoverableError, Worker } from 'bullmq';
import type { Redis } from 'ioredis';
import { z } from 'zod';
import type { PlatformSender } from '../platform-sender';
import type { StoreSenders } from '../store-sender';

export { WA_TEST_QUEUE };

const storeJob = z.object({ storeId: z.uuid(), to: phoneSchema });
/** A platform gateway, tested from the admin page: one message to the admin's own number. */
const gatewayJob = z.object({ gateway: z.enum(WA_PROVIDER_IDS), to: phoneSchema });
export const waTestJobSchema = z.union([storeJob, gatewayJob]);

export const WA_GATEWAY_TEST_TEXT = 'Uji WhatsApp dari BakulanKu: gateway ini tersambung dan siap dipakai untuk semua pesan.';

export const WA_TEST_TEXT = 'Uji WhatsApp dari BakulanKu: sesi WhatsApp lapak Anda tersambung dan siap mengirim pesan ke pembeli.';

export async function handleWaTest(data: unknown, stores: StoreSenders, gateways?: PlatformSender): Promise<'terhubung' | 'gagal' | 'tidak_ada'> {
  const parsed = waTestJobSchema.safeParse(data);
  if (!parsed.success) throw new UnrecoverableError('Invalid WhatsApp test job data');
  if ('gateway' in parsed.data) {
    if (!gateways) throw new UnrecoverableError('Gateway tests are not set up on this worker');
    // A fault of ours (no private key, a value that does not open) throws and leaves the status alone.
    const opened = await gateways.openForTest(parsed.data.gateway);
    if (!opened) return 'tidak_ada';
    try {
      await opened.sender.sendText({ to: parsed.data.to, text: WA_GATEWAY_TEST_TEXT });
    } catch (error) {
      if (isGatewayError(error)) {
        await gateways.record(parsed.data.gateway, 'gagal', opened.stamp);
        return 'gagal';
      }
      throw error;
    }
    await gateways.record(parsed.data.gateway, 'terhubung', opened.stamp);
    return 'terhubung';
  }
  const session = await stores.open(parsed.data.storeId);
  // Released between the request and now: nothing to record.
  if (!session) return 'tidak_ada';
  try {
    await session.sender.sendText({ to: parsed.data.to, text: WA_TEST_TEXT });
  } catch (error) {
    // Anything WAZAP answers or does not answer counts against the session; the owner can test again.
    if (isGatewayError(error)) {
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
  gateways?: PlatformSender;
  prefix?: string;
  log?: (line: string) => void;
}

export function createWaTestWorker({ connection, stores, gateways, prefix, log = console.error }: WaTestWorkerOptions) {
  const worker = new Worker(WA_TEST_QUEUE, (job) => handleWaTest(job.data, stores, gateways), { connection, prefix, concurrency: 1 });
  // Ids and the error's class only: job data holds a phone number.
  worker.on('failed', (job, error) => log(`[${WA_TEST_QUEUE}] job ${job?.id} failed: ${error.name}`));
  return worker;
}
