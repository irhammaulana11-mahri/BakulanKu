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

export const MAX_PASSWORD_LENGTH = 200;

/** At most two hashes at once (each holds 128 MiB): more logins wait in line instead of exhausting the server's memory. */
let running = 0;
const waiting: (() => void)[] = [];
async function slot<T>(work: () => Promise<T>): Promise<T> {
  if (running >= 2) await new Promise<void>((resolve) => waiting.push(resolve));
  running += 1;
  try {
    return await work();
  } finally {
    running -= 1;
    waiting.shift()?.();
  }
}

const derive = (password: string, salt: Buffer, cost: { N: number; r: number; p: number }) => slot(() => new Promise<Buffer>((resolve, reject) => {
  scrypt(password.normalize('NFKC'), salt, KEY_LENGTH, { ...cost, maxmem: MAX_MEMORY }, (error, key) => (error ? reject(error) : resolve(key)));
}));

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await derive(password, salt, COST);
  return ['scrypt', COST.N, COST.r, COST.p, salt.toString('base64'), key.toString('base64')].join('$');
}

/** False for a wrong password and for anything that is not a hash we made; it never throws on bad stored data. */
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  if (password.length > MAX_PASSWORD_LENGTH) return false;
  const parts = stored.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const [N, r, p] = [Number(parts[1]), Number(parts[2]), Number(parts[3])];
  const ok = Number.isSafeInteger(N) && Number.isSafeInteger(r) && Number.isSafeInteger(p)
    && N >= 2 ** 14 && N <= 2 ** 18 && (N & (N - 1)) === 0 && r >= 1 && r <= 16 && p >= 1 && p <= 4;
  if (!ok) return false;
  try {
    const expected = Buffer.from(parts[5]!, 'base64');
    const key = await derive(password, Buffer.from(parts[4]!, 'base64'), { N, r, p });
    return key.length === expected.length && timingSafeEqual(key, expected);
  } catch {
    return false;
  }
}

/** A hash made once, so a check for an unknown e-mail costs one hash, like one for a real admin. */
const DUMMY_HASH = 'scrypt$131072$8$1$lJsmZaxBi7fkfB7aPxMsEA==$FB6XLkZwlZoMqIyna6exyd+8tvJOIxgkijmYcKwcTUghkMh+KkkcpSSwnnDaMuUP/PPjau4Q8SzPZUtLyTdgLQ==';
/** Run when the e-mail is unknown, so an answer takes as long as one for a real admin. Always false. */
export async function spendPasswordTime(password: string): Promise<false> {
  await verifyPassword(password, DUMMY_HASH);
  return false;
}

const COMMON = new Set([
  'passwordpassword', 'password123456', 'katasandi12345', 'katasandiadmin', 'bakulanku12345', 'bakulankuadmin', 'adminadminadmin',
  '12345678901234', '123456789012345', 'qwertyuiopasdf', 'qwertyqwertyqwerty', 'iloveyouiloveyou', 'abcdefghijklmn', 'abcdefghijklmnop',
]);

/** Why a password is not accepted, in plain Indonesian; null when it is fine. */
export function passwordProblem(password: string, email: string): string | null {
  if (password.length < MIN_PASSWORD_LENGTH) return `Kata sandi paling sedikit ${MIN_PASSWORD_LENGTH} karakter.`;
  if (password.length > MAX_PASSWORD_LENGTH) return `Kata sandi paling banyak ${MAX_PASSWORD_LENGTH} karakter.`;
  const lower = password.toLowerCase();
  const local = email.split('@')[0]!.toLowerCase();
  if (lower === email.toLowerCase() || (local.length >= 5 && lower.includes(local))) {
    return 'Kata sandi tidak boleh memuat nama surel Anda.';
  }
  if (new Set(password).size < 5 || COMMON.has(lower)) return 'Kata sandi terlalu mudah ditebak. Pakai kalimat panjang yang hanya Anda tahu.';
  return null;
}
