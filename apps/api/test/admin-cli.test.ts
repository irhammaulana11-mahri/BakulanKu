/** T09: making a platform admin from the command line. */
import { execFile } from 'node:child_process';
import path from 'node:path';
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as s from '../../../packages/db/src/schema';
import { createUser } from '../../../packages/db/test/fixtures';
import { createTestDatabase, type TestDatabase } from '../../../packages/db/test/setup';
import { verifyPassword } from '../src/admin-password';
import { createPlatformAdmin, ensureAdminTotp, parseAdminArgs, resetAdminTotp, setAdminCredentials } from '../src/admin-cli';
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
    expect(parseAdminArgs(['--', '--phone', '0812 3456 7001', '--name', ' Admin Satu ', '--email', ' Admin@Contoh.ID ']))
      .toEqual({ phone: '+6281234567001', name: 'Admin Satu', email: 'admin@contoh.id' });
  });

  it.each([
    ['a bad number', ['--phone', '123', '--name', 'Admin']],
    ['no name', ['--phone', '081234567001', '--email', 'a@b.id']],
    ['no e-mail', ['--phone', '081234567001', '--name', 'Admin']],
    ['a bad e-mail', ['--phone', '081234567001', '--name', 'Admin', '--email', 'bukan-surel']],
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

  const run = (args: string[], env: Record<string, string> = { TOTP_ENCRYPTION_KEY: TOTP_KEY }, stdin = '') => {
    const api = path.resolve(import.meta.dirname, '..');
    const child = execFile(path.join(api, 'node_modules/.bin/tsx'), ['src/admin-cli.ts', ...args],
      { cwd: api, env: { ...process.env, TOTP_ENCRYPTION_KEY: '', ...env, DATABASE_MIGRATION_URL: t.ownerUrl } });
    // The password is read from the terminal (here a pipe), never from an argument.
    child.stdin?.end(stdin);
    return new Promise<{ stdout: string; stderr: string }>((resolve, reject) => {
      let stdout = '', stderr = '';
      child.stdout?.on('data', (d) => { stdout += d; });
      child.stderr?.on('data', (d) => { stderr += d; });
      child.on('close', (code) => (code === 0 ? resolve({ stdout, stderr }) : reject(Object.assign(new Error(`exit ${code}`), { stdout, stderr }))));
    });
  };
  const PASSWORD = 'kuda-hijau-menyeberang-jalan';
  const twice = `${PASSWORD}\n${PASSWORD}\n`;

  it('refuses to start without the encryption key, before changing anything', async () => {
    await expect(run(['--', '--phone', '081234567005', '--name', 'Admin Lima', '--email', 'lima@contoh.id'], {})).rejects.toMatchObject({
      stderr: expect.stringContaining('TOTP_ENCRYPTION_KEY'),
    });
    expect(await userWith('+6281234567005')).toBeUndefined();
    // One tsx process: starting it alone takes a few seconds, but past the 20 s default when the whole workspace is tested at once.
  }, 90_000);

  it('runs from the command line, shows the key once and never the number', async () => {
    const { stdout } = await run(['--', '--phone', '081234567004', '--name', 'Admin Empat', '--email', 'empat@contoh.id'], undefined, twice);
    expect(stdout).not.toContain(PASSWORD);
    expect(stdout).toContain('Admin Empat');
    expect(stdout).not.toMatch(/81234567004/);
    const user = await userWith('+6281234567004');
    expect(user).toMatchObject({ isPlatformAdmin: true });
    expect(stdout).toContain(base32((await storedKey(user!.id))!));
    expect(stdout).toContain('otpauth://totp/BakulanKu:');

    const again = await run(['--', '--phone', '081234567004', '--name', 'Admin Empat', '--email', 'empat@contoh.id'], undefined, twice);
    expect(again.stdout).not.toContain('otpauth://');
    const reset = await run(['--reset-totp', '--', '--phone', '081234567004']);
    expect(reset.stdout).toContain(base32((await storedKey(user!.id))!));
    expect(reset.stdout).not.toMatch(/81234567004/);
    // Three separate tsx processes in a row: well under the limit alone (about 9 s), but over the 20 s default when the
    // whole workspace is tested in parallel, which made the local gate fail by chance.
  }, 90_000);
});

describe('credentials', () => {
  it('stores a hash (never the password), audits without it, and ends the sessions of that admin', async () => {
    const { id } = await createPlatformAdmin(t.owner.db, { phone: '+6281234567050', name: 'Admin Sandi' });
    const [session] = await t.owner.db.insert(s.sessions).values({ userId: id, tokenHash: 'tok-sandi', policy: 'admin', expiresAt: new Date(Date.now() + 3600_000) }).returning();
    await setAdminCredentials(t.owner.db, id, 'sandi@contoh.id', 'kuda-hijau-menyeberang-jalan');
    const [row] = await t.owner.db.select().from(s.adminCredentials).where(eq(s.adminCredentials.userId, id));
    expect(row!.passwordHash).not.toContain('kuda-hijau');
    expect(await verifyPassword('kuda-hijau-menyeberang-jalan', row!.passwordHash)).toBe(true);
    const [after] = await t.owner.db.select().from(s.sessions).where(eq(s.sessions.id, session!.id));
    expect(after!.revokedAt).not.toBeNull();
    const audit = (await auditFor(id)).find((a) => a.action === 'admin_platform.sandi_diatur');
    expect(audit).toBeDefined();
    expect(JSON.stringify(audit)).not.toContain('kuda-hijau');
  }, 30_000);

  it('replaces a password and clears a lock, and refuses a weak one or a user who is not an admin', async () => {
    const { id } = await createPlatformAdmin(t.owner.db, { phone: '+6281234567051', name: 'Admin Dua' });
    await setAdminCredentials(t.owner.db, id, 'dua@contoh.id', 'kuda-hijau-menyeberang-jalan');
    await t.owner.db.update(s.adminCredentials).set({ failedStreak: 3, lockedUntil: new Date(Date.now() + 600_000) }).where(eq(s.adminCredentials.userId, id));
    await setAdminCredentials(t.owner.db, id, 'dua@contoh.id', 'sapi-biru-menari-di-hujan');
    const [row] = await t.owner.db.select().from(s.adminCredentials).where(eq(s.adminCredentials.userId, id));
    expect(row).toMatchObject({ failedStreak: 0, lockedUntil: null });
    expect(await verifyPassword('sapi-biru-menari-di-hujan', row!.passwordHash)).toBe(true);
    await expect(setAdminCredentials(t.owner.db, id, 'dua@contoh.id', 'pendek')).rejects.toThrow(/14 karakter/);
    const plain = await createUser(t.owner.db, 'Biasa');
    await expect(setAdminCredentials(t.owner.db, plain.id, 'biasa@contoh.id', 'kuda-hijau-menyeberang-jalan')).rejects.toThrow(/bukan admin/);
  }, 30_000);
});
