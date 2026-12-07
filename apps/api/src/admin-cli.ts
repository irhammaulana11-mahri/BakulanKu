/**
 * Makes a WhatsApp number a platform admin:
 *   pnpm --filter @bakulanku/api admin:create -- --phone 0812… --name "Nama"
 *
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

const OUTCOME_TEXT = {
  created: 'Admin platform baru dibuat',
  promoted: 'Pengguna yang sudah ada sekarang jadi admin platform',
  unchanged: 'Pengguna ini sudah admin platform, tidak ada yang diubah',
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let input: AdminInput;
  try {
    input = parseAdminArgs(process.argv.slice(2));
  } catch (error) {
    const detail = error instanceof z.ZodError ? error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')
      : (error as Error).message;
    console.error(`Isian tidak lengkap atau salah (${detail}).\nCara pakai: admin:create -- --phone 08xxxxxxxxxx --name "Nama"`);
    process.exit(1);
  }
  const url = process.env.DATABASE_MIGRATION_URL;
  if (!url) {
    console.error('DATABASE_MIGRATION_URL belum diisi.');
    process.exit(1);
  }
  const { pool, db } = createDb(url);
  try {
    const result = await createPlatformAdmin(db, input);
    // The phone number is never printed: terminal output often ends up in logs.
    console.log(`${OUTCOME_TEXT[result.outcome]}: ${result.name} (id ${result.id}).`);
  } finally {
    await pool.end();
  }
}
