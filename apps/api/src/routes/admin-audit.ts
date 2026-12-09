/**
 * W-07b: the admin's read-only view of the audit log. The table is append-only and is only read here.
 * Left out on purpose (rule 5 and 10): `detail` (it can hold amounts and numbers), phone numbers, and the reason of
 * a finance entry (merchants write amounts in it). The store's finance only opens through `akses_support`.
 */
import { schema as s } from '@bakulanku/db';
import type { apiSchema } from '@bakulanku/shared';
import { and, desc, eq, lt, sql, type SQL } from 'drizzle-orm';
import type { z } from 'zod';
import { asAdmin, badInput, type AdminDeps } from './admin-common';
import type { Handler } from './auth';

const a = s.auditLogs;
/** The id is a counter, so it is also the order in which entries were written: newest first, and a cursor that cannot skip. */
const CURSOR = /^[1-9]\d{0,14}$/;
const WIB = 'Asia/Jakarta';

export function adminAuditHandlers(deps: AdminDeps): Record<string, Handler> {
  return {
    'GET /v1/admin/audit': (request, reply) => asAdmin(deps, request, reply, async (tx) => {
      const query = request.query as z.infer<typeof apiSchema.adminAuditQuery>;
      if (query.cursor !== undefined && !CURSOR.test(query.cursor)) throw badInput();
      const conditions: SQL[] = [];
      if (query.category) conditions.push(eq(a.category, query.category));
      if (query.result) conditions.push(eq(a.result, query.result));
      if (query.storeId) conditions.push(eq(a.storeId, query.storeId));
      // Whole days in WIB: from the start of `from` up to, not including, the start of the day after `to`.
      if (query.from) conditions.push(sql`${a.at} >= (${query.from}::date)::timestamp AT TIME ZONE ${WIB}`);
      if (query.to) conditions.push(sql`${a.at} < ((${query.to}::date + 1)::timestamp AT TIME ZONE ${WIB})`);
      if (query.cursor) conditions.push(lt(a.id, Number(query.cursor)));

      const rows = await tx.select({
        id: a.id, at: a.at, actorId: s.users.id, actorName: s.users.name, actorRole: a.actorRole, action: a.action,
        category: a.category, result: a.result, storeId: s.stores.id, storeSlug: s.stores.slug, storeName: s.stores.name,
        objectType: a.objectType, objectId: a.objectId, reason: a.reason, ticketNumber: a.ticketNumber,
      }).from(a)
        .leftJoin(s.users, eq(s.users.id, a.actorUserId))
        .leftJoin(s.stores, eq(s.stores.id, a.storeId))
        .where(and(...conditions)).orderBy(desc(a.id)).limit(query.limit + 1);

      const page = rows.slice(0, query.limit);
      const items = page.map((row) => ({
        id: row.id,
        at: row.at.toISOString(),
        actor: row.actorId ? { id: row.actorId, name: row.actorName!, role: row.actorRole } : null,
        action: row.action,
        category: row.category,
        result: row.result,
        store: row.storeId ? { id: row.storeId, slug: row.storeSlug!, name: row.storeName! } : null,
        objectType: row.objectType,
        objectId: row.objectId,
        // Merchants write amounts into the reason of a finance entry.
        reason: row.category === 'keuangan' ? null : row.reason,
        ticketNumber: row.ticketNumber,
      }));
      return { items, nextCursor: rows.length > query.limit ? String(items.at(-1)!.id) : null };
    }),
  };
}
