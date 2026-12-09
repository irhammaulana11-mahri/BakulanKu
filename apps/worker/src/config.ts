import { parsePrivateKey } from '@bakulanku/db';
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
    // W-07d 3c: private keys that open the WhatsApp API keys stores sealed, as `version:base64-of-PEM`, comma separated (for
    // example `1:LS0tLS1C...`): a form systemd reads without quoting trouble. The API never has these. Empty means stores' own
    // sessions cannot be used, and messages go through the platform session.
    WA_SEAL_PRIVATE_KEYS: z.string().default('').transform((value, ctx) => {
      const keys: Record<number, string> = {};
      try {
        for (const entry of value.split(',').map((part) => part.trim()).filter(Boolean)) {
          const match = /^([1-9][0-9]*):([A-Za-z0-9+/=_-]+)$/.exec(entry);
          if (!match || match[1]! in keys) throw new Error('bad entry');
          parsePrivateKey(match[2]!);
          keys[Number(match[1])] = match[2]!;
        }
        return keys;
      } catch {
        // Nothing of the value is echoed: it is a secret.
        ctx.addIssue({ code: 'custom', message: 'WA_SEAL_PRIVATE_KEYS must be version:base64-PEM entries separated by commas, each an RSA private key of at least 2048 bits' });
        return z.NEVER;
      }
    }),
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
      } else if (config.WA_WAZAP_URL && config.NODE_ENV === 'production' && new URL(config.WA_WAZAP_URL).protocol !== 'https:') {
        // A store's key travels to this address in a header: never over plain http in production.
        ctx.addIssue({ code: 'custom', path: ['WA_WAZAP_URL'], message: 'WA_WAZAP_URL must use https in production' });
      }
    }
  });
export type Config = z.infer<typeof configSchema>;

/** The address the worker connects to the database with. */
export const databaseUrl = (config: Config): string => config.WORKER_DATABASE_URL || config.DATABASE_URL;

export const loadConfig = (env: NodeJS.ProcessEnv = process.env): Config => configSchema.parse(env);
