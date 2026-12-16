/**
 * W-18: support access (rule 5). An admin opens a time-boxed access to one store with a ticket and a reason; only while it
 * lasts may the admin read that store's order counts of today. Counts only: no buyer, item or amount.
 * Everything is audit-logged in the same transaction as the work (category `akses_support`), refusals included.
 * Opening an access is recorded by a database trigger; the handler records the refusals and the reads.
 * Expiry is computed by the database clock, the same clock row-level security uses (`app_support_access`).
 */
import { schema as s, type Transaction } from '@bakulanku/db';
import { ORDER_STATUSES, apiSchema, type OrderStatus } from '@bakulanku/shared';
import { and, count, desc, eq, gte, lt, ne, sql } from 'drizzle-orm';
import type { z } from 'zod';
import { asAdmin, type AdminDeps } from './admin-common';
import type { Handler } from './auth';
import { fail } from './errors';

type Params = { targetStoreId: string };
type Outcome<T> = { ok: T } | { refused: { status: number; code: string; message: string } };

const NO_STORE = { status: 404, code: 'toko_tidak_terdaftar', message: 'Toko tidak ditemukan.' };
const NO_ACCESS = { status: 403, code: 'akses_support_diperlukan', message: 'Buka akses bantuan untuk toko ini dulu (tiket dan alasan wajib).' };

const storeExists = async (tx: Transaction, storeId: string) =>
  (await tx.select({ id: s.stores.id }).from(s.stores).where(eq(s.stores.id, storeId))).length > 0;

const record = (tx: Transaction, adminId: string, entry: {
  action: string; result: 'berhasil' | 'ditolak'; objectId: string; storeId?: string; reason?: string; ticketNumber?: string;
}) => tx.insert(s.auditLogs).values({
  actorUserId: adminId, actorRole: 'admin_platform', category: 'akses_support', objectType: 'toko', ...entry,
});

/** The admin's own access to the store that has not ended, the one that lasts longest. */
const activeAccess = async (tx: Transaction, adminId: string, storeId: string) => {
  const [row] = await tx.select().from(s.supportAccessGrants)
    .where(and(eq(s.supportAccessGrants.adminUserId, adminId), eq(s.supportAccessGrants.storeId, storeId),
      sql`${s.supportAccessGrants.expiresAt} > now()`))
    .orderBy(desc(s.supportAccessGrants.expiresAt)).limit(1);
  return row;
};

const view = (row: typeof s.supportAccessGrants.$inferSelect) => ({
  id: row.id, storeId: row.storeId, ticketNumber: row.ticketNumber, reason: row.reason,
  createdAt: row.createdAt.toISOString(), expiresAt: row.expiresAt.toISOString(),
});

export function adminSupportHandlers(deps: AdminDeps & { now: () => Date }): Record<string, Handler> {
  // A refusal must be recorded, so it is returned (the transaction commits) instead of thrown (it would roll back).
  const answer = async <T>(request: Parameters<Handler>[0], reply: Parameters<Handler>[1], work: (tx: Transaction, adminId: string) => Promise<Outcome<T>>,
    status = 200) => {
    const outcome = await asAdmin(deps, request, reply, work);
    if (reply.sent) return reply;
    if ('refused' in outcome) return fail(reply, outcome.refused.status, outcome.refused.code, outcome.refused.message);
    return reply.status(status).send(outcome.ok);
  };

  return {
    'POST /v1/admin/stores/:targetStoreId/support-access': (request, reply) => answer(request, reply, async (tx, adminId): Promise<Outcome<unknown>> => {
      const { targetStoreId } = request.params as Params;
      const body = request.body as z.infer<typeof apiSchema.supportAccessBody>;
      if (!(await storeExists(tx, targetStoreId))) {
        await record(tx, adminId, { action: 'admin.akses_support_dibuka', result: 'ditolak', objectId: targetStoreId });
        return { refused: NO_STORE };
      }
      const [grant] = await tx.insert(s.supportAccessGrants).values({
        adminUserId: adminId, storeId: targetStoreId, ticketNumber: body.ticketNumber, reason: body.reason,
        expiresAt: sql`now() + make_interval(hours => ${body.hours})`,
      }).returning();
      // The success is recorded by the database itself: trigger `akses_support_tercatat` writes the audit row (ticket and
      // reason included) in the same statement, so nothing is added here.
      return { ok: view(grant!) };
    }, 201),

    'GET /v1/admin/stores/:targetStoreId/support-access': (request, reply) => answer(request, reply, async (tx, adminId): Promise<Outcome<unknown>> => {
      const { targetStoreId } = request.params as Params;
      if (!(await storeExists(tx, targetStoreId))) return { refused: NO_STORE };
      const row = await activeAccess(tx, adminId, targetStoreId);
      return { ok: { active: row ? view(row) : null } };
    }),

    'GET /v1/admin/stores/:targetStoreId/orders-today': (request, reply) => answer(request, reply, async (tx, adminId): Promise<Outcome<unknown>> => {
      const { targetStoreId } = request.params as Params;
      const action = 'admin.pesanan_hari_ini_dibaca';
      const [store] = await tx.select({ id: s.stores.id, timezone: s.stores.timezone }).from(s.stores).where(eq(s.stores.id, targetStoreId));
      if (!store) {
        await record(tx, adminId, { action, result: 'ditolak', objectId: targetStoreId });
        return { refused: NO_STORE };
      }
      const access = await activeAccess(tx, adminId, targetStoreId);
      if (!access) {
        await record(tx, adminId, { action, result: 'ditolak', objectId: targetStoreId, storeId: targetStoreId });
        return { refused: NO_ACCESS };
      }
      const now = deps.now();
      // The store's day in its own zone: [local midnight, local midnight + one day).
      // Both bounds are instants, so the filter is a plain range on `dibuat_pada`: local midnight, and local midnight + one day.
      const localDay = sql`date_trunc('day', ${now.toISOString()}::timestamptz at time zone ${store.timezone})`;
      const dayStart = sql`(${localDay} at time zone ${store.timezone})`;
      const dayEnd = sql`((${localDay} + interval '1 day') at time zone ${store.timezone})`;
      const rows = await tx.select({ status: s.orders.status, total: count() }).from(s.orders)
        .where(and(eq(s.orders.storeId, targetStoreId), gte(s.orders.createdAt, dayStart), lt(s.orders.createdAt, dayEnd),
          // An open Kasir bill is not yet a sale; the key stays in `byStatus` (the contract lists every status) and reads 0.
          ne(s.orders.status, 'bill_terbuka')))
        .groupBy(s.orders.status);
      const byStatus = Object.fromEntries(ORDER_STATUSES.map((status) => [status, 0])) as Record<OrderStatus, number>;
      for (const row of rows) byStatus[row.status] = row.total;
      await record(tx, adminId, {
        action, result: 'berhasil', objectId: targetStoreId, storeId: targetStoreId, ticketNumber: access.ticketNumber,
      });
      return {
        ok: {
          storeId: targetStoreId, generatedAt: now.toISOString(), timezone: store.timezone,
          total: rows.reduce((sum, row) => sum + row.total, 0), byStatus,
        },
      };
    }),
  };
}
