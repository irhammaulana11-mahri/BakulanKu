import { join, resolve } from 'node:path';
import { createDiskPhotoStorage } from './photo-storage';
import { createDiskProofStorage } from './proof-storage';
import { assertRestrictedRole, createDb } from '@bakulanku/db';
import { Redis } from 'ioredis';
import { buildApp } from './app';
import { loadConfig } from './config';
import { createNotificationQueue, createWaFailuresReader, createWaHealthReader, createWaTestService } from './notifications';
import { createOrderGate } from './order-gate';
import { createOtpService } from './otp';
import { createTotpGate } from './totp';

const config = loadConfig();
const { pool, db } = createDb(config.DATABASE_URL);
await assertRestrictedRole(pool);

const redis = new Redis(config.REDIS_URL, { maxRetriesPerRequest: null });
const notifications = createNotificationQueue(redis);
const waTest = createWaTestService(redis);
const otp = createOtpService({ redis, secret: config.OTP_SECRET, deliver: notifications.send });

const photoDir = config.PHOTO_DIR || (config.NODE_ENV === 'production' ? '/srv/data/bakulanku/foto' : resolve('.data/foto'));

const app = await buildApp({
  trustedProxyHops: config.TRUSTED_PROXY_HOPS, logger: true, redis,
  services: {
    db, otp, totp: createTotpGate({ redis, secret: config.TOTP_ENCRYPTION_KEY }), ping: () => redis.ping(),
    orders: createOrderGate({ redis, secret: config.ORDER_SECRET }), notify: notifications.send, waHealth: createWaHealthReader(redis), waFailures: createWaFailuresReader(redis),
    webUrl: config.PUBLIC_WEB_URL, waTest, deviceSecret: config.ORDER_SECRET,
    proofs: photoDir ? createDiskProofStorage(join(photoDir, 'bukti-bayar')) : undefined,
    photos: photoDir ? createDiskPhotoStorage(photoDir) : undefined, production: config.NODE_ENV === 'production',
    waSeal: config.WA_SEAL_PUBLIC_KEY ? { publicKey: config.WA_SEAL_PUBLIC_KEY, version: config.WA_SEAL_KEY_VERSION } : undefined,
  },
  allowedOrigins: [new URL(config.PUBLIC_WEB_URL).origin],
});
app.addHook('onClose', async () => {
  await notifications.queue.close();
  await waTest.queue.close();
  await redis.quit();
  await pool.end();
});
await app.listen({ port: config.API_PORT, host: config.API_HOST });

for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, () => void app.close());
