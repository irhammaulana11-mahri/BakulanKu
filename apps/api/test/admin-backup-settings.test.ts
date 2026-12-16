/**
 * The admin's backup menu, second part: the schedule and retention the admin chooses (the server carries them out), the summary cards,
 * and asking the server to check one backup. The app only stores choices and requests; it never touches the backup folder.
 */
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as s from '../../../packages/db/src/schema';
import { createStoreWithData, createUser } from '../../../packages/db/test/fixtures';
import { createTestDatabase, type TestDatabase } from '../../../packages/db/test/setup';
import { buildApp } from '../src/app';
import { createOtpService } from '../src/otp';
import { createSession } from '../src/session';
import { proveAdmin } from './proven-admin';
import { createTestRedis } from './redis';

const WEB = 'https://bakulanku.test';
let t: TestDatabase;
const r = createTestRedis();
let app: Awaited<ReturnType<typeof buildApp>>;
const cookies: Record<string, string> = {};
const clock = { now: new Date('2026-12-15T05:00:00Z') }; // 12:00 WIB
let ip = 0;

const cookieFor = async (userId: string) => `__Host-bk_session=${(await createSession(t.app.db, userId, clock.now)).token}`;
const call = (method: 'GET' | 'PUT' | 'POST', url: string, cookie?: string, payload?: unknown) =>
  app.inject({ method, url, payload: payload as object, headers: { origin: WEB, ...(cookie ? { cookie } : {}) }, remoteAddress: `10.9.0.${(++ip % 200) + 1}` });
const GOOD = { enabled: true, times: ['02:00', '14:00'], keepAllDays: 5, keepDailyDays: 20, keepWeeklyDays: 80, keepLatest: 3 };
const resetSettings = () => t.owner.db.execute(sql`update pengaturan_cadangan set aktif = true, jam_jalan = '{01:30,11:30,18:30}',
  simpan_semua_hari = 3, simpan_harian_hari = 17, simpan_mingguan_hari = 73, simpan_terbaru = 2, diubah_oleh = null, diubah_pada = null,
  penjadwal_hidup_pada = null, ruang_disk_bebas_bytes = null, ukuran_database_bytes = null`);
const resetBackups = () => t.owner.db.execute(sql`delete from cadangan_database`);
const record = async (values: Partial<typeof s.databaseBackups.$inferInsert> = {}) =>
  (await t.owner.db.insert(s.databaseBackups).values({ kind: 'harian', status: 'berhasil', fileName: 'a.dump', sizeBytes: 1000, ...values }).returning())[0]!;
const auditOf = async (action: string) => (await t.owner.db.select().from(s.auditLogs)).filter((a) => a.action === action);

beforeAll(async () => {
  t = await createTestDatabase();
  const otp = createOtpService({ redis: r.redis, secret: 'test-secret-that-is-long-enough-123456', keyPrefix: r.prefix, deliver: async () => {} });
  app = await buildApp({ services: { db: t.app.db, otp, now: () => clock.now }, allowedOrigins: [WEB] });
  await app.ready();
  const [market] = await t.owner.db.insert(s.markets).values({ name: 'Pasar', city: 'Kota' }).returning();
  const store = await createStoreWithData(t.owner.db, 'lapak', market!.id);
  cookies.admin = await proveAdmin(t, await cookieFor((await createUser(t.owner.db, 'Admin', true)).id), clock.now);
  cookies.owner = await cookieFor(store.owner.id);
});
afterAll(async () => { await app?.close(); await t?.drop(); await r.close(); });

