/**
 * Team stage 1: attendance. The owner writes or corrects any day of any active worker (`tim.kelola`, every change audited with the
 * old and the new). A worker with an account writes only their own Masuk and Pulang (`absensi.mandiri`), on the stall's own day.
 */
import { schema as s, type Transaction } from '@bakulanku/db';
import { ATTENDANCE_STATUSES, type apiSchema } from '@bakulanku/shared';
import { and, asc, desc, eq, gte, lte } from 'drizzle-orm';
import type { z } from 'zod';
import type { Handler } from './auth';
import { context, inStore, M, Refused, type StoreDeps } from './store-scope';

type Day = z.infer<typeof apiSchema.attendanceDay>;
type DayRow = typeof s.attendance.$inferSelect;

const NO_WORKER = { code: 'pekerja_tidak_ada', message: 'Pekerja tidak ditemukan di lapak ini.' };
const NOT_A_WORKER = { code: 'bukan_pekerja', message: 'Anda belum terdaftar sebagai pekerja. Minta pemilik menghubungkan akun Anda.' };
const STOPPED = { code: 'pekerja_nonaktif', message: 'Pekerja ini sudah dinonaktifkan.' };

const shownDay = (row: DayRow): Day => ({
  date: row.date, status: row.status, clockIn: row.clockIn?.toISOString() ?? null, clockOut: row.clockOut?.toISOString() ?? null,
  note: row.note, source: row.source,
});

async function timeZoneOf(tx: Transaction, storeId: string): Promise<string> {
  const [store] = await tx.select({ timezone: s.stores.timezone }).from(s.stores).where(eq(s.stores.id, storeId));
  return store!.timezone;
}

/** First and last day of a "YYYY-MM" month. */
function monthRange(month: string): { first: string; last: string } {
  const [year, number] = month.split('-').map(Number) as [number, number];
  const lastDay = new Date(Date.UTC(year, number, 0)).getUTCDate();
  return { first: `${month}-01`, last: `${month}-${String(lastDay).padStart(2, '0')}` };
}

const emptyCounts = () => Object.fromEntries(ATTENDANCE_STATUSES.map((status) => [status, 0])) as Record<(typeof ATTENDANCE_STATUSES)[number], number>;

