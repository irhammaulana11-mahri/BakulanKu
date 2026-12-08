import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config';
import { buildSender, resolveOutboxPath } from '../src/sender';

const repoRoot = path.resolve(import.meta.dirname, '../../..');

const env = { DATABASE_URL: 'postgres://app:x@localhost:5432/bk' };

describe('worker WhatsApp config', () => {
  it('writes to the local outbox by default', () => {
    const config = loadConfig(env);
    expect(config.WA_PROVIDER).toBe('outbox');
    expect(buildSender(config).provider).toBe('outbox');
  });

  it('refuses the outbox in production', () => {
    expect(() => loadConfig({ ...env, NODE_ENV: 'production' })).toThrow(/outbox/);
    expect(() => loadConfig({ ...env, NODE_ENV: 'production', WA_PROVIDER: 'outbox' })).toThrow(/outbox/);
  });

  it('needs URL, token and session for WAZAP', () => {
    expect(() => loadConfig({ ...env, WA_PROVIDER: 'wazap' })).toThrow(/WA_WAZAP/);
    const config = loadConfig({
      ...env,
      WA_PROVIDER: 'wazap', WA_WAZAP_URL: 'https://api-wazap.example.test/api/v1',
      WA_WAZAP_TOKEN: 'gwk_x', WA_WAZAP_SESSION_ID: 'sesi',
    });
    expect(buildSender(config).provider).toBe('wazap');
  });

  it('no longer offers the unconnected Baileys stub', () => {
    expect(() => loadConfig({ ...env, WA_PROVIDER: 'baileys' })).toThrow();
  });

  it('resolves a relative outbox path from the repository root, wherever the worker starts', () => {
    expect(resolveOutboxPath('.outbox/wa.log', path.join(repoRoot, 'apps/worker'))).toBe(path.join(repoRoot, '.outbox/wa.log'));
    expect(resolveOutboxPath('.outbox/wa.log', repoRoot)).toBe(path.join(repoRoot, '.outbox/wa.log'));
    expect(resolveOutboxPath('/var/tmp/wa.log', repoRoot)).toBe('/var/tmp/wa.log');
  });
});
