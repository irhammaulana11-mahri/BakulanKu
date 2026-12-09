import { z } from 'zod';

const configSchema = z
  .object({
    NODE_ENV: z.string().default('development'),
    REDIS_URL: z.url().default('redis://localhost:6379'),
    // A restricted role, member of bakulanku_app, like the API.
    DATABASE_URL: z.url(),
    // The worker's own login role (W-07d stage 3x-0), the only one that may run the functions made for the worker.
    // Empty means the worker uses DATABASE_URL, as in development with one role.
    WORKER_DATABASE_URL: z.union([z.literal(''), z.url()]).default(''),
    // Where links in messages point (the subscription reminder). Same variable the API reads.
    PUBLIC_WEB_URL: z.url().default('http://localhost:3000'),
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
    if (config.NODE_ENV === 'production' && ['localhost', '127.0.0.1'].includes(new URL(config.PUBLIC_WEB_URL).hostname)) {
      ctx.addIssue({ code: 'custom', path: ['PUBLIC_WEB_URL'], message: 'PUBLIC_WEB_URL must be the public address in production' });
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

/** The address the worker connects to the database with. */
export const databaseUrl = (config: Config): string => config.WORKER_DATABASE_URL || config.DATABASE_URL;

export const loadConfig = (env: NodeJS.ProcessEnv = process.env): Config => configSchema.parse(env);
