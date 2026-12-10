/**
 * T27: the real backend for the browser journeys in apps/web/e2e-full: a throwaway database, the API and the
 * worker, with WhatsApp messages written to a file. Started and stopped by apps/web/playwright.full.config.ts.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { rm } from 'node:fs/promises';
import path from 'node:path';
import { Redis } from 'ioredis';
import * as s from '../../../packages/db/src/schema';
import { createTestDatabase } from '../../../packages/db/test/setup';
import { hashPassword } from '../src/admin-password';
import { sealKey } from '../src/totp';

const root = path.resolve(import.meta.dirname, '../../..');
const required = (name: string) => {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
};
const redisUrl = required('REDIS_URL');
const outbox = required('WA_OUTBOX_PATH');
const adminPhone = required('E2E_ADMIN_PHONE');
const adminTotpKey = required('E2E_ADMIN_TOTP_KEY');
const adminEmail = required('E2E_ADMIN_EMAIL');
const adminPassword = required('E2E_ADMIN_PASSWORD');
const totpSecret = 'e2e-totp-key-not-for-production-1234567';

// Rate limits and queued jobs of an earlier run must not leak in; the config gives this suite its own Redis database.
const redis = new Redis(redisUrl);
await redis.flushdb();
await redis.quit();
await rm(outbox, { force: true });

const t = await createTestDatabase();
try {
  await t.owner.db.insert(s.markets).values({ name: 'Pasar Uji', city: 'Purwokerto' });
  const [admin] = await t.owner.db.insert(s.users)
    .values({ name: 'Admin Uji', phone: adminPhone, isPlatformAdmin: true }).returning();
  await t.owner.db.insert(s.adminCredentials).values({ userId: admin!.id, email: adminEmail, passwordHash: await hashPassword(adminPassword) });
  await t.owner.db.insert(s.adminTotp)
    .values({ userId: admin!.id, sealedKey: sealKey(totpSecret, Buffer.from(adminTotpKey)) });
} catch (error) {
  await t.drop();
  throw error;
}

const env = {
  ...process.env,
  NODE_ENV: 'test',
  DATABASE_URL: (t.app.pool.options as { connectionString: string }).connectionString,
  OTP_SECRET: 'e2e-otp-secret-not-for-production-123456',
  ORDER_SECRET: 'e2e-order-secret-not-for-production-1234',
  TOTP_ENCRYPTION_KEY: totpSecret,
  WA_PROVIDER: 'outbox',
};
// The worker has a login of its own, as on the server: only it may open a store's WhatsApp session.
const workerEnv = { ...env, WORKER_DATABASE_URL: (t.worker.pool.options as { connectionString: string }).connectionString };
const children: ChildProcess[] = [];
let stopping = false;

async function stop(code: number) {
  if (stopping) return;
  stopping = true;
  await Promise.all(children.map((child) => new Promise<void>((done) => {
    if (child.exitCode !== null || child.signalCode !== null) return done();
    // A child that hangs must not keep the database from being dropped before Playwright gives up on us.
    const force = setTimeout(() => child.kill('SIGKILL'), 5_000);
    child.once('exit', () => {
      clearTimeout(force);
      done();
    });
    child.kill('SIGTERM');
  })));
  await t.drop();
  process.exit(code);
}

for (const [app, entry] of [['worker', 'src/main.ts'], ['api', 'src/server.ts']] as const) {
  // The API's tsx runs both, so no extra process sits between us and the server we have to stop.
  const child = spawn(process.execPath, ['--import', 'tsx', path.join(root, 'apps', app, entry)],
    { cwd: path.join(root, 'apps/api'), env: app === 'worker' ? workerEnv : env, stdio: ['ignore', 'ignore', 'inherit'] });
  child.once('exit', (code) => {
    if (!stopping) void stop(code || 1);
  });
  children.push(child);
}

for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => void stop(0));
