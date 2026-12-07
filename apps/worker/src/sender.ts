import { existsSync } from 'node:fs';
import path from 'node:path';
import { createWhatsAppSender, type WhatsAppSender } from '@bakulanku/wa';
import type { Config } from './config';

/** A relative outbox path is taken from the repository root, so `pnpm dev` and a root run share one file. */
export function resolveOutboxPath(value: string, cwd = process.cwd()): string {
  if (path.isAbsolute(value)) return value;
  let dir = cwd;
  while (!existsSync(path.join(dir, 'pnpm-workspace.yaml'))) {
    const parent = path.dirname(dir);
    if (parent === dir) return path.resolve(cwd, value);
    dir = parent;
  }
  return path.join(dir, value);
}

export function buildSender(config: Config): WhatsAppSender {
  switch (config.WA_PROVIDER) {
    case 'wazap':
      return createWhatsAppSender({
        provider: 'wazap', baseUrl: config.WA_WAZAP_URL, apiKey: config.WA_WAZAP_TOKEN,
        sessionId: config.WA_WAZAP_SESSION_ID, timeoutMs: config.WA_WAZAP_TIMEOUT_MS,
      });
    case 'cloud_api':
      return createWhatsAppSender({ provider: 'cloud_api', appSecret: config.WA_CLOUD_APP_SECRET });
    case 'outbox':
      return createWhatsAppSender({
        provider: 'outbox', filePath: resolveOutboxPath(config.WA_OUTBOX_PATH), nodeEnv: config.NODE_ENV,
      });
  }
}