describe('the schedule and retention settings', () => {
  it('are for a platform admin only', async () => {
    for (const cookie of [undefined, cookies.owner]) {
      const code = cookie ? 403 : 401;
      expect((await call('GET', '/v1/admin/backups/settings', cookie)).statusCode).toBe(code);
      expect((await call('PUT', '/v1/admin/backups/settings', cookie, GOOD)).statusCode).toBe(code);
    }
  });

  it('start as the schedule that ran before the menu could change it', async () => {
    await resetSettings();
    const res = await call('GET', '/v1/admin/backups/settings', cookies.admin);
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toEqual({
      enabled: true, times: ['01:30', '11:30', '18:30'], keepAllDays: 3, keepDailyDays: 17, keepWeeklyDays: 73, keepLatest: 2, changedAt: null,
    });
  });

  it('are saved, show who changed them when, and are audited with the before and after', async () => {
    await resetSettings();
    const res = await call('PUT', '/v1/admin/backups/settings', cookies.admin, GOOD);
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toMatchObject({ ...GOOD, changedAt: clock.now.toISOString() });
    expect((await call('GET', '/v1/admin/backups/settings', cookies.admin)).json()).toMatchObject(GOOD);
    const [row] = await t.owner.db.select().from(s.backupSettings);
    expect(row!.changedBy).not.toBeNull();
    const entry = (await auditOf('cadangan.pengaturan_diubah')).at(-1)!;
    expect(entry).toMatchObject({ category: 'pengaturan', result: 'berhasil', actorRole: 'admin_platform', objectType: 'pengaturan_cadangan' });
    expect(entry.detail).toMatchObject({
      sebelum: { times: ['01:30', '11:30', '18:30'], keepLatest: 2 }, sesudah: { times: ['02:00', '14:00'], keepLatest: 3 },
    });
  });

  it('can switch the schedule off', async () => {
    await resetSettings();
    const res = await call('PUT', '/v1/admin/backups/settings', cookies.admin, { ...GOOD, enabled: false });
    expect(res.json().enabled).toBe(false);
  });

  it('sorts the hours and refuses what the server could not carry out, in words', async () => {
    await resetSettings();
    expect((await call('PUT', '/v1/admin/backups/settings', cookies.admin, { ...GOOD, times: ['18:00', '02:00'] })).json().times).toEqual(['02:00', '18:00']);
    const bad: Array<[string, Record<string, unknown>]> = [
      ['no hours', { times: [] }],
      ['seven hours', { times: ['01:00', '02:00', '03:00', '04:00', '05:00', '06:00', '07:00'] }],
      ['a time that is not a time', { times: ['25:00'] }],
      ['the same hour twice', { times: ['02:00', '02:00'] }],
      ['all-days beyond a month', { keepAllDays: 31 }],
      ['daily not longer than all', { keepAllDays: 10, keepDailyDays: 10 }],
      ['weekly not longer than daily', { keepDailyDays: 30, keepWeeklyDays: 30 }],
      ['fewer than two newest', { keepLatest: 1 }],
      ['an unknown field', { extra: true }],
    ];
    for (const [name, patch] of bad) {
      const res = await call('PUT', '/v1/admin/backups/settings', cookies.admin, { ...GOOD, ...patch });
      expect(res.statusCode, name).toBe(400);
    }
    expect((await call('GET', '/v1/admin/backups/settings', cookies.admin)).json().times).toEqual(['02:00', '18:00']);
  });
});

