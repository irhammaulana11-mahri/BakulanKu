import { assertRestrictedRole, createDb } from '@bakulanku/db';
import { Queue, Worker } from 'bullmq';
import { Redis } from 'ioredis';
import { loadConfig } from './config';
import { createNotificationWorker } from './jobs/notification';
import { SCHEDULED_QUEUE, scheduledTasks } from './jobs/scheduled';
import { buildSender } from './sender';

const config = loadConfig();
const connection = new Redis(config.REDIS_URL, { maxRetriesPerRequest: null });
const sender = buildSender(config);
const { pool, db } = createDb(config.DATABASE_URL);
await assertRestrictedRole(pool);
const tasks = scheduledTasks(db);

const scheduledQueue = new Queue(SCHEDULED_QUEUE, { connection });
for (const [name, task] of Object.entries(tasks)) {
  await scheduledQueue.upsertJobScheduler(name, { pattern: task.pattern, tz: 'Asia/Jakarta' }, { name });
}

const scheduledWorker = new Worker(SCHEDULED_QUEUE, async (job) => tasks[job.name]?.run(), { connection });
scheduledWorker.on('failed', (job, error) => console.error(`[${SCHEDULED_QUEUE}] job ${job?.id} failed: ${error.message}`));
const workers = [createNotificationWorker({ connection, sender }), scheduledWorker];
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
