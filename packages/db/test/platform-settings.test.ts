/** T31: one row of platform settings. Anyone may read it; only a platform admin may change it, and it is audited. */
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withContext, type DbContext } from '../src/context';
import * as s from '../src/schema';
import { createStoreWithData, createUser } from './fixtures';
import { createTestDatabase, type TestDatabase } from './setup';

let t: TestDatabase;
let adminId: string;
let ownerId: string;

beforeAll(async () => {
  t = await createTestDatabase();
  const [market] = await t.owner.db.insert(s.markets).values({ name: 'Pasar', city: 'Kota' }).returning();
  adminId = (await createUser(t.owner.db, 'Admin', true)).id;
  ownerId = (await createStoreWithData(t.owner.db, 'toko-a', market!.id)).owner.id;
});
afterAll(async () => t?.drop());

const read = (context: DbContext) =>
  withContext(t.app.db, context, (tx) => tx.select().from(s.platformSettings));
const save = (userId: string | undefined, supportPhone: string | null) =>
  withContext(t.app.db, { userId }, (tx) => tx.update(s.platformSettings)
    .set({ supportPhone, updatedBy: userId ?? null, updatedAt: new Date() }).returning());
const audits = () =>
  t.owner.db.select().from(s.auditLogs).where(eq(s.auditLogs.action, 'platform.nomor_bantuan_diubah'));
const causeOf = (promise: Promise<unknown>) =>
  promise.then(() => 'allowed', (error: { cause?: Error }) => error.cause?.message ?? String(error));

describe('pengaturan_platform', () => {
  it('has one row without a number, readable by anyone', async () => {
    const rows = await read({});
    expect(rows).toHaveLength(1);
    expect(rows[0]!.supportPhone).toBeNull();
  });

  it('cannot be changed by a visitor or a store owner', async () => {
    expect(await save(undefined, '+6281234567890')).toHaveLength(0);
    expect(await save(ownerId, '+6281234567890')).toHaveLength(0);
    expect((await read({}))[0]!.supportPhone).toBeNull();
  });

  it('gives the application no way to add or remove rows', async () => {
    const insert = withContext(t.app.db, { userId: adminId },
      (tx) => tx.execute(sql`insert into pengaturan_platform (id) values (false)`));
    const remove = withContext(t.app.db, { userId: adminId },
      (tx) => tx.execute(sql`delete from pengaturan_platform`));
    expect(await causeOf(insert)).toMatch(/permission denied/);
    expect(await causeOf(remove)).toMatch(/permission denied/);
  });

  it('records one audit entry per change made by an admin, none when nothing changes', async () => {
    expect(await save(adminId, '+6281234567890')).toHaveLength(1);
    await save(adminId, '+6281234567890');
    const entries = await audits();
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      actorUserId: adminId, actorRole: 'admin_platform', category: 'pengaturan',
      detail: { sebelum: null, sesudah: '+6281234567890' },
    });
  });

  it('refuses a number that is not an Indonesian mobile number', async () => {
    expect(await causeOf(save(adminId, '021555'))).toMatch(/pengaturan_nomor_valid/);
  });

  it('records the footer profile change in its own audit entry, only when it changes', async () => {
    const set = (values: Partial<typeof s.platformSettings.$inferInsert>) => withContext(t.app.db, { userId: adminId },
      (tx) => tx.update(s.platformSettings).set({ ...values, updatedBy: adminId, updatedAt: new Date() }).returning());
    const profileAudits = () => t.owner.db.select().from(s.auditLogs).where(eq(s.auditLogs.action, 'platform.profil_diubah'));
    expect(await set({ appName: 'BakulanKu', description: 'Digitalisasi lapak pasar.', picEmail: 'pic@contoh.id' })).toHaveLength(1);
    await set({ appName: 'BakulanKu' });
    const entries = await profileAudits();
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      actorUserId: adminId, actorRole: 'admin_platform', category: 'pengaturan',
      detail: { sebelum: { nama_aplikasi: null }, sesudah: { nama_aplikasi: 'BakulanKu', email_pic: 'pic@contoh.id' } },
    });
  });

  it('refuses a profile that breaks the limits, and no visitor or owner can write it', async () => {
    const set = (userId: string | undefined, values: Partial<typeof s.platformSettings.$inferInsert>) => withContext(t.app.db, { userId },
      (tx) => tx.update(s.platformSettings).set({ ...values, updatedBy: userId ?? null }).returning());
    expect(await causeOf(set(adminId, { picEmail: 'tanpa-at' }))).toMatch(/pengaturan_email_valid/);
    expect(await causeOf(set(adminId, { appName: 'X' }))).toMatch(/pengaturan_nama_valid/);
    expect(await causeOf(set(adminId, { description: 'pendek' }))).toMatch(/pengaturan_deskripsi_valid/);
    expect(await set(undefined, { appName: 'Palsu' })).toHaveLength(0);
    expect(await set(ownerId, { appName: 'Palsu' })).toHaveLength(0);
    expect((await read({}))[0]!.appName).toBe('BakulanKu');
  });
});
