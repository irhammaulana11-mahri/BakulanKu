/**
 * Makes a WhatsApp number a platform admin:
 *   pnpm --filter @bakulanku/api admin:create -- --phone 0812… --name "Nama"
 *   pnpm --filter @bakulanku/api admin:reset-totp -- --phone 0812…
 *
 * Both print the authenticator key (TOTP) when a new one is made; that is the only time it is shown.
 * Uses DATABASE_MIGRATION_URL (the table owner). The application's role cannot create users or grant admin
 * rights, by design, so this is an operator tool run on the server, never part of the API.
 */
import { userInfo } from 'node:os';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { createDb, schema as s, type Database } from '@bakulanku/db';
import { phoneSchema } from '@bakulanku/shared';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { base32, otpauthUri, setTotpKey } from './totp';

const inputSchema = z.object({ phone: phoneSchema, name: z.string().trim().min(2).max(80) });
export type AdminInput = z.infer<typeof inputSchema>;

export function parseAdminArgs(argv: string[]): AdminInput {
  const { values } = parseArgs({
    args: argv.filter((arg) => arg !== '--'),
    options: { phone: { type: 'string' }, name: { type: 'string' } },
    strict: true,
  });
  return inputSchema.parse(values);
}

export function parseResetArgs(argv: string[]) {
  const { values } = parseArgs({ args: argv.filter((arg) => arg !== '--'), options: { phone: { type: 'string' } }, strict: true });
  return inputSchema.pick({ phone: true }).parse(values);
}

export async function createPlatformAdmin(db: Database, input: AdminInput) {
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
  const rest = argv.filter((arg) => arg !== '--reset-totp');
  let input: AdminInput | { phone: string };
  try {
    input = reset ? parseResetArgs(rest) : parseAdminArgs(rest);
  } catch (error) {
    const detail = error instanceof z.ZodError ? error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')
      : (error as Error).message;
    fail(`Isian tidak lengkap atau salah (${detail}).\nCara pakai: ${reset
      ? 'admin:reset-totp -- --phone 08xxxxxxxxxx' : 'admin:create -- --phone 08xxxxxxxxxx --name "Nama"'}`);
  }
  const url = process.env.DATABASE_MIGRATION_URL || fail('DATABASE_MIGRATION_URL belum diisi.');
  const secret = process.env.TOTP_ENCRYPTION_KEY ?? '';
  if (secret.length < 32) fail('TOTP_ENCRYPTION_KEY belum diisi (minimal 32 karakter, sama dengan yang dipakai API).');
  const { pool, db } = createDb(url);
  try {
    // The phone number is never printed: terminal output often ends up in logs.
    if (reset) {
      const { name, key } = await resetAdminTotp(db, secret, input.phone);
      console.log(`Kunci lama tidak berlaku lagi untuk ${name}.`);
      showKey(key, name);
    } else {
      const result = await createPlatformAdmin(db, input as AdminInput);
      console.log(`${OUTCOME_TEXT[result.outcome]}: ${result.name} (id ${result.id}).`);
      const key = await ensureAdminTotp(db, secret, result.id);
      if (key) showKey(key, result.name);
    }
  } finally {
    await pool.end();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main(process.argv.slice(2)).catch((error: Error) => fail(error.message));
}
