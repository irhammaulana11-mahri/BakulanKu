/** T09: making a platform admin from the command line. */
import { execFile } from 'node:child_process';
import path from 'node:path';
import { promisify } from 'node:util';
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as s from '../../../packages/db/src/schema';
import { createUser } from '../../../packages/db/test/fixtures';
import { createTestDatabase, type TestDatabase } from '../../../packages/db/test/setup';
import { createPlatformAdmin, parseAdminArgs } from '../src/admin-cli';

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

  it('runs from the command line without printing the number', async () => {
    const api = path.resolve(import.meta.dirname, '..');
    const { stdout } = await promisify(execFile)(path.join(api, 'node_modules/.bin/tsx'),
      ['src/admin-cli.ts', '--', '--phone', '081234567004', '--name', 'Admin Empat'],
      { cwd: api, env: { ...process.env, DATABASE_MIGRATION_URL: t.ownerUrl } });
    expect(stdout).toContain('Admin Empat');
    expect(stdout).not.toMatch(/81234567004/);
    expect(await userWith('+6281234567004')).toMatchObject({ isPlatformAdmin: true });
  });
});
