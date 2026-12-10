/**
 * Makes a WhatsApp number a platform admin:
 *   pnpm --filter @bakulanku/api admin:create -- --phone 0812… --name "Nama" --email nama@contoh.id
 *   pnpm --filter @bakulanku/api admin:set-password -- --email nama@contoh.id
 *   pnpm --filter @bakulanku/api admin:reset-totp -- --phone 0812…
 *
 * An admin signs in with e-mail, password and authenticator code (never the phone number). The password is asked on the
 * terminal (not echoed, never an argument, never printed). The commands that make a new authenticator key print it once.
 * Uses DATABASE_MIGRATION_URL (the table owner). The application's role cannot create users or grant admin
 * rights, by design, so this is an operator tool run on the server, never part of the API.
 */
import { userInfo } from 'node:os';
import { createInterface } from 'node:readline';
import { Writable } from 'node:stream';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { createDb, schema as s, type Database } from '@bakulanku/db';
import { phoneSchema } from '@bakulanku/shared';
import { and, eq, isNull } from 'drizzle-orm';
import { z } from 'zod';
import { hashPassword, passwordProblem } from './admin-password';
import { base32, otpauthUri, setTotpKey } from './totp';

const emailSchema = z.string().trim().toLowerCase().email().max(120);
const inputSchema = z.object({ phone: phoneSchema, name: z.string().trim().min(2).max(80), email: emailSchema });
export type AdminInput = z.infer<typeof inputSchema>;

export function parseAdminArgs(argv: string[]): AdminInput {
  const { values } = parseArgs({
    args: argv.filter((arg) => arg !== '--'),
    options: { phone: { type: 'string' }, name: { type: 'string' }, email: { type: 'string' } },
    strict: true,
  });
  return inputSchema.parse(values);
}

export function parseResetArgs(argv: string[]) {
  const { values } = parseArgs({ args: argv.filter((arg) => arg !== '--'), options: { phone: { type: 'string' } }, strict: true });
  return inputSchema.pick({ phone: true }).parse(values);
}

export function parsePasswordArgs(argv: string[]) {
  const { values } = parseArgs({ args: argv.filter((arg) => arg !== '--'), options: { email: { type: 'string' } }, strict: true });
  return z.object({ email: emailSchema }).parse(values);
}

/**
 * Sets (or replaces) the e-mail and password of an admin. Replacing a password ends every session of that admin, so a
 * stolen session does not outlive the change. The password is hashed here and never written anywhere else.
 */
export async function setAdminCredentials(db: Database, userId: string, rawEmail: string, password: string) {
  const email = emailSchema.parse(rawEmail);
  const problem = passwordProblem(password, email);
  if (problem) throw new Error(problem);
  const hash = await hashPassword(password);
  await db.transaction(async (tx) => {
    const [user] = await tx.select().from(s.users).where(eq(s.users.id, userId));
    if (!user?.isPlatformAdmin) throw new Error('Pengguna ini bukan admin platform.');
    await tx.insert(s.adminCredentials).values({ userId, email, passwordHash: hash })
      .onConflictDoUpdate({ target: s.adminCredentials.userId, set: { email, passwordHash: hash, passwordChangedAt: new Date(), failedStreak: 0, lockedUntil: null } });
    await tx.update(s.sessions).set({ revokedAt: new Date() }).where(and(eq(s.sessions.userId, userId), isNull(s.sessions.revokedAt)));
    await tx.insert(s.auditLogs).values({
      actorUserId: null, actorRole: 'sistem', action: 'admin_platform.sandi_diatur', category: 'akun',
      objectType: 'pengguna', objectId: userId, detail: { via: 'cli', operator: userInfo().username },
    });
  });
}

let prompt: { rl: ReturnType<typeof createInterface>; lines: AsyncIterator<string> } | undefined;
const closePrompt = () => prompt?.rl.close();

/** Reads one line on the terminal without echoing it; from a pipe it reads the next line. One reader serves every question. */
async function askSecret(question: string): Promise<string> {
  const tty = Boolean(process.stdin.isTTY);
  prompt ??= (() => {
    const rl = createInterface({ input: process.stdin, output: tty ? new Writable({ write: (_c, _e, done) => done() }) : undefined, terminal: tty });
    return { rl, lines: rl[Symbol.asyncIterator]() };
  })();
  process.stdout.write(question);
  const answer = tty
    ? await new Promise<string>((resolve) => prompt!.rl.question('', resolve))
    : (await prompt.lines.next()).value ?? '';
  if (tty) process.stdout.write('\n');
  return answer;
}

export async function createPlatformAdmin(db: Database, input: Pick<AdminInput, 'phone' | 'name'>) {
  return db.transaction(async (tx) => {
    const [existing] = await tx.select().from(s.users).where(eq(s.users.phone, input.phone)).for('update');
    if (existing?.isPlatformAdmin) return { id: existing.id, name: existing.name, outcome: 'unchanged' as const };
    // An existing user keeps their own name.
    const [user] = existing
      ? await tx.update(s.users).set({ isPlatformAdmin: true }).where(eq(s.users.id, existing.id)).returning()
      : await tx.insert(s.users).values({ name: input.name, phone: input.phone, isPlatformAdmin: true }).returning();
    const outcome = existing ? 'promoted' as const : 'created' as const;
    await tx.insert(s.auditLogs).values({
      actorUserId: null, actorRole: 'sistem', action: 'admin_platform.ditetapkan', category: 'akun',
      objectType: 'pengguna', objectId: user!.id, detail: { via: 'cli', outcome, operator: userInfo().username },
    });
    return { id: user!.id, name: user!.name, outcome };
  });
}

