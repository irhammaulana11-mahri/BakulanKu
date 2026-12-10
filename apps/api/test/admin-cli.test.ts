/** T09: making a platform admin from the command line. */
import { execFile } from 'node:child_process';
import path from 'node:path';
import { promisify } from 'node:util';
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as s from '../../../packages/db/src/schema';
import { createUser } from '../../../packages/db/test/fixtures';
import { createTestDatabase, type TestDatabase } from '../../../packages/db/test/setup';
import { createPlatformAdmin, ensureAdminTotp, parseAdminArgs, resetAdminTotp } from '../src/admin-cli';
import { base32, openKey } from '../src/totp';

const TOTP_KEY = 'test-totp-encryption-key-long-enough-123';
const storedKey = async (userId: string) => {
  const [row] = await t.owner.db.select().from(s.adminTotp).where(eq(s.adminTotp.userId, userId));
  return row && openKey(TOTP_KEY, row.sealedKey);
};

let t: TestDatabase;
beforeAll(async () => { t = await createTestDatabase(); });
afterAll(() => t?.drop());

const userWith = async (phone: string) => (await t.owner.db.select().from(s.users).where(eq(s.users.phone, phone)))[0];
const auditFor = (userId: string) => t.owner.db.select().from(s.auditLogs)
  .where(and(eq(s.auditLogs.objectType, 'pengguna'), eq(s.auditLogs.objectId, userId)));

describe('reading the arguments', () => {
  it('normalises the number and accepts the separator pnpm passes on', () => {
    expect(parseAdminArgs(['--', '--phone', '0812 3456 7001', '--name', ' Admin Satu ']))
      .toEqual({ phone: '+6281234567001', name: 'Admin Satu' });
  });

  it.each([
    ['a bad number', ['--phone', '123', '--name', 'Admin']],
    ['no name', ['--phone', '081234567001']],
    ['an unknown option', ['--phone', '081234567001', '--name', 'Admin', '--super', 'ya']],
  ])('refuses %s', (_label, argv) => {
    expect(() => parseAdminArgs(argv)).toThrow();
  });
});

describe('creating a platform admin', () => {
  it('creates a new user as admin and records it in the audit log', async () => {
    const result = await createPlatformAdmin(t.owner.db, { phone: '+6281234567002', name: 'Admin Dua' });
    expect(result).toMatchObject({ outcome: 'created', name: 'Admin Dua' });
    expect(await userWith('+6281234567002')).toMatchObject({ id: result.id, name: 'Admin Dua', isPlatformAdmin: true });
    expect(await auditFor(result.id)).toMatchObject([{
      action: 'admin_platform.ditetapkan', category: 'akun', actorUserId: null, actorRole: 'sistem',
      detail: { via: 'cli', outcome: 'created' },
    }]);
  });

  it('promotes an existing user and keeps their name', async () => {
    const user = await createUser(t.owner.db, 'Bu Sri');
    const result = await createPlatformAdmin(t.owner.db, { phone: user.phone, name: 'Nama Lain' });
    expect(result).toMatchObject({ id: user.id, outcome: 'promoted', name: 'Bu Sri' });
    expect(await userWith(user.phone)).toMatchObject({ name: 'Bu Sri', isPlatformAdmin: true });
    expect(await auditFor(user.id)).toHaveLength(1);
  });

  it('changes nothing for someone who is already an admin', async () => {
    const admin = await createUser(t.owner.db, 'Admin Lama', true);
    expect(await createPlatformAdmin(t.owner.db, { phone: admin.phone, name: 'Admin Lama' }))
      .toMatchObject({ outcome: 'unchanged' });
    expect(await auditFor(admin.id)).toEqual([]);
  });

  it('cannot be done with the application connection', async () => {
    await expect(createPlatformAdmin(t.app.db, { phone: '+6281234567003', name: 'Admin Tiga' })).rejects.toThrow();
    expect(await userWith('+6281234567003')).toBeUndefined();
  });

  it('gives an admin an authenticator key once, and records it', async () => {
    const admin = await createUser(t.owner.db, 'Admin Kunci', true);
    const key = await ensureAdminTotp(t.owner.db, TOTP_KEY, admin.id);
    expect(key).toEqual(await storedKey(admin.id));
    expect(await ensureAdminTotp(t.owner.db, TOTP_KEY, admin.id)).toBeNull();
    expect(await storedKey(admin.id)).toEqual(key);
    expect(await auditFor(admin.id)).toMatchObject([{ action: 'admin_platform.totp_dibuat', actorRole: 'sistem' }]);
  });

  it('replaces the key on request, for admins only', async () => {
    const admin = await createUser(t.owner.db, 'Admin Ganti', true);
    const first = await ensureAdminTotp(t.owner.db, TOTP_KEY, admin.id);
    const reset = await resetAdminTotp(t.owner.db, TOTP_KEY, admin.phone);
    expect(reset.name).toBe('Admin Ganti');
    expect(reset.key).not.toEqual(first);
    expect(await storedKey(admin.id)).toEqual(reset.key);
    const person = await createUser(t.owner.db, 'Bukan Admin');
    await expect(resetAdminTotp(t.owner.db, TOTP_KEY, person.phone)).rejects.toThrow('bukan admin');
    expect(await storedKey(person.id)).toBeUndefined();
  });

  const run = (args: string[], env: Record<string, string> = { TOTP_ENCRYPTION_KEY: TOTP_KEY }) => {
    const api = path.resolve(import.meta.dirname, '..');
    return promisify(execFile)(path.join(api, 'node_modules/.bin/tsx'), ['src/admin-cli.ts', ...args],
      { cwd: api, env: { ...process.env, TOTP_ENCRYPTION_KEY: '', ...env, DATABASE_MIGRATION_URL: t.ownerUrl } });
  };

  it('refuses to start without the encryption key, before changing anything', async () => {
    await expect(run(['--', '--phone', '081234567005', '--name', 'Admin Lima'], {})).rejects.toMatchObject({
      stderr: expect.stringContaining('TOTP_ENCRYPTION_KEY'),
    });
    expect(await userWith('+6281234567005')).toBeUndefined();
    // One tsx process: starting it alone takes a few seconds, but past the 20 s default when the whole workspace is tested at once.
  }, 90_000);

  it('runs from the command line, shows the key once and never the number', async () => {
    const { stdout } = await run(['--', '--phone', '081234567004', '--name', 'Admin Empat']);
    expect(stdout).toContain('Admin Empat');
    expect(stdout).not.toMatch(/81234567004/);
    const user = await userWith('+6281234567004');
    expect(user).toMatchObject({ isPlatformAdmin: true });
    expect(stdout).toContain(base32((await storedKey(user!.id))!));
    expect(stdout).toContain('otpauth://totp/BakulanKu:');

    const again = await run(['--', '--phone', '081234567004', '--name', 'Admin Empat']);
    expect(again.stdout).not.toContain('otpauth://');
    const reset = await run(['--reset-totp', '--', '--phone', '081234567004']);
    expect(reset.stdout).toContain(base32((await storedKey(user!.id))!));
    expect(reset.stdout).not.toMatch(/81234567004/);
    // Three separate tsx processes in a row: well under the limit alone (about 9 s), but over the 20 s default when the
    // whole workspace is tested in parallel, which made the local gate fail by chance.
  }, 90_000);
});
