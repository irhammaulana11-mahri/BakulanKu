/**
 * T28: the second factor of platform admins. RFC 6238 (SHA-1, 6 digits, 30 seconds), which every authenticator app
 * reads. A key is stored encrypted; it is set up only by the server command (admin-cli), never over the web.
 */
import { SESSION_RULES } from '@bakulanku/shared';
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { schema as s, type Database } from '@bakulanku/db';
import { eq } from 'drizzle-orm';
import type { Redis } from 'ioredis';

export const TOTP_ATTEMPTS = 5;
export const TOTP_LOCK_SECONDS = 15 * 60;
/** How long a proven code keeps the admin pages open: the longest an admin session lives (W-17), so never the binding limit. */
export const ADMIN_TOTP_HOURS = SESSION_RULES.admin.maxHours;

export const totpIsFresh = (provenAt: Date | null, now: Date) =>
  provenAt !== null && now.getTime() - provenAt.getTime() < ADMIN_TOTP_HOURS * 3_600_000;

export function totpCode(key: Buffer, step: number): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const digest = createHmac('sha1', key).update(counter).digest();
  const offset = digest[digest.length - 1]! & 0x0f;
  return String((digest.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}

/** The time step the code belongs to, allowing a phone clock half a minute off; null when it matches none. */
export function matchingStep(key: Buffer, code: string, now: Date): number | null {
  const current = Math.floor(now.getTime() / 30_000);
  const given = Buffer.from(code);
  for (const step of [current, current - 1, current + 1]) {
    const expected = Buffer.from(totpCode(key, step));
    if (given.length === expected.length && timingSafeEqual(given, expected)) return step;
  }
  return null;
}

export function base32(bytes: Buffer): string {
  const bits = [...bytes].map((byte) => byte.toString(2).padStart(8, '0')).join('');
  return (bits.match(/.{1,5}/g) ?? []).map((group) => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'[parseInt(group.padEnd(5, '0'), 2)]).join('');
}

/** What an authenticator app needs. The label carries no phone number. */
export const otpauthUri = (key: Buffer, account: string) =>
  `otpauth://totp/BakulanKu:${encodeURIComponent(account)}?secret=${base32(key)}&issuer=BakulanKu`;

function cipherKey(secret: string): Buffer {
  if (secret.length < 32) throw new Error('The TOTP encryption key must be at least 32 characters');
  return createHash('sha256').update(secret).digest();
}

/** AES-256-GCM: a random 12-byte nonce, the 16-byte tag, then the ciphertext, in base64. */
export function sealKey(secret: string, key: Buffer): string {
  const nonce = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', cipherKey(secret), nonce);
  const body = Buffer.concat([cipher.update(key), cipher.final()]);
  return Buffer.concat([nonce, cipher.getAuthTag(), body]).toString('base64');
}

export function openKey(secret: string, sealed: string): Buffer {
  const bytes = Buffer.from(sealed, 'base64');
  const decipher = createDecipheriv('aes-256-gcm', cipherKey(secret), bytes.subarray(0, 12), { authTagLength: 16 });
  decipher.setAuthTag(bytes.subarray(12, 28));
  return Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]);
}

/**
 * Gives a user a new key and closes whatever the old one had opened. Needs the table owner's connection:
 * the application's role may not add or replace keys.
 */
export async function setTotpKey(db: Database, secret: string, userId: string): Promise<Buffer> {
  const key = randomBytes(20);
  const sealed = sealKey(secret, key);
  await db.transaction(async (tx) => {
    await tx.insert(s.adminTotp).values({ userId, sealedKey: sealed })
      .onConflictDoUpdate({ target: s.adminTotp.userId, set: { sealedKey: sealed, lastStep: null, createdAt: new Date() } });
    await tx.update(s.sessions).set({ totpAt: null }).where(eq(s.sessions.userId, userId));
  });
  return key;
}

export interface TotpGateOptions {
  redis: Redis;
  /** TOTP_ENCRYPTION_KEY, at least 32 characters. */
  secret: string;
  keyPrefix?: string;
}

export function createTotpGate({ redis, secret, keyPrefix = 'totp:' }: TotpGateOptions) {
  cipherKey(secret);
  return {
    open: (sealed: string) => openKey(secret, sealed),
    /** Counts an attempt before it is checked, so parallel guesses cannot slip through. */
    async allow(userId: string): Promise<boolean> {
      const key = `${keyPrefix}${userId}`;
      const results = await redis.multi().incr(key).expire(key, TOTP_LOCK_SECONDS, 'NX').exec();
      return Number(results![0]![1]) <= TOTP_ATTEMPTS;
    },
    async passed(userId: string): Promise<void> {
      await redis.del(`${keyPrefix}${userId}`);
    },
  };
}
export type TotpGate = ReturnType<typeof createTotpGate>;
