/** T28 (O-1): per-address limits only work when the API knows how many proxies stand in front of it. */
import { generateKeyPairSync } from 'node:crypto';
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

describe('the sealing key for a store\'s own WhatsApp key (W-07d 3c)', () => {
  const { publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });

  it('is optional: without it the feature is off', () => {
    expect(loadConfig(env).WA_SEAL_PUBLIC_KEY).toBe('');
    expect(loadConfig(env).WA_SEAL_KEY_VERSION).toBe(1);
  });

  it('takes a public key as PEM, on one line with \\n escapes, or as base64', () => {
    expect(loadConfig({ ...env, WA_SEAL_PUBLIC_KEY: publicKey.trim().replace(/\n/g, '\\n') }).WA_SEAL_PUBLIC_KEY).toContain('BEGIN PUBLIC KEY');
    expect(loadConfig({ ...env, WA_SEAL_PUBLIC_KEY: Buffer.from(publicKey).toString('base64') }).WA_SEAL_PUBLIC_KEY).not.toBe('');
  });

  it('refuses something that is not an RSA public key, without echoing it', () => {
    let message = '';
    try { loadConfig({ ...env, WA_SEAL_PUBLIC_KEY: 'rahasia-bukan-kunci' }); } catch (error) { message = String((error as Error).message); }
    expect(message).toContain('WA_SEAL_PUBLIC_KEY');
    expect(message).not.toContain('rahasia-bukan-kunci');
  });
});