async function recordNewKey(db: Database, userId: string) {
  await db.insert(s.auditLogs).values({
    actorUserId: null, actorRole: 'sistem', action: 'admin_platform.totp_dibuat', category: 'akun',
    objectType: 'pengguna', objectId: userId, detail: { via: 'cli', operator: userInfo().username },
  });
}

/** A key for an admin who has none yet; null when there already is one, so running `admin:create` again is harmless. */
export async function ensureAdminTotp(db: Database, secret: string, userId: string): Promise<Buffer | null> {
  const [existing] = await db.select().from(s.adminTotp).where(eq(s.adminTotp.userId, userId));
  if (existing) return null;
  const key = await setTotpKey(db, secret, userId);
  await recordNewKey(db, userId);
  return key;
}

/** For a lost or replaced phone. */
export async function resetAdminTotp(db: Database, secret: string, phone: string) {
  const [user] = await db.select().from(s.users).where(eq(s.users.phone, phone));
  if (!user?.isPlatformAdmin) throw new Error('Nomor ini bukan admin platform.');
  const key = await setTotpKey(db, secret, user.id);
  await recordNewKey(db, user.id);
  return { name: user.name, key };
}

const showKey = (key: Buffer, name: string) => console.log(`
Tambahkan ke aplikasi authenticator (Google Authenticator, Aegis, dan sejenisnya). Hanya ditampilkan sekali.
  Kunci (ketik manual): ${base32(key)}
  Atau buka tautan ini di HP: ${otpauthUri(key, name)}
`);

const OUTCOME_TEXT = {
  created: 'Admin platform baru dibuat',
  promoted: 'Pengguna yang sudah ada sekarang jadi admin platform',
  unchanged: 'Pengguna ini sudah admin platform, tidak ada yang diubah',
};

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

async function main(argv: string[]) {
  const reset = argv.includes('--reset-totp');
  const setPassword = argv.includes('--set-password');
  const rest = argv.filter((arg) => arg !== '--reset-totp' && arg !== '--set-password');
  let input: AdminInput | { phone: string } | { email: string };
  try {
    input = reset ? parseResetArgs(rest) : setPassword ? parsePasswordArgs(rest) : parseAdminArgs(rest);
  } catch (error) {
    const detail = error instanceof z.ZodError ? error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')
      : (error as Error).message;
    fail(`Isian tidak lengkap atau salah (${detail}).\nCara pakai: ${reset
      ? 'admin:reset-totp -- --phone 08xxxxxxxxxx' : setPassword ? 'admin:set-password -- --email nama@contoh.id'
        : 'admin:create -- --phone 08xxxxxxxxxx --name "Nama" --email nama@contoh.id'}`);
  }
  const url = process.env.DATABASE_MIGRATION_URL || fail('DATABASE_MIGRATION_URL belum diisi.');
  const secret = process.env.TOTP_ENCRYPTION_KEY ?? '';
  if (secret.length < 32) fail('TOTP_ENCRYPTION_KEY belum diisi (minimal 32 karakter, sama dengan yang dipakai API).');
  const { pool, db } = createDb(url);
  try {
    // The phone number and the password are never printed: terminal output often ends up in logs.
    if (reset) {
      const { name, key } = await resetAdminTotp(db, secret, (input as { phone: string }).phone);
      console.log(`Kunci lama tidak berlaku lagi untuk ${name}.`);
      showKey(key, name);
    } else if (setPassword) {
      const { email } = input as { email: string };
      const [credential] = await db.select().from(s.adminCredentials).where(eq(s.adminCredentials.email, email));
      if (!credential) fail('Surel ini belum terdaftar sebagai admin. Pakai admin:create dulu.');
      const password = await askSecret('Kata sandi baru: ');
      if (password !== await askSecret('Ulangi kata sandi baru: ')) fail('Kedua isian tidak sama.');
      await setAdminCredentials(db, credential.userId, email, password);
      console.log('Kata sandi diganti. Semua sesi admin ini berakhir.');
    } else {
      const created = input as AdminInput;
      // Ask for the password first: a typo must not leave an admin without credentials.
      const password = await askSecret('Kata sandi: ');
      if (password !== await askSecret('Ulangi kata sandi: ')) fail('Kedua isian tidak sama.');
      const problem = passwordProblem(password, created.email);
      if (problem) fail(problem);
      const result = await createPlatformAdmin(db, created);
      console.log(`${OUTCOME_TEXT[result.outcome]}: ${result.name} (id ${result.id}).`);
      await setAdminCredentials(db, result.id, created.email, password);
      console.log('Surel dan kata sandi disimpan.');
      const key = await ensureAdminTotp(db, secret, result.id);
      if (key) showKey(key, result.name);
    }
  } finally {
    closePrompt();
    await pool.end();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main(process.argv.slice(2)).catch((error: Error & { cause?: Error & { code?: string } }) => {
    // The database driver wraps the real reason ("relation does not exist", "permission denied") in `cause`.
    const reason = error.cause ? ` Penyebab: ${error.cause.message}${error.cause.code === '42P01' ? ' (migrasi belum dijalankan: jalankan pnpm db:migrate)' : ''}` : '';
    fail(`${error.message.split('\n')[0]}${reason}`.replace(/values \(.*$/, '').trim());
  });
}
