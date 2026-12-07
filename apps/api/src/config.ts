import { z } from 'zod';

const configSchema = z.object({
  API_PORT: z.coerce.number().int().default(4000),
  API_HOST: z.string().default('127.0.0.1'),
  TRUSTED_PROXY_HOPS: z.coerce.number().int().min(0).default(0),
  DATABASE_URL: z.url(),
});

export const loadConfig = (env: NodeJS.ProcessEnv = process.env) => configSchema.parse(env);
