import { parsePublicKey } from '@bakulanku/db';
import { z } from 'zod';

const configSchema = z.object({
  NODE_ENV: z.string().default('development'),
  API_PORT: z.coerce.number().int().default(4000),
  API_HOST: z.string().default('127.0.0.1'),
  TRUSTED_PROXY_HOPS: z.coerce.number().int().min(0).default(0),
  DATABASE_URL: z.url(),
  PUBLIC_WEB_URL: z.url().default('http://localhost:3000'),
  REDIS_URL: z.url().default('redis://localhost:6379'),
  OTP_SECRET: z.string().min(32, 'OTP_SECRET must be at least 32 characters'),
  ORDER_SECRET: z.string().min(32, 'ORDER_SECRET must be at least 32 characters'),
  TOTP_ENCRYPTION_KEY: z.string().min(32, 'TOTP_ENCRYPTION_KEY must be at least 32 characters'),
  // Sealing of a store's own WhatsApp key (W-07d 3c). Public half only: the private half is the worker's. Empty means the
  // feature is off and the routes refuse with 503.
  WA_SEAL_PUBLIC_KEY: z.string().default('').refine((value) => {
    if (!value) return true;
    try { parsePublicKey(value); return true; } catch { return false; }
  }, 'WA_SEAL_PUBLIC_KEY must be an RSA public key of at least 2048 bits in PEM form'),
  // Where product photos are kept (production: /srv/data/bakulanku/foto). Empty: /srv/data/bakulanku/foto in production, a folder
  // next to the API (.data/foto) in development, so the feature works without setup.
  PHOTO_DIR: z.string().default(''),
  WA_SEAL_KEY_VERSION: z.coerce.number().int().min(1).default(1),
}).refine((config) => config.NODE_ENV !== 'production' || config.TRUSTED_PROXY_HOPS > 0, {
  // With none, every visitor looks like the web server itself and they all share one rate limit.
  path: ['TRUSTED_PROXY_HOPS'], message: 'TRUSTED_PROXY_HOPS must say how many proxies are in front of the API in production',
});

export const loadConfig = (env: NodeJS.ProcessEnv = process.env) => configSchema.parse(env);