describe('the summary cards', () => {
  it('says when the schedule runs next, by the hours in WIB', async () => {
    await resetSettings();
    // 12:00 WIB: the next of 01:30, 11:30, 18:30 is 18:30 WIB today = 11:30 UTC.
    expect((await call('GET', '/v1/admin/backups', cookies.admin)).json().summary).toMatchObject({ scheduleEnabled: true, nextRunAt: '2026-12-15T11:30:00.000Z' });
    await t.owner.db.execute(sql`update pengaturan_cadangan set jam_jalan = '{01:30}'`);
    // After the last hour of the day it is the first one tomorrow: 01:30 WIB on the 16th = 18:30 UTC on the 15th.
    expect((await call('GET', '/v1/admin/backups', cookies.admin)).json().summary.nextRunAt).toBe('2026-12-15T18:30:00.000Z');
    await t.owner.db.execute(sql`update pengaturan_cadangan set aktif = false`);
    expect((await call('GET', '/v1/admin/backups', cookies.admin)).json().summary).toMatchObject({ scheduleEnabled: false, nextRunAt: null });
  });

  it('adds up the size of the backups whose file is still there, and shows the disk and database numbers the server wrote', async () => {
    await resetSettings();
    await resetBackups();
    await record({ sizeBytes: 5_000_000 });
    await record({ sizeBytes: 3_000_000 });
    await record({ sizeBytes: 9_000_000, removedAt: new Date() });
    await record({ status: 'gagal', sizeBytes: null, fileName: null });
    await t.owner.db.execute(sql`update pengaturan_cadangan set ruang_disk_bebas_bytes = 120000000000, ukuran_database_bytes = 40000000`);
    const body = (await call('GET', '/v1/admin/backups', cookies.admin)).json();
    expect(body.summary).toMatchObject({ storedBytes: 8_000_000, diskFreeBytes: 120_000_000_000, databaseSizeBytes: 40_000_000 });
    expect(body.items.filter((i: { fileRemoved: boolean }) => i.fileRemoved)).toHaveLength(1);
  });

  it('says the scheduler is not running when it has not reported in for 5 minutes, or never did', async () => {
    await resetSettings();
    const alive = async () => (await call('GET', '/v1/admin/backups', cookies.admin)).json().summary;
    expect(await alive()).toMatchObject({ schedulerAlive: false, schedulerSeenAt: null });
    await t.owner.db.execute(sql`update pengaturan_cadangan set penjadwal_hidup_pada = ${new Date(clock.now.getTime() - 4 * 60_000)}`);
    expect(await alive()).toMatchObject({ schedulerAlive: true });
    await t.owner.db.execute(sql`update pengaturan_cadangan set penjadwal_hidup_pada = ${new Date(clock.now.getTime() - 6 * 60_000)}`);
    expect(await alive()).toMatchObject({ schedulerAlive: false });
  });
});

describe('asking the server to check a backup', () => {
  const verify = (id: string, cookie: string | null = cookies.admin!) => call('POST', `/v1/admin/backups/${id}/verify`, cookie ?? undefined);

  it('is for a platform admin only', async () => {
    await resetBackups();
    const row = await record();
    expect((await verify(row.id, null)).statusCode).toBe(401);
    expect((await verify(row.id, cookies.owner)).statusCode).toBe(403);
  });

  it('records the request for the server and audits who asked; the result is written by the server', async () => {
    await resetBackups();
    const row = await record();
    const res = await verify(row.id);
    expect(res.statusCode, res.body).toBe(202);
    expect(res.json()).toMatchObject({ id: row.id, verification: { status: 'diminta', checkedAt: null, note: null } });
    expect((await auditOf('cadangan.verifikasi_diminta')).at(-1)).toMatchObject({ result: 'berhasil', objectType: 'cadangan_database', objectId: row.id });
    await t.owner.db.execute(sql`update cadangan_database set verifikasi_status = 'lolos', verifikasi_pada = ${clock.now}, verifikasi_catatan = 'Ukuran dan isi cocok'`);
    const listed = (await call('GET', '/v1/admin/backups', cookies.admin)).json().items[0];
    expect(listed.verification).toEqual({ status: 'lolos', checkedAt: clock.now.toISOString(), note: 'Ukuran dan isi cocok' });
    expect((await verify(row.id)).statusCode).toBe(202); // a result may be checked again
  });

  it('refuses a second check while one is waiting or running, and audits the refusal', async () => {
    await resetBackups();
    const [a, b] = [await record(), await record()];
    expect((await verify(a.id)).statusCode).toBe(202);
    const again = await verify(b.id);
    expect(again.statusCode).toBe(409);
    expect(again.json().error.code).toBe('verifikasi_berjalan');
    expect((await auditOf('cadangan.verifikasi_diminta')).filter((e) => e.result === 'ditolak').length).toBeGreaterThanOrEqual(1);
  });

  it('refuses a backup that failed or whose file the rotation removed, and an unknown one', async () => {
    await resetBackups();
    const failed = await record({ status: 'gagal', fileName: null });
    const removed = await record({ removedAt: new Date() });
    for (const row of [failed, removed]) {
      const res = await verify(row.id);
      expect(res.statusCode).toBe(409);
      expect(res.json().error.code).toBe('berkas_tidak_ada');
    }
    expect((await verify(crypto.randomUUID())).statusCode).toBe(404);
    expect((await verify('bukan-uuid')).statusCode).toBe(400);
  });
});
