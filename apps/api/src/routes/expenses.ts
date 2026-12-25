/**
 * T24: expenses. Recording one writes its money out in the cash book in the same transaction; voiding never edits
 * the cash book but adds a reversing entry, and is the owner's alone (kas.koreksi), audited, refusals included.
 */
import { schema as s, type Transaction } from '@bakulanku/db';
import { apiSchema } from '@bakulanku/shared';
import { and, desc, eq, gte, isNull, lte, sql, type AnyColumn, type SQL } from 'drizzle-orm';
import type { FastifyRequest } from 'fastify';
import type { z } from 'zod';
import type { Handler } from './auth';
import { fail } from './errors';
import { context, inStore, M, Refused, type StoreDeps } from './store-scope';

type ExpenseBody = z.infer<typeof apiSchema.expenseBody>;
type ExpenseRow = typeof s.expenses.$inferSelect;

const VOID_ACTION = 'pengeluaran.batal';

const view = (e: ExpenseRow) => ({
  id: e.id, category: e.category, amount: e.amount, note: e.note, date: e.date, channel: e.channel,
  voidedAt: e.voidedAt?.toISOString() ?? null, createdAt: e.createdAt.toISOString(),
});

/** A retry with the same key must be the same request by the same person. Without a date it meant "that day". */
function sameRequest(existing: ExpenseRow, body: ExpenseBody, userId: string) {
  return existing.recordedBy === userId && existing.category === body.category && existing.amount === body.amount
    && existing.note === (body.note || null) && existing.channel === (body.channel ?? 'tunai') && (body.date === undefined || existing.date === body.date);
}

export const offsetFrom = (cursor: string | undefined) => (cursor && /^\d{1,9}$/.test(cursor) ? Number(cursor) : 0);

/** The days asked for, shared with the cash book list. */
export function withinRange(column: AnyColumn, { from, to }: { from?: string; to?: string }): SQL[] {
  if (from && to && from > to) {
    throw new Refused(400, 'rentang_tanggal', 'Tanggal awal tidak boleh sesudah tanggal akhir.');
  }
  return [...(from ? [gte(column, from)] : []), ...(to ? [lte(column, to)] : [])];
}

/**
 * A refusal is returned rather than thrown: the transaction then commits, keeping the audit row of the refused
 * attempt (rule 4). Nothing else has been written at that point.
 */
async function voidExpense(tx: Transaction, request: FastifyRequest, now: Date): Promise<ReturnType<typeof view> | Refused> {
  const { expenseId } = request.params as { expenseId: string };
  const { reason } = request.body as z.infer<typeof apiSchema.reasonBody>;
  const { store, userId } = context(request);
  const audit = (result: 'berhasil' | 'ditolak', detail: Record<string, unknown>) => tx.insert(s.auditLogs).values({
    actorUserId: userId, actorRole: store.role, action: VOID_ACTION, result, category: 'keuangan', storeId: store.storeId,
    objectType: 'pengeluaran', objectId: expenseId, reason, detail,
  });
  const refuse = async (status: number, code: string, answer: string) => {
    await audit('ditolak', { code });
    return new Refused(status, code, answer);
  };

  // Lock the expense so two voids at the same moment cannot both reverse it.
  const [expense] = await tx.select().from(s.expenses)
    .where(and(eq(s.expenses.id, expenseId), eq(s.expenses.storeId, store.storeId))).for('update');
  if (!expense) return refuse(404, 'pengeluaran_tidak_ada', 'Pengeluaran tidak ditemukan.');
  if (expense.voidedAt) return refuse(409, 'sudah_dibatalkan', 'Pengeluaran ini sudah dibatalkan.');

  // A purchase's expense goes only with the purchase: its stock and cost of goods would otherwise stay behind.
  const [purchase] = await tx.select({ id: s.purchases.id }).from(s.purchases)
    .where(and(eq(s.purchases.storeId, store.storeId), eq(s.purchases.expenseId, expense.id)));
  if (purchase) return refuse(409, 'pengeluaran_kulakan', 'Pengeluaran ini berasal dari kulakan. Batalkan kulakannya, uang keluarnya ikut dikembalikan.');

  // A payslip's or an advance's expense goes only with its slip: the slip's lines and the advance balance would otherwise stay behind.
  const [payroll] = await tx.select({ id: s.payslips.id }).from(s.payslips)
    .where(and(eq(s.payslips.storeId, store.storeId), eq(s.payslips.expenseId, expense.id)));
  const [advanceGiven] = await tx.select({ id: s.advances.id }).from(s.advances)
    .where(and(eq(s.advances.storeId, store.storeId), eq(s.advances.expenseId, expense.id)));
  if (payroll || advanceGiven) {
    return refuse(409, 'pengeluaran_gaji', 'Pengeluaran ini berasal dari gaji atau kasbon. Batalkan lewat menu Tim, uang keluarnya ikut dikembalikan.');
  }

  const [original] = await tx.select().from(s.cashEntries).where(and(
    eq(s.cashEntries.storeId, store.storeId), eq(s.cashEntries.expenseId, expense.id), isNull(s.cashEntries.reversesId)));
  if (!original) throw new Error(`expense ${expense.id} has no cash entry`);
  const [corrected] = await tx.select({ id: s.cashEntries.id }).from(s.cashEntries)
    .where(eq(s.cashEntries.reversesId, original.id));
  if (corrected) {
    return refuse(409, 'kas_sudah_dikoreksi', 'Uang keluar untuk pengeluaran ini sudah dikoreksi di buku kas.');
  }

  // Dated like the original, so that day's money out comes back to what really happened; the row itself is new.
  const [reversal] = await tx.insert(s.cashEntries).values({
    storeId: store.storeId, direction: 'masuk', amount: original.amount, source: 'koreksi', expenseId: expense.id,
    reversesId: original.id, description: reason, date: original.date, recordedBy: userId,
  }).returning({ id: s.cashEntries.id });
  const [voided] = await tx.update(s.expenses).set({ voidedAt: now, voidedBy: userId })
    .where(eq(s.expenses.id, expense.id)).returning();
  await audit('berhasil', {
    amount: expense.amount, category: expense.category, date: expense.date, cashEntryId: reversal!.id, reversesId: original.id,
  });
  return view(voided!);
}

