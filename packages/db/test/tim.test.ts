/** Migration 0062: workers (`pekerja`) and their attendance (`absensi`): isolation between stalls, what an employee may write, and the guards. */
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withContext } from '../src/context';
import * as s from '../src/schema';
import { createStoreWithData, createUser } from './fixtures';
import { createTestDatabase, type TestDatabase } from './setup';

let t: TestDatabase;
let A: Awaited<ReturnType<typeof createStoreWithData>>;
let B: typeof A;
let staffUserId: string;
let linked: { id: string };
let plain: { id: string };
let otherStore: { id: string };

const owner = (store: typeof A) => ({ userId: store.owner.id, storeId: store.storeId });
const staff = () => ({ userId: staffUserId, storeId: A.storeId });
const rejects = async (promise: Promise<unknown>, pattern: RegExp) => {
  const error = await promise.then(() => null, (e: Error & { cause?: Error }) => e);
  expect(error, 'expected the database to reject').not.toBeNull();
  expect(`${error!.message} ${error!.cause?.message ?? ''}`).toMatch(pattern);
};
const worker = (storeId: string, values: Partial<typeof s.workers.$inferInsert> = {}) =>
  t.owner.db.insert(s.workers).values({ storeId, name: 'Pekerja Uji', task: 'helper', workDays: [1, 2, 3, 4, 5, 6], ...values }).returning().then((r) => r[0]!);
const day = (workerId: string, storeId: string, values: Partial<typeof s.attendance.$inferInsert> = {}) =>
  ({ storeId, workerId, date: '2026-12-24', status: 'hadir' as const, recordedBy: A.owner.id, source: 'pemilik' as const, ...values });

beforeAll(async () => {
  t = await createTestDatabase();
  const [market] = await t.owner.db.insert(s.markets).values({ name: 'Pasar', city: 'Kota' }).returning();
  A = await createStoreWithData(t.owner.db, 'tim-a', market!.id);
  B = await createStoreWithData(t.owner.db, 'tim-b', market!.id);
  staffUserId = (await createUser(t.owner.db, 'Karyawan A')).id;
  await t.owner.db.insert(s.memberships).values({ userId: staffUserId, storeId: A.storeId, role: 'karyawan' });
  linked = await worker(A.storeId, { name: 'Sri Terhubung', userId: staffUserId });
  plain = await worker(A.storeId, { name: 'Tono Tanpa Akun' });
  otherStore = await worker(B.storeId, { name: 'Pekerja Toko B' });
});
afterAll(async () => t?.drop());

describe('isolation between stalls', () => {
  it('lets an owner see the workers and the attendance of their own stall only', async () => {
    await t.owner.db.insert(s.attendance).values([day(plain.id, A.storeId), day(otherStore.id, B.storeId, { recordedBy: B.owner.id })]);
    const seen = await withContext(t.app.db, owner(A), async (tx) => ({
      workers: await tx.select().from(s.workers), days: await tx.select().from(s.attendance),
    }));
    expect(seen.workers.map((w) => w.name).sort()).toEqual(['Sri Terhubung', 'Tono Tanpa Akun']);
    expect(seen.days.map((d) => d.workerId)).toEqual([plain.id]);
  });

  it('refuses an owner a worker or a day in another stall', async () => {
    await rejects(withContext(t.app.db, owner(A), (tx) => tx.insert(s.workers).values({ storeId: B.storeId, name: 'Masuk Paksa', task: 'helper', workDays: [1] })), /row-level security|violates/);
    await rejects(withContext(t.app.db, owner(A), (tx) => tx.insert(s.attendance).values(day(otherStore.id, B.storeId))), /row-level security|violates|foreign key/);
  });
});

