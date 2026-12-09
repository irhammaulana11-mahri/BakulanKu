/** W-07d stage 3x-0: the worker may log in to the database as its own role. */
import { generateKeyPairSync } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { databaseUrl, loadConfig } from '../src/config';

const base = { DATABASE_URL: 'postgres://bakulanku_api:x@localhost:5432/bakulanku', WA_PROVIDER: 'outbox' };

describe('which database address the worker uses', () => {
  it('uses WORKER_DATABASE_URL when it is set, so the worker logs in as its own role', () => {
    const config = loadConfig({ ...base, WORKER_DATABASE_URL: 'postgres://bakulanku_worker:y@localhost:5432/bakulanku' });
    expect(databaseUrl(config)).toBe('postgres://bakulanku_worker:y@localhost:5432/bakulanku');
  });

  it('falls back to DATABASE_URL, so development with one role keeps working', () => {
    expect(databaseUrl(loadConfig(base))).toBe(base.DATABASE_URL);
    expect(databaseUrl(loadConfig({ ...base, WORKER_DATABASE_URL: '' }))).toBe(base.DATABASE_URL);
  });

  it('refuses an address that is not a URL', () => {
    expect(() => loadConfig({ ...base, WORKER_DATABASE_URL: 'bukan url' })).toThrow();
  });
});

describe('the address links point to', () => {
  it('defaults to the local web app in development', () => {
    expect(loadConfig(base).PUBLIC_WEB_URL).toBe('http://localhost:3000');
  });

  it('refuses a local address in production, so a reminder never links to localhost', () => {
    const prod = { ...base, NODE_ENV: 'production', WA_PROVIDER: 'wazap', WA_WAZAP_URL: 'https://w.example', WA_WAZAP_TOKEN: 't', WA_WAZAP_SESSION_ID: 's' };
    expect(() => loadConfig(prod)).toThrow(/PUBLIC_WEB_URL/);
    expect(loadConfig({ ...prod, PUBLIC_WEB_URL: 'https://bakulanku.id' }).PUBLIC_WEB_URL).toBe('https://bakulanku.id');
  });
});

describe('the keys that open stores\' sealed WhatsApp keys (W-07d 3c)', () => {
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });

  it('is optional, and means no store session can be used', () => {
    expect(loadConfig(base).WA_SEAL_PRIVATE_KEYS).toEqual({});
  });

  it('takes version:base64 entries, several at once, and the PEM forms too once they are decoded', () => {
    const b64 = Buffer.from(privateKey).toString('base64');
    expect(Object.keys(loadConfig({ ...base, WA_SEAL_PRIVATE_KEYS: `1:${b64}, 2:${b64}` }).WA_SEAL_PRIVATE_KEYS)).toEqual(['1', '2']);
  });

  it.each(['bukan json', '1:bukan-kunci', 'nol:abc', '1:', '{"1":"x"}'])('refuses %s without echoing it', (value) => {
    let message = '';
    try { loadConfig({ ...base, WA_SEAL_PRIVATE_KEYS: value }); } catch (error) { message = String((error as Error).message); }
    expect(message).toContain('WA_SEAL_PRIVATE_KEYS');
    expect(message).not.toContain('bukan-kunci');
  });

  it('refuses the same version twice', () => {
    const b64 = Buffer.from(privateKey).toString('base64');
    expect(() => loadConfig({ ...base, WA_SEAL_PRIVATE_KEYS: `1:${b64},1:${b64}` })).toThrow(/WA_SEAL_PRIVATE_KEYS/);
  });

  it('wants the platform WAZAP address on https in production, because a store key travels to it', () => {
    const prod = { ...base, NODE_ENV: 'production', PUBLIC_WEB_URL: 'https://bakulanku.id', WA_PROVIDER: 'wazap', WA_WAZAP_TOKEN: 't', WA_WAZAP_SESSION_ID: 's' };
    expect(() => loadConfig({ ...prod, WA_WAZAP_URL: 'http://wazap.example/api' })).toThrow(/https/);
    expect(loadConfig({ ...prod, WA_WAZAP_URL: 'https://wazap.example/api' }).WA_WAZAP_URL).toBe('https://wazap.example/api');
    expect(loadConfig({ ...base, WA_PROVIDER: 'wazap', WA_WAZAP_URL: 'http://localhost:9000', WA_WAZAP_TOKEN: 't', WA_WAZAP_SESSION_ID: 's' }).WA_WAZAP_URL).toBe('http://localhost:9000');
  });
});
