/**
 * Passwords of platform admins. scrypt from Node (no dependency), the OWASP minimum cost (N=2^17, r=8, p=1), a random salt
 * per password, and a constant-time comparison. A stored hash looks like `scrypt$N$r$p$salt$hash` (base64), so the cost can
 * be raised later and old hashes still verify.
 */
import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';

const COST = { N: 2 ** 17, r: 8, p: 1 } as const;
const KEY_LENGTH = 64;
const MAX_MEMORY = 256 * 1024 * 1024;
export const MIN_PASSWORD_LENGTH = 14;

const derive = (password: string, salt: Buffer, cost: { N: number; r: number; p: number }) => new Promise<Buffer>((resolve, reject) => {
  scrypt(password.normalize('NFKC'), salt, KEY_LENGTH, { ...cost, maxmem: MAX_MEMORY }, (error, key) => (error ? reject(error) : resolve(key)));
});

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await derive(password, salt, COST);
  return ['scrypt', COST.N, COST.r, COST.p, salt.toString('base64'), key.toString('base64')].join('$');
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [kind, n, r, p, salt, hash] = stored.split('$');
  if (kind !== 'scrypt' || !n || !r || !p || !salt || !hash) return false;
  const expected = Buffer.from(hash, 'base64');
  const key = await derive(password, Buffer.from(salt, 'base64'), { N: Number(n), r: Number(r), p: Number(p) });
  return key.length === expected.length && timingSafeEqual(key, expected);
}

let dummy: Promise<string> | undefined;
/** Run when the e-mail is unknown, so an answer takes as long as one for a real admin. Always false. */
export async function spendPasswordTime(password: string): Promise<false> {
  dummy ??= hashPassword('tidak-pernah-dipakai-untuk-masuk');
  await verifyPassword(password, await dummy);
  return false;
}

const COMMON = new Set([
  'passwordpassword', 'password123456', 'katasandi12345', 'katasandiadmin', 'bakulanku12345', 'bakulankuadmin', 'adminadminadmin',
  '12345678901234', '123456789012345', 'qwertyuiopasdf', 'qwertyqwertyqwerty', 'iloveyouiloveyou', 'abcdefghijklmn', 'abcdefghijklmnop',
]);

/** Why a password is not accepted, in plain Indonesian; null when it is fine. */
export function passwordProblem(password: string, email: string): string | null {
  if (password.length < MIN_PASSWORD_LENGTH) return `Kata sandi paling sedikit ${MIN_PASSWORD_LENGTH} karakter.`;
  const lower = password.toLowerCase();
  const local = email.split('@')[0]!.toLowerCase();
  if (lower === email.toLowerCase() || (local.length >= 5 && lower.includes(local))) {
    return 'Kata sandi tidak boleh memuat nama surel Anda.';
  }
  if (new Set(password).size < 5 || COMMON.has(lower)) return 'Kata sandi terlalu mudah ditebak. Pakai kalimat panjang yang hanya Anda tahu.';
  return null;
}
