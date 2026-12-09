/**
 * Hybrid sealing of a store's WhatsApp API key (W-07d 3c). The API seals with a public key and cannot open what it sealed:
 * only the worker holds the private key. A fresh AES-256-GCM key encrypts the secret, and that key is wrapped with RSA-OAEP
 * (SHA-256). The store and the key version are bound in twice, as the GCM additional data and as the OAEP label, so a sealed
 * value copied to another store's row, or relabelled with another version, does not open.
 *
 * Layout: 1 byte format (1) | 2 bytes length of the wrapped key | wrapped key | 12 bytes IV | 16 bytes tag | ciphertext.
 */
import { constants, createCipheriv, createDecipheriv, createPrivateKey, createPublicKey, randomBytes, publicEncrypt, privateDecrypt } from 'node:crypto';

const FORMAT = 1;
const MIN_RSA_BITS = 2048;

const bind = (storeId: string, version: number) => Buffer.from(`bakulanku-wa:${storeId}:${version}`);

/**
 * Accepts a PEM as is, written on one line with `\n` escapes, or as base64 of the PEM (the form deploy files use: an .env
 * value read by systemd must not hold quotes, backslashes or newlines).
 */
export const normalizePem = (value: string) => {
  const trimmed = value.trim();
  if (!trimmed.includes('-----BEGIN')) return Buffer.from(trimmed, 'base64').toString('utf8').trim();
  return trimmed.replace(/\\n/g, '\n');
};

/** Parses and checks a public key: RSA, at least 2048 bits. Throws without echoing the input. */
export function parsePublicKey(pem: string) {
  let key;
  try {
    key = createPublicKey(normalizePem(pem));
  } catch {
    throw new Error('The WhatsApp sealing public key is not a valid PEM key');
  }
  if (key.asymmetricKeyType !== 'rsa' || (key.asymmetricKeyDetails?.modulusLength ?? 0) < MIN_RSA_BITS) {
    throw new Error(`The WhatsApp sealing key must be RSA of at least ${MIN_RSA_BITS} bits`);
  }
  return key;
}

export function parsePrivateKey(pem: string) {
  let key;
  try {
    key = createPrivateKey(normalizePem(pem));
  } catch {
    throw new Error('The WhatsApp sealing private key is not a valid PEM key');
  }
  if (key.asymmetricKeyType !== 'rsa' || (key.asymmetricKeyDetails?.modulusLength ?? 0) < MIN_RSA_BITS) {
    throw new Error(`The WhatsApp sealing key must be RSA of at least ${MIN_RSA_BITS} bits`);
  }
  return key;
}

export interface SealContext { storeId: string; version: number }

export function sealSecret(secret: string, publicKeyPem: string, { storeId, version }: SealContext): Buffer {
  const publicKey = parsePublicKey(publicKeyPem);
  const dataKey = randomBytes(32);
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', dataKey, iv);
  cipher.setAAD(bind(storeId, version));
  const ciphertext = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
  const wrapped = publicEncrypt(
    { key: publicKey, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256', oaepLabel: bind(storeId, version) }, dataKey,
  );
  const header = Buffer.alloc(3);
  header[0] = FORMAT;
  header.writeUInt16BE(wrapped.length, 1);
  return Buffer.concat([header, wrapped, iv, cipher.getAuthTag(), ciphertext]);
}

/** Thrown when a sealed value cannot be opened. The message never carries the sealed bytes or the secret. */
export class SealError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SealError';
  }
}

export function openSecret(sealed: Buffer, privateKeyPem: string, { storeId, version }: SealContext): string {
  try {
    if (sealed.length < 3 + 12 + 16 || sealed[0] !== FORMAT) throw new SealError('Unknown sealed format');
    const wrappedLength = sealed.readUInt16BE(1);
    // Refuse a cut or inflated value before any private-key work.
    if (wrappedLength === 0 || sealed.length < 3 + wrappedLength + 12 + 16) throw new SealError('Unknown sealed format');
    const wrapped = sealed.subarray(3, 3 + wrappedLength);
    const iv = sealed.subarray(3 + wrappedLength, 15 + wrappedLength);
    const tag = sealed.subarray(15 + wrappedLength, 31 + wrappedLength);
    const ciphertext = sealed.subarray(31 + wrappedLength);
    const dataKey = privateDecrypt(
      { key: parsePrivateKey(privateKeyPem), padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256', oaepLabel: bind(storeId, version) }, wrapped,
    );
    const decipher = createDecipheriv('aes-256-gcm', dataKey, iv);
    decipher.setAAD(bind(storeId, version));
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
  } catch (error) {
    if (error instanceof SealError) throw error;
    // Wrong key, wrong store, wrong version or damage all look the same from outside, on purpose.
    throw new SealError('The sealed value could not be opened');
  }
}
