/** Migration 0057: backup schedule and retention settings, and the verification request on a backup row. */
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withContext } from '../src/context';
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

const causeOf = (promise: Promise<unknown>) =>
  promise.then(() => 'allowed', (error: { cause?: Error }) => error.cause?.message ?? String(error));
const asAdmin = <T>(work: (tx: Parameters<Parameters<typeof withContext>[2]>[0]) => Promise<T>) =>
  withContext(t.app.db, { userId: adminId }, work as never) as Promise<T>;
const change = (set: string) => asAdmin((tx) => tx.execute(sql.raw(`update pengaturan_cadangan set ${set}`)));

describe('pengaturan_cadangan', () => {
  it('has one row with the schedule that ran before it existed', async () => {
    const [row] = (await t.owner.db.select().from(s.backupSettings));
    expect(row).toMatchObject({
      id: 1, enabled: true, times: ['01:30', '11:30', '18:30'],
      keepAllDays: 3, keepDailyDays: 17, keepWeeklyDays: 73, keepLatest: 2,
    });
  });

  it('is read and changed by a platform admin only', async () => {
    const seenBy = (userId?: string) => withContext(t.app.db, { userId }, (tx) => tx.select().from(s.backupSettings));
    expect(await seenBy(adminId)).toHaveLength(1);
    expect(await seenBy(ownerId)).toHaveLength(0);
    expect(await seenBy(undefined)).toHaveLength(0);
    const asOwner = await withContext(t.app.db, { userId: ownerId }, (tx) =>
      tx.update(s.backupSettings).set({ enabled: false }).returning());
    expect(asOwner).toHaveLength(0);
    expect((await t.owner.db.select().from(s.backupSettings))[0]!.enabled).toBe(true);
  });

  it('lets the application change the choices but not what the server scripts report, and neither add nor remove the row', async () => {
    const saved = await asAdmin((tx) => tx.update(s.backupSettings)
      .set({ times: ['02:00'], keepLatest: 3, changedBy: adminId, changedAt: new Date() }).returning());
    expect(saved[0]).toMatchObject({ times: ['02:00'], keepLatest: 3 });
    expect(await causeOf(change('penjadwal_hidup_pada = now()'))).toMatch(/permission denied/);
    expect(await causeOf(change('ruang_disk_bebas_bytes = 1'))).toMatch(/permission denied/);
    expect(await causeOf(asAdmin((tx) => tx.execute(sql`delete from pengaturan_cadangan`)))).toMatch(/permission denied/);
    expect(await causeOf(asAdmin((tx) => tx.execute(sql`insert into pengaturan_cadangan (id) values (2)`)))).toMatch(/permission denied/);
    await t.owner.db.execute(sql`update pengaturan_cadangan set jam_jalan = '{01:30,11:30,18:30}', simpan_terbaru = 2`);
  });

  it.each([
    ['no time', "jam_jalan = '{}'"],
    ['seven times', "jam_jalan = '{01:00,02:00,03:00,04:00,05:00,06:00,07:00}'"],
    ['a time that is not a time', "jam_jalan = '{25:00}'"],
    ['a time without leading zero', "jam_jalan = '{1:30}'"],
    ['keeping every backup for 0 days', 'simpan_semua_hari = 0'],
    ['keeping daily ones for no longer than all ones', 'simpan_harian_hari = 3'],
    ['keeping weekly ones for no longer than daily ones', 'simpan_mingguan_hari = 17'],
    ['keeping only 1 newest', 'simpan_terbaru = 1'],
    ['keeping weekly ones for over a year', 'simpan_mingguan_hari = 366'],
  ])('refuses %s', async (_name, set) => {
    expect(await causeOf(change(set))).toMatch(/violates check constraint/);
  });
});

describe('verification request on a backup row', () => {
  const record = (values: Partial<typeof s.databaseBackups.$inferInsert> = {}) =>
    t.owner.db.insert(s.databaseBackups).values({ kind: 'harian', status: 'berhasil', fileName: 'x.dump', ...values }).returning();
  const verify = (id: string, userId: string | undefined = adminId) => withContext(t.app.db, { userId }, (tx) =>
    tx.update(s.databaseBackups).set({ verifyStatus: 'diminta', verifyRequestedBy: userId ?? null })
      .where(sql`${s.databaseBackups.id} = ${id}`).returning());

  it('is asked by an admin for a good backup whose file is still there', async () => {
    const [row] = await record();
    expect(await verify(row!.id, ownerId)).toHaveLength(0);
    const asked = await verify(row!.id);
    expect(asked[0]).toMatchObject({ verifyStatus: 'diminta', verifyRequestedBy: adminId });
  });

  it('is one at a time', async () => {
    const [other] = await record();
    expect(await causeOf(verify(other!.id))).toMatch(/cadangan_database_satu_verifikasi/);
  });

  it('is not asked for a failed backup, nor one whose file was removed, and can be asked again after a result', async () => {
    await t.owner.db.execute(sql`update cadangan_database set verifikasi_status = 'lolos'`);
    const [failed] = await record({ status: 'gagal', fileName: null });
    const [removed] = await record({ removedAt: new Date() });
    expect(await verify(failed!.id)).toHaveLength(0);
    expect(await verify(removed!.id)).toHaveLength(0);
    const [again] = await t.owner.db.select().from(s.databaseBackups).where(sql`verifikasi_status = 'lolos'`).limit(1);
    expect(await verify(again!.id)).toHaveLength(1);
  });

  it('cannot be given a result by the application', async () => {
    await t.owner.db.execute(sql`update cadangan_database set verifikasi_status = null`);
    const [row] = await record();
    const give = (set: string) => asAdmin((tx) => tx.execute(sql.raw(`update cadangan_database set ${set} where id = '${row!.id}'`)));
    expect(await causeOf(give("verifikasi_status = 'lolos'"))).toMatch(/violates row-level security|permission denied/);
    expect(await causeOf(give("sha256 = 'abc'"))).toMatch(/permission denied/);
    expect(await causeOf(give('berkas_dihapus_pada = now()'))).toMatch(/permission denied/);
  });
});
