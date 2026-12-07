import { z } from 'zod';

const configSchema = z.object({
  REDIS_URL: z.url().default('redis://localhost:6379'),
  WA_PROVIDER: z.enum(['baileys', 'cloud_api']).default('baileys'),
  WA_CLOUD_APP_SECRET: z.string().default(''),
});
export type Config = z.infer<typeof configSchema>;

export const loadConfig = (env: NodeJS.ProcessEnv = process.env): Config => configSchema.parse(env);
