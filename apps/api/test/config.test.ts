/** T28 (O-1): per-address limits only work when the API knows how many proxies stand in front of it. */
import { describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config';

const env = {
  DATABASE_URL: 'postgres://app:x@localhost:5432/bk', OTP_SECRET: 'o'.repeat(32), ORDER_SECRET: 'p'.repeat(32),
  TOTP_ENCRYPTION_KEY: 't'.repeat(32),
};

describe('trusted proxies', () => {
  it.each([[{}], [{ TRUSTED_PROXY_HOPS: '0' }]])('refuses to start in production without one (%j)', (extra) => {
    expect(() => loadConfig({ ...env, NODE_ENV: 'production', ...extra })).toThrow('TRUSTED_PROXY_HOPS');
  });

  it('starts in production once told, and needs nothing during development', () => {
    expect(loadConfig({ ...env, NODE_ENV: 'production', TRUSTED_PROXY_HOPS: '1' }).TRUSTED_PROXY_HOPS).toBe(1);
    expect(loadConfig(env).TRUSTED_PROXY_HOPS).toBe(0);
  });
});
