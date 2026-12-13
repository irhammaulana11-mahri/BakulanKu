import { assertRestrictedRole, createDb } from '@bakulanku/db';
import { createWhatsAppSender } from '@bakulanku/wa';
import { Queue, Worker } from 'bullmq';
import { Redis } from 'ioredis';
import { databaseUrl, loadConfig } from './config';
import { createNotificationWorker } from './jobs/notification';
import { createWaTestWorker } from './jobs/wa-test';
import { describeFailure, SCHEDULED_QUEUE, scheduledTasks } from './jobs/scheduled';
import { createPlatformSender } from './platform-sender';
import { buildSender, resolveOutboxPath } from './sender';
import { createStoreSenders } from './store-sender';
import { createWaReporter } from './wa-report';

const config = loadConfig();
const connection = new Redis(config.REDIS_URL, { maxRetriesPerRequest: null });
const { pool, db } = createDb(databaseUrl(config));
await assertRestrictedRole(pool);
// The gateway chosen on the admin page; `.env` stays the fallback when none is active or the active one cannot be used.
const gateways = createPlatformSender({
  db, privateKeys: config.WA_SEAL_PRIVATE_KEYS, fallback: buildSender(config),
  outbox: config.NODE_ENV === 'production' ? undefined
    : () => createWhatsAppSender({ provider: 'outbox', filePath: resolveOutboxPath(config.WA_OUTBOX_PATH), nodeEnv: config.NODE_ENV }),
});
const sender = gateways.sender;
const stores = createStoreSenders({
  db, privateKeys: config.WA_SEAL_PRIVATE_KEYS,
  // Stores' own sessions live on the platform's WAZAP server, so they exist only when the platform sends through it too:
  // the active gateway when it is WAZAP, else the one in `.env`.
  wazap: () => gateways.wazap(config.WA_PROVIDER === 'wazap' ? { baseUrl: config.WA_WAZAP_URL, timeoutMs: config.WA_WAZAP_TIMEOUT_MS } : undefined),
});
const report = createWaReporter({ db, redis: connection });
const tasks = scheduledTasks(db, { sender, stores, webUrl: config.PUBLIC_WEB_URL, report });

const scheduledQueue = new Queue(SCHEDULED_QUEUE, { connection });
for (const [name, task] of Object.entries(tasks)) {
  await scheduledQueue.upsertJobScheduler(name, { pattern: task.pattern, tz: 'Asia/Jakarta' }, { name });
}

const scheduledWorker = new Worker(SCHEDULED_QUEUE, async (job) => tasks[job.name]?.run(), { connection });
scheduledWorker.on('failed', (job, error) => console.error(describeFailure(job?.id, error)));
const workers = [createNotificationWorker({ connection, sender, stores, report }), createWaTestWorker({ connection, stores, gateways }), scheduledWorker];
console.log(`Worker ready (WhatsApp: ${sender.provider})`);

const shutdown = async () => {
  await Promise.all(workers.map((worker) => worker.close()));
  await scheduledQueue.close();
  await connection.quit();
  await pool.end();
  process.exit(0);
};
process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);