describe('what an employee sees and writes', () => {
  it('sees only their own worker record and their own days, and cannot change workers', async () => {
    const seen = await withContext(t.app.db, staff(), async (tx) => ({ workers: await tx.select().from(s.workers), days: await tx.select().from(s.attendance) }));
    expect(seen.workers.map((w) => w.id)).toEqual([linked.id]);
    expect(seen.days).toEqual([]);
    await rejects(withContext(t.app.db, staff(), (tx) => tx.insert(s.workers).values({ storeId: A.storeId, name: 'Karyawan Menambah', task: 'helper', workDays: [1] })), /row-level security/);
    const changed = await withContext(t.app.db, staff(), (tx) => tx.update(s.workers).set({ task: 'kasir' }).where(eq(s.workers.id, linked.id)).returning());
    expect(changed).toEqual([]);
  });

  it('records their own arrival, and nobody else’s, and not as the owner', async () => {
    const own = { ...day(linked.id, A.storeId, { date: '2026-12-23', recordedBy: staffUserId, source: 'mandiri' as const, clockIn: new Date('2026-12-23T00:30:00Z') }) };
    await withContext(t.app.db, staff(), (tx) => tx.insert(s.attendance).values(own));
    await rejects(withContext(t.app.db, staff(), (tx) => tx.insert(s.attendance).values({ ...own, workerId: plain.id })), /row-level security/);
    await rejects(withContext(t.app.db, staff(), (tx) => tx.insert(s.attendance).values({ ...own, date: '2026-12-22', source: 'pemilik' })), /row-level security/);
    await rejects(withContext(t.app.db, staff(), (tx) => tx.insert(s.attendance).values({ ...own, date: '2026-12-22', recordedBy: A.owner.id })), /row-level security/);
  });

  it('may only fill in the departure of their own present day, once', async () => {
    const mine = and(eq(s.attendance.workerId, linked.id), eq(s.attendance.date, '2026-12-23'));
    await withContext(t.app.db, staff(), (tx) => tx.update(s.attendance).set({ clockOut: new Date('2026-12-23T09:00:00Z') }).where(mine));
    await rejects(withContext(t.app.db, staff(), (tx) => tx.update(s.attendance).set({ clockOut: new Date('2026-12-23T10:00:00Z') }).where(mine)), /cannot be changed/);
    await rejects(withContext(t.app.db, staff(), (tx) => tx.update(s.attendance).set({ status: 'izin' }).where(mine)), /cannot be changed/);
    await rejects(withContext(t.app.db, staff(), (tx) => tx.update(s.attendance).set({ clockIn: new Date('2026-12-23T01:00:00Z') }).where(mine)), /cannot be changed/);
  });

  it('cannot fill in the departure of a day the owner wrote as sick leave', async () => {
    await t.owner.db.insert(s.attendance).values(day(linked.id, A.storeId, { date: '2026-12-21', status: 'sakit' }));
    await rejects(withContext(t.app.db, staff(), (tx) => tx.update(s.attendance).set({ clockOut: new Date() })
      .where(and(eq(s.attendance.workerId, linked.id), eq(s.attendance.date, '2026-12-21')))), /cannot be changed/);
  });
});

describe('what the owner may do, and what nobody may', () => {
  it('lets the owner change a day, and the change stamps the time', async () => {
    const [before] = await t.owner.db.select().from(s.attendance).where(and(eq(s.attendance.workerId, plain.id), eq(s.attendance.date, '2026-12-24')));
    await new Promise((r) => setTimeout(r, 20));
    const [after] = await withContext(t.app.db, owner(A), (tx) => tx.update(s.attendance).set({ status: 'izin', note: 'Ada acara' }).where(eq(s.attendance.id, before!.id)).returning());
    expect(after).toMatchObject({ status: 'izin', note: 'Ada acara' });
    expect(after!.updatedAt.getTime()).toBeGreaterThan(before!.updatedAt.getTime());
  });

  it('has no way to delete a worker or a day', async () => {
    await rejects(withContext(t.app.db, owner(A), (tx) => tx.delete(s.attendance).where(eq(s.attendance.workerId, plain.id))), /permission denied/);
    await rejects(withContext(t.app.db, owner(A), (tx) => tx.delete(s.workers).where(eq(s.workers.id, plain.id))), /permission denied/);
  });
});

describe('the rules of the data', () => {
  it('links one account to one worker per stall, but the same employee may work in two stalls', async () => {
    await rejects(worker(A.storeId, { name: 'Dobel Akun', userId: staffUserId }), /pekerja_user_unik/);
    await expect(worker(B.storeId, { name: 'Sri di Lapak B', userId: staffUserId })).resolves.toMatchObject({ storeId: B.storeId });
  });
  it('wants a name of 2 to 80 characters, a task of 1 to 40, and working days from 1 to 7', async () => {
    await rejects(worker(A.storeId, { name: 'X' }), /pekerja_nama/);
    await rejects(worker(A.storeId, { name: 'Nama Wajar', task: 'x'.repeat(41) }), /pekerja_tugas/);
    await rejects(worker(A.storeId, { name: 'Nama Wajar', workDays: [] }), /pekerja_hari/);
    await rejects(worker(A.storeId, { name: 'Nama Wajar', workDays: [0, 1] }), /pekerja_hari/);
    await rejects(worker(A.storeId, { name: 'Nama Wajar', workDays: [8] }), /pekerja_hari/);
  });
  it('keeps one day per worker, a known status, and a departure no earlier than the arrival', async () => {
    await rejects(t.owner.db.insert(s.attendance).values(day(plain.id, A.storeId)), /absensi_satu_hari/);
    await rejects(t.owner.db.insert(s.attendance).values(day(plain.id, A.storeId, { date: '2026-12-10', status: 'cuti' as never })), /absensi_status/);
    await rejects(t.owner.db.insert(s.attendance).values(day(plain.id, A.storeId, { date: '2026-12-11', clockIn: new Date('2026-12-11T09:00:00Z'), clockOut: new Date('2026-12-11T08:00:00Z') })), /absensi_jam/);
  });
});
