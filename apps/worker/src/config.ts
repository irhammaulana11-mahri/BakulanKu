import { z } from 'zod';

const configSchema = z
  .object({
    NODE_ENV: z.string().default('development'),
    REDIS_URL: z.url().default('redis://localhost:6379'),
    // The same restricted role as the API.
    DATABASE_URL: z.url(),
    // outbox: dev only, writes messages to a local file. wazap: wazap.bolinggo.org. cloud_api: later, official API.
    WA_PROVIDER: z.enum(['outbox', 'wazap', 'cloud_api']).default('outbox'),
    WA_OUTBOX_PATH: z.string().min(1).default('.outbox/wa.log'),
    WA_WAZAP_URL: z.string().default(''),
    WA_WAZAP_TOKEN: z.string().default(''),
    WA_WAZAP_SESSION_ID: z.string().default(''),
    WA_WAZAP_TIMEOUT_MS: z.coerce.number().int().min(1_000).max(60_000).default(15_000),
    WA_CLOUD_APP_SECRET: z.string().default(''),
  })
  .superRefine((config, ctx) => {
    if (config.WA_PROVIDER === 'outbox' && config.NODE_ENV === 'production') {
      ctx.addIssue({ code: 'custom', path: ['WA_PROVIDER'], message: 'WA_PROVIDER=outbox is not allowed in production' });
    }
    if (config.WA_PROVIDER === 'wazap') {
      for (const key of ['WA_WAZAP_URL', 'WA_WAZAP_TOKEN', 'WA_WAZAP_SESSION_ID'] as const) {
        if (!config[key]) ctx.addIssue({ code: 'custom', path: [key], message: `${key} is required for WA_PROVIDER=wazap` });
      }
      if (config.WA_WAZAP_URL && !z.url().safeParse(config.WA_WAZAP_URL).success) {
        ctx.addIssue({ code: 'custom', path: ['WA_WAZAP_URL'], message: 'WA_WAZAP_URL must be a URL' });
      }
    }
  });
export type Config = z.infer<typeof configSchema>;

export const loadConfig = (env: NodeJS.ProcessEnv = process.env): Config => configSchema.parse(env);
