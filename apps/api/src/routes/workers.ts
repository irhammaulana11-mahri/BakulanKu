/**
 * Team stage 1: the people who work in a stall, with or without an account of their own. Owner only (`tim.kelola`); a worker is
 * never deleted, only made inactive, so the days they worked stay. Every change is written to the audit log.
 */
import { schema as s, type Transaction } from '@bakulanku/db';
import { limitsFor, type apiSchema } from '@bakulanku/shared';
import { and, asc, desc, eq, sql } from 'drizzle-orm';
import type { z } from 'zod';
import type { Handler } from './auth';
import { context, inStore, M, Refused, type StoreDeps } from './store-scope';

type Worker = z.infer<typeof apiSchema.worker>;
type Row = typeof s.workers.$inferSelect;

const NOT_FOUND = { code: 'pekerja_tidak_ada', message: 'Pekerja tidak ditemukan di lapak ini.' };
const NOT_STAFF = { code: 'bukan_karyawan_lapak', message: 'Akun itu bukan karyawan lapak ini. Tambahkan dulu di menu Karyawan.' };
const LINKED = { code: 'akun_sudah_terhubung', message: 'Akun itu sudah terhubung ke pekerja lain.' };

/** What the owner typed for the account, never the account's own name (the same rule as the staff list). */
async function shownWorkers(tx: Transaction, storeId: string, rows: Row[]): Promise<Worker[]> {
  const names = await tx.select({ userId: s.memberships.userId, displayName: s.memberships.displayName, name: s.users.name }).from(s.memberships)
    .innerJoin(s.users, eq(s.users.id, s.memberships.userId))
    .where(and(eq(s.memberships.storeId, storeId), eq(s.memberships.role, 'karyawan')));
  const byUser = new Map(names.map((row) => [row.userId, row.displayName ?? row.name]));
  return rows.map((row) => ({
    id: row.id, name: row.name, task: row.task, workDays: row.workDays, userId: row.userId, active: row.active,
    linkedName: row.userId ? byUser.get(row.userId) ?? null : null,
  }));
}

/** The main row of the stall is the lock: two additions at once count each other (the same way as for stalls). */
async function lockStore(tx: Transaction, storeId: string) {
  await tx.select({ id: s.stores.id }).from(s.stores).where(eq(s.stores.id, storeId)).for('update');
}

async function activeCount(tx: Transaction, storeId: string): Promise<number> {
  const [row] = await tx.select({ n: sql<number>`count(*)::int` }).from(s.workers).where(and(eq(s.workers.storeId, storeId), eq(s.workers.active, true)));
  return row!.n;
}

/** The account must be an employee of this stall and not linked to another worker. `except` is the worker being changed. */
async function checkAccount(tx: Transaction, storeId: string, userId: string, except?: string) {
  const [member] = await tx.select({ userId: s.memberships.userId }).from(s.memberships)
    .where(and(eq(s.memberships.storeId, storeId), eq(s.memberships.userId, userId), eq(s.memberships.role, 'karyawan')));
  if (!member) throw new Refused(400, NOT_STAFF.code, NOT_STAFF.message);
  const [taken] = await tx.select({ id: s.workers.id }).from(s.workers).where(eq(s.workers.userId, userId));
  if (taken && taken.id !== except) throw new Refused(409, LINKED.code, LINKED.message);
}

const overLimit = (limit: number) => new Refused(409, 'batas_pekerja',
  `Jumlah pekerja aktif sudah sampai batas paket Anda (${limit}). Nonaktifkan seorang pekerja atau naikkan paket.`);

export function workerHandlers(deps: StoreDeps): Record<string, Handler> {
  return {
    [`GET ${M}/workers`]: (request, reply) => inStore(deps, request, reply, async (tx) => {
      const { store } = context(request);
      const rows = await tx.select().from(s.workers).where(eq(s.workers.storeId, store.storeId)).orderBy(desc(s.workers.active), asc(s.workers.name), asc(s.workers.id));
      return {
        limit: limitsFor(store, deps.now()).workers,
        activeCount: rows.filter((row) => row.active).length,
        items: await shownWorkers(tx, store.storeId, rows),
      };
    }),

    [`POST ${M}/workers`]: async (request, reply) => {
      const body = request.body as z.infer<typeof apiSchema.workerBody>;
      const answer = await inStore(deps, request, reply, async (tx) => {
        const { store, userId } = context(request);
        await lockStore(tx, store.storeId);
        const limit = limitsFor(store, deps.now()).workers;
        if (await activeCount(tx, store.storeId) >= limit) throw overLimit(limit);
        if (body.userId) await checkAccount(tx, store.storeId, body.userId);
        const [row] = await tx.insert(s.workers).values({
          storeId: store.storeId, name: body.name, task: body.task, workDays: body.workDays, userId: body.userId ?? null,
        }).returning();
        await tx.insert(s.auditLogs).values({
          actorUserId: userId, actorRole: store.role, action: 'pekerja.tambah', category: 'akun', storeId: store.storeId,
          objectType: 'pekerja', objectId: row!.id, detail: { task: row!.task, withAccount: row!.userId !== null },
        });
        reply.status(201);
        return (await shownWorkers(tx, store.storeId, [row!]))[0]!;
      }, { action: 'pekerja.tambah', category: 'akun', objectType: 'pekerja' });
      return answer;
    },

    [`PATCH ${M}/workers/:workerId`]: async (request, reply) => {
      const { workerId } = request.params as { workerId: string };
      const body = request.body as z.infer<typeof apiSchema.workerPatchBody>;
      return inStore(deps, request, reply, async (tx) => {
        const { store, userId } = context(request);
        await lockStore(tx, store.storeId);
        const [before] = await tx.select().from(s.workers).where(and(eq(s.workers.id, workerId), eq(s.workers.storeId, store.storeId)));
        if (!before) throw new Refused(404, NOT_FOUND.code, NOT_FOUND.message);
        if (body.active === true && !before.active) {
          const limit = limitsFor(store, deps.now()).workers;
          if (await activeCount(tx, store.storeId) >= limit) throw overLimit(limit);
        }
        if (body.userId) await checkAccount(tx, store.storeId, body.userId, before.id);
        const patch: Partial<typeof s.workers.$inferInsert> = {};
        if (body.name !== undefined) patch.name = body.name;
        if (body.task !== undefined) patch.task = body.task;
        if (body.workDays !== undefined) patch.workDays = body.workDays;
        if (body.userId !== undefined) patch.userId = body.userId;
        if (body.active !== undefined) patch.active = body.active;
        const [after] = await tx.update(s.workers).set(patch).where(eq(s.workers.id, before.id)).returning();
        const changes: Record<string, { from: unknown; to: unknown }> = {};
        for (const key of ['name', 'task', 'workDays', 'active'] as const) {
          if (JSON.stringify(before[key]) !== JSON.stringify(after![key])) changes[key] = { from: before[key], to: after![key] };
        }
        // Who the account is stays out of the log: only whether the worker has one.
        if ((before.userId === null) !== (after!.userId === null) || before.userId !== after!.userId) {
          changes.account = { from: before.userId !== null, to: after!.userId !== null };
        }
        await tx.insert(s.auditLogs).values({
          actorUserId: userId, actorRole: store.role, action: 'pekerja.ubah', category: 'akun', storeId: store.storeId,
          objectType: 'pekerja', objectId: before.id, detail: { changes },
        });
        return (await shownWorkers(tx, store.storeId, [after!]))[0]!;
      }, { action: 'pekerja.ubah', category: 'akun', objectType: 'pekerja', objectId: workerId });
    },
  };
}