export function attendanceHandlers(deps: StoreDeps): Record<string, Handler> {
  /** The worker linked to the signed-in account in this stall. */
  async function ownWorker(tx: Transaction, storeId: string, userId: string) {
    const [worker] = await tx.select().from(s.workers).where(and(eq(s.workers.storeId, storeId), eq(s.workers.userId, userId)));
    if (!worker) throw new Refused(404, NOT_A_WORKER.code, NOT_A_WORKER.message);
    return worker;
  }

  return {
    [`GET ${M}/attendance`]: (request, reply) => inStore(deps, request, reply, async (tx, today) => {
      const { store } = context(request);
      const { month } = request.query as z.infer<typeof apiSchema.attendanceQuery>;
      const { first, last } = monthRange(month);
      const workers = await tx.select().from(s.workers).where(eq(s.workers.storeId, store.storeId))
        .orderBy(desc(s.workers.active), asc(s.workers.name), asc(s.workers.id));
      const days = await tx.select().from(s.attendance)
        .where(and(eq(s.attendance.storeId, store.storeId), gte(s.attendance.date, first), lte(s.attendance.date, last)))
        .orderBy(asc(s.attendance.date));
      return {
        month, today, timeZone: await timeZoneOf(tx, store.storeId),
        workers: workers.map((worker) => {
          const mine = days.filter((day) => day.workerId === worker.id);
          const counts = emptyCounts();
          for (const day of mine) counts[day.status] += 1;
          return { workerId: worker.id, name: worker.name, task: worker.task, active: worker.active, counts, days: mine.map(shownDay) };
        }),
      };
    }),

    [`PUT ${M}/workers/:workerId/attendance/:date`]: async (request, reply) => {
      const { workerId, date } = request.params as { workerId: string; date: string };
      const body = request.body as z.infer<typeof apiSchema.attendanceBody>;
      return inStore(deps, request, reply, async (tx, today) => {
        const { store, userId } = context(request);
        const [worker] = await tx.select().from(s.workers).where(and(eq(s.workers.id, workerId), eq(s.workers.storeId, store.storeId)));
        if (!worker) throw new Refused(404, NO_WORKER.code, NO_WORKER.message);
        if (!worker.active) throw new Refused(409, STOPPED.code, STOPPED.message);
        if (date > today) throw new Refused(400, 'tanggal_depan', 'Absensi tidak bisa dicatat untuk hari yang belum tiba.');
        const clockIn = body.clockIn ? new Date(body.clockIn) : null;
        const clockOut = body.clockOut ? new Date(body.clockOut) : null;
        if (clockIn && clockOut && clockOut < clockIn) throw new Refused(400, 'jam_tidak_masuk_akal', 'Jam pulang tidak boleh lebih awal dari jam masuk.');
        const [before] = await tx.select().from(s.attendance).where(and(eq(s.attendance.workerId, worker.id), eq(s.attendance.date, date))).for('update');
        const values = { status: body.status, clockIn, clockOut, note: body.note ?? null };
        const [row] = before
          ? await tx.update(s.attendance).set(values).where(eq(s.attendance.id, before.id)).returning()
          : await tx.insert(s.attendance).values({ ...values, storeId: store.storeId, workerId: worker.id, date, recordedBy: userId, source: 'pemilik' }).returning();
        const snapshot = (day: DayRow) => ({ status: day.status, clockIn: day.clockIn?.toISOString() ?? null, clockOut: day.clockOut?.toISOString() ?? null, note: day.note });
        await tx.insert(s.auditLogs).values({
          actorUserId: userId, actorRole: store.role, action: 'absensi.catat', category: 'pengaturan', storeId: store.storeId,
          objectType: 'absensi', objectId: row!.id, detail: { workerId: worker.id, date, from: before ? snapshot(before) : null, to: snapshot(row!) },
        });
        return shownDay(row!);
      }, { action: 'absensi.catat', category: 'pengaturan', objectType: 'absensi', objectId: workerId });
    },

    [`GET ${M}/attendance/me`]: (request, reply) => inStore(deps, request, reply, async (tx, today) => {
      const { store, userId } = context(request);
      const worker = await ownWorker(tx, store.storeId, userId);
      const { first, last } = monthRange(today.slice(0, 7));
      const days = await tx.select().from(s.attendance)
        .where(and(eq(s.attendance.workerId, worker.id), gte(s.attendance.date, first), lte(s.attendance.date, last))).orderBy(asc(s.attendance.date));
      const todayRow = days.find((day) => day.date === today);
      return {
        workerId: worker.id, name: worker.name, task: worker.task, today, timeZone: await timeZoneOf(tx, store.storeId),
        todayRecord: todayRow ? shownDay(todayRow) : null, days: days.map(shownDay),
      };
    }),

    [`POST ${M}/attendance/me/clock-in`]: async (request, reply) => inStore(deps, request, reply, async (tx, today) => {
      const { store, userId } = context(request);
      const worker = await ownWorker(tx, store.storeId, userId);
      if (!worker.active) throw new Refused(409, STOPPED.code, STOPPED.message);
      // The day is unique per worker: a second tap, or two taps at once, find the day taken and write nothing.
      const [row] = await tx.insert(s.attendance).values({
        storeId: store.storeId, workerId: worker.id, date: today, status: 'hadir', clockIn: deps.now(), recordedBy: userId, source: 'mandiri',
      }).onConflictDoNothing().returning();
      if (!row) throw new Refused(409, 'sudah_tercatat', 'Hari ini sudah ada catatan absensi untuk Anda.');
      reply.status(201);
      return shownDay(row);
    }),

    [`POST ${M}/attendance/me/clock-out`]: async (request, reply) => inStore(deps, request, reply, async (tx, today) => {
      const { store, userId } = context(request);
      const worker = await ownWorker(tx, store.storeId, userId);
      if (!worker.active) throw new Refused(409, STOPPED.code, STOPPED.message);
      const [row] = await tx.select().from(s.attendance).where(and(eq(s.attendance.workerId, worker.id), eq(s.attendance.date, today))).for('update');
      if (!row || row.status !== 'hadir' || !row.clockIn) throw new Refused(409, 'belum_masuk', 'Anda belum absen Masuk hari ini.');
      if (row.clockOut) throw new Refused(409, 'sudah_pulang', 'Anda sudah absen Pulang hari ini.');
      const [done] = await tx.update(s.attendance).set({ clockOut: deps.now() }).where(eq(s.attendance.id, row.id)).returning();
      return shownDay(done!);
    }),
  };
}
