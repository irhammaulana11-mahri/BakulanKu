import { z } from 'zod';

const configSchema = z.object({
  API_PORT: z.coerce.number().int().default(4000),
  API_HOST: z.string().default('127.0.0.1'),
  TRUSTED_PROXY_HOPS: z.coerce.number().int().min(0).default(0),
  DATABASE_URL: z.url(),
  PUBLIC_WEB_URL: z.url().default('http://localhost:3000'),
  REDIS_URL: z.url().default('redis://localhost:6379'),
  OTP_SECRET: z.string().min(32, 'OTP_SECRET must be at least 32 characters'),
  ORDER_SECRET: z.string().min(32, 'ORDER_SECRET must be at least 32 characters'),
  TOTP_ENCRYPTION_KEY: z.string().min(32, 'TOTP_ENCRYPTION_KEY must be at least 32 characters'),
});

export const loadConfig = (env: NodeJS.ProcessEnv = process.env) => configSchema.parse(env);