export function expenseHandlers(deps: StoreDeps): Record<string, Handler> {
  return {
    [`GET ${M}/expenses`]: (request, reply) => inStore(deps, request, reply, async (tx) => {
      const query = request.query as z.infer<typeof apiSchema.dateRangeQuery>;
      const conditions = [eq(s.expenses.storeId, context(request).store.storeId), ...withinRange(s.expenses.date, query)];
      const offset = offsetFrom(query.cursor);
      const rows = await tx.select().from(s.expenses).where(and(...conditions))
        .orderBy(desc(s.expenses.date), desc(s.expenses.createdAt), desc(s.expenses.id))
        .limit(query.limit + 1).offset(offset);
      const more = rows.length > query.limit;
      return { items: rows.slice(0, query.limit).map(view), nextCursor: more ? String(offset + query.limit) : null };
    }),

    [`POST ${M}/expenses`]: (request, reply) => inStore(deps, request, reply, async (tx, today) => {
      const body = request.body as ExpenseBody;
      const key = request.headers['idempotency-key'] as string;
      const { store, userId } = context(request);

      // Same key at the same moment: the second waits, then finds the first one's expense.
      await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`pengeluaran:${store.storeId}:${key}`}, 0))`);
      const [earlier] = await tx.select().from(s.expenses)
        .where(and(eq(s.expenses.storeId, store.storeId), eq(s.expenses.idempotencyKey, key)));
      if (earlier) {
        if (!sameRequest(earlier, body, userId)) {
          throw new Refused(409, 'kunci_dipakai', 'Permintaan ini sudah dipakai untuk pengeluaran lain. Muat ulang lalu coba lagi.');
        }
        reply.status(201);
        return view(earlier);
      }

      const date = body.date ?? today;
      if (date > today) throw new Refused(400, 'tanggal_nanti', 'Tanggal pengeluaran tidak boleh lewat dari hari ini.');
      const note = body.note || null;
      const [expense] = await tx.insert(s.expenses).values({
        storeId: store.storeId, category: body.category, amount: body.amount, note, date, channel: body.channel ?? 'tunai', recordedBy: userId, idempotencyKey: key,
      }).returning();
      await tx.insert(s.cashEntries).values({
        storeId: store.storeId, direction: 'keluar', amount: body.amount, source: 'pengeluaran', expenseId: expense!.id,
        description: note, date, recordedBy: userId,
      });
      reply.status(201);
      return view(expense!);
    }),

    [`POST ${M}/expenses/:expenseId/void`]: async (request, reply) => {
      const outcome = await inStore(deps, request, reply, (tx) => voidExpense(tx, request, deps.now()));
      return outcome instanceof Refused ? fail(reply, outcome.status, outcome.code, outcome.answer) : outcome;
    },
  };
}
