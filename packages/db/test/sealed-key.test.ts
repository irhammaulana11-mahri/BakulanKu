/** W-07d 3c-2: the store's WhatsApp key is sealed with a public key; only the private key opens it, and only for the same store and version. */
import { generateKeyPairSync } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { openSecret, parsePublicKey, SealError, sealSecret } from '../src/sealed-key';

const pair = () => {
  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
  return { publicKey, privateKey };
};
const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const keys = pair();
const SECRET = 'wz_live_abcdef0123456789-rahasia';

describe('sealing', () => {
  it('opens with the private key for the same store and version', () => {
    expect(openSecret(sealSecret(SECRET, keys.publicKey, { storeId: A, version: 1 }), keys.privateKey, { storeId: A, version: 1 })).toBe(SECRET);
  });

  it('gives a different value every time, and does not contain the secret', () => {
    const one = sealSecret(SECRET, keys.publicKey, { storeId: A, version: 1 });
    const two = sealSecret(SECRET, keys.publicKey, { storeId: A, version: 1 });
    expect(one.equals(two)).toBe(false);
    expect(one.includes(Buffer.from(SECRET))).toBe(false);
  });

  it('does not open for another store (a value copied between rows)', () => {
    const sealed = sealSecret(SECRET, keys.publicKey, { storeId: A, version: 1 });
    expect(() => openSecret(sealed, keys.privateKey, { storeId: B, version: 1 })).toThrow(SealError);
  });

  it('does not open under another key version', () => {
    const sealed = sealSecret(SECRET, keys.publicKey, { storeId: A, version: 1 });
    expect(() => openSecret(sealed, keys.privateKey, { storeId: A, version: 2 })).toThrow(SealError);
  });

  it('does not open with another private key', () => {
    const sealed = sealSecret(SECRET, keys.publicKey, { storeId: A, version: 1 });
    expect(() => openSecret(sealed, pair().privateKey, { storeId: A, version: 1 })).toThrow(SealError);
  });

  it('does not open when a byte is changed, or when it is cut short', () => {
    const sealed = sealSecret(SECRET, keys.publicKey, { storeId: A, version: 1 });
    const damaged = Buffer.from(sealed);
    damaged[damaged.length - 1] = damaged.at(-1)! ^ 1;
    expect(() => openSecret(damaged, keys.privateKey, { storeId: A, version: 1 })).toThrow(SealError);
    expect(() => openSecret(sealed.subarray(0, 20), keys.privateKey, { storeId: A, version: 1 })).toThrow(SealError);
  });

  it('refuses a value with an empty or oversized wrapped-key length, or cut after the wrapped key', () => {
    const sealed = sealSecret(SECRET, keys.publicKey, { storeId: A, version: 1 });
    const empty = Buffer.from(sealed); empty.writeUInt16BE(0, 1);
    const huge = Buffer.from(sealed); huge.writeUInt16BE(60000, 1);
    for (const bad of [empty, huge, sealed.subarray(0, 3 + 256 + 5)]) {
      expect(() => openSecret(bad, keys.privateKey, { storeId: A, version: 1 })).toThrow(SealError);
    }
  });

  it('cannot be opened with the public key, which is all the API has', () => {
    const sealed = sealSecret(SECRET, keys.publicKey, { storeId: A, version: 1 });
    expect(() => openSecret(sealed, keys.publicKey, { storeId: A, version: 1 })).toThrow(SealError);
  });

  it('says nothing about the secret or the sealed bytes when it fails', () => {
    const sealed = sealSecret(SECRET, keys.publicKey, { storeId: A, version: 1 });
    try { openSecret(sealed, pair().privateKey, { storeId: A, version: 1 }); } catch (error) {
      expect(String((error as Error).message) + String((error as Error).stack)).not.toContain(SECRET);
      expect((error as Error).message).toBe('The sealed value could not be opened');
    }
  });

  it('accepts a key written on one line with \\n escapes, as an .env file holds it', () => {
    const oneLine = keys.publicKey.trim().replace(/\n/g, '\\n');
    expect(() => parsePublicKey(oneLine)).not.toThrow();
  });

  it('accepts a key as base64 of the PEM, the form deploy files use', () => {
    expect(() => parsePublicKey(Buffer.from(keys.publicKey).toString('base64'))).not.toThrow();
    const sealed = sealSecret(SECRET, Buffer.from(keys.publicKey).toString('base64'), { storeId: A, version: 1 });
    expect(openSecret(sealed, Buffer.from(keys.privateKey).toString('base64'), { storeId: A, version: 1 })).toBe(SECRET);
  });

  it('refuses a key that is not RSA or is too small, and an invalid one, without echoing it', () => {
    const small = generateKeyPairSync('rsa', { modulusLength: 1024, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
    const ec = generateKeyPairSync('ec', { namedCurve: 'P-256', publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
    expect(() => parsePublicKey(small.publicKey)).toThrow(/at least 2048/);
    expect(() => parsePublicKey(ec.publicKey)).toThrow(/RSA/);
    expect(() => parsePublicKey('rahasia-bukan-kunci')).toThrow(/not a valid PEM/);
    try { parsePublicKey('rahasia-bukan-kunci'); } catch (error) { expect((error as Error).message).not.toContain('rahasia'); }
  });
});
