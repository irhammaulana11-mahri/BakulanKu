/**
 * T25: the cash book. It is append-only: a correction is a new entry that mirrors the original, on the original's
 * date, and is the owner's alone (kas.koreksi), audited, refusals included.
 */
import { schema as s, type Transaction } from '@bakulanku/db';
import { apiSchema, type OrderStatus } from '@bakulanku/shared';
import { and, desc, eq, gte, inArray, isNull, lte, notExists, sql, type SQL } from 'drizzle-orm';
import type { FastifyRequest } from 'fastify';
import type { z } from 'zod';
import type { Handler } from './auth';
import { fail } from './errors';
import { offsetFrom, withinRange } from './expenses';
import { context, inStore, M, Refused, type StoreDeps } from './store-scope';

type EntryRow = typeof s.cashEntries.$inferSelect;

const CORRECT_ACTION = 'kas.koreksi';
/** The price is agreed, so the money is owed. Before that the buyer may still say no. */
const PRICE_AGREED: OrderStatus[] = ['menunggu_bayar', 'bayar_saat_ambil', 'disiapkan', 'siap_diambil'];

const view = (e: EntryRow) => ({
  id: e.id, direction: e.direction, amount: e.amount, source: e.source, channel: e.channel, orderId: e.orderId,
  expenseId: e.expenseId, reversesId: e.reversesId, description: e.description, date: e.date,
  createdAt: e.createdAt.toISOString(),
});

/** Sums come back from PostgreSQL as text; the schema of the answer refuses one too large to be exact. */
const total = (value: SQL) => sql<number>`coalesce(sum(${value}), 0)`.mapWith(Number);

/** A correction takes money off the side it corrects: a voided expense is less money out, not money in. */
async function daySums(tx: Transaction, storeId: string, date: string) {
  const { amount, direction, reversesId } = s.cashEntries;
  const side = (own: 'masuk' | 'keluar') => total(sql`case
    when ${reversesId} is null and ${direction} = ${own} then ${amount}
    when ${reversesId} is not null and ${direction} <> ${own} then -${amount}
    else 0 end`);
  const [sums] = await tx.select({ moneyIn: side('masuk'), moneyOut: side('keluar') }).from(s.cashEntries)
    .where(and(eq(s.cashEntries.storeId, storeId), eq(s.cashEntries.date, date)));
  return sums!;
}

/** Net money on one side, so a correction takes money off the side it corrected (see `daySums`). */
const netSide = (own: 'masuk' | 'keluar') => {
  const { amount, direction, reversesId } = s.cashEntries;
  return total(sql`case
    when ${reversesId} is null and ${direction} = ${own} then ${amount}
    when ${reversesId} is not null and ${direction} <> ${own} then -${amount}
    else 0 end`);
};

const dayNumber = (isoDate: string) => Date.UTC(+isoDate.slice(0, 4), +isoDate.slice(5, 7) - 1, +isoDate.slice(8, 10)) / 86_400_000;

async function periodReport(tx: Transaction, storeId: string, from: string, to: string) {
  if (from > to) throw new Refused(400, 'rentang_tanggal', 'Tanggal awal tidak boleh sesudah tanggal akhir.');
  if (dayNumber(to) - dayNumber(from) + 1 > apiSchema.CASH_REPORT_MAX_DAYS) {
    throw new Refused(400, 'rentang_terlalu_panjang', `Laporan paling lama ${apiSchema.CASH_REPORT_MAX_DAYS} hari. Pilih periode yang lebih pendek.`);
  }
  const inPeriod = and(eq(s.cashEntries.storeId, storeId), gte(s.cashEntries.date, from), lte(s.cashEntries.date, to));
  const days = await tx.select({ date: s.cashEntries.date, moneyIn: netSide('masuk'), moneyOut: netSide('keluar') })
    .from(s.cashEntries).where(inPeriod).groupBy(s.cashEntries.date).orderBy(s.cashEntries.date);
  const byChannel = await tx.select({ channel: s.cashEntries.channel, amount: netSide('masuk') })
    .from(s.cashEntries).where(and(inPeriod, isNull(s.cashEntries.expenseId))).groupBy(s.cashEntries.channel);
  const byCategory = await tx.select({ category: s.expenses.category, amount: netSide('keluar') })
    .from(s.cashEntries).innerJoin(s.expenses, eq(s.expenses.id, s.cashEntries.expenseId)).where(inPeriod).groupBy(s.expenses.category);
  const moneyIn = days.reduce((sum, day) => sum + day.moneyIn, 0);
  const moneyOut = days.reduce((sum, day) => sum + day.moneyOut, 0);
  return {
    from, to, moneyIn, moneyOut, net: moneyIn - moneyOut,
    days: days.filter((day) => day.moneyIn !== 0 || day.moneyOut !== 0),
    inByChannel: byChannel.filter((row) => row.amount !== 0),
    outByCategory: byCategory.filter((row) => row.amount !== 0),
  };
}

/** Everything still owed on open orders, whenever they were placed. */
async function unpaidOrders(tx: Transaction, storeId: string) {
  const paid = tx.select({ one: sql`1` }).from(s.payments)
    .where(and(eq(s.payments.orderId, s.orders.id), eq(s.payments.status, 'lunas')));
  const [owed] = await tx.select({ amount: total(sql`${s.orders.finalTotal}`) }).from(s.orders)
    .where(and(eq(s.orders.storeId, storeId), inArray(s.orders.status, PRICE_AGREED), notExists(paid)));
  return owed!.amount;
}

/**
 * A refusal is returned rather than thrown: the transaction then commits, keeping the audit row of the refused
 * attempt (rule 4). Nothing else has been written at that point.
 */
async function correct(tx: Transaction, request: FastifyRequest): Promise<ReturnType<typeof view> | Refused> {
  const { entryId } = request.params as { entryId: string };
  const { reason } = request.body as z.infer<typeof apiSchema.reasonBody>;
  const { store, userId } = context(request);
  const audit = (result: 'berhasil' | 'ditolak', detail: Record<string, unknown>) => tx.insert(s.auditLogs).values({
    actorUserId: userId, actorRole: store.role, action: CORRECT_ACTION, result, category: 'keuangan',
    storeId: store.storeId, objectType: 'kas', objectId: entryId, reason, detail,
  });
  const refuse = async (status: number, code: string, answer: string) => {
    await audit('ditolak', { code });
    return new Refused(status, code, answer);
  };

  // The app may not lock rows of an append-only table, so two corrections of one entry queue up here.
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`kas:${entryId}`}, 0))`);
  const [original] = await tx.select().from(s.cashEntries)
    .where(and(eq(s.cashEntries.id, entryId), eq(s.cashEntries.storeId, store.storeId)));
  if (!original) return refuse(404, 'transaksi_tidak_ada', 'Transaksi tidak ditemukan.');
  if (original.reversesId) return refuse(409, 'baris_koreksi', 'Baris koreksi tidak bisa dikoreksi lagi.');
  // Voiding the expense reverses this entry and marks the expense, so the two never disagree.
  if (original.expenseId) {
    return refuse(409, 'batalkan_lewat_pengeluaran', 'Ini uang keluar untuk pengeluaran. Batalkan lewat daftar pengeluaran.');
  }
  const [corrected] = await tx.select({ id: s.cashEntries.id }).from(s.cashEntries)
    .where(eq(s.cashEntries.reversesId, original.id));
  if (corrected) return refuse(409, 'sudah_dikoreksi', 'Transaksi ini sudah dikoreksi.');

  const [reversal] = await tx.insert(s.cashEntries).values({
    storeId: store.storeId, direction: original.direction === 'masuk' ? 'keluar' : 'masuk', amount: original.amount,
    source: 'koreksi', channel: original.channel, orderId: original.orderId, reversesId: original.id,
    description: reason, date: original.date, recordedBy: userId,
  }).returning();
  await audit('berhasil', {
    amount: original.amount, direction: original.direction, source: original.source, date: original.date,
    cashEntryId: reversal!.id,
  });
  return view(reversal!);
}

export function cashBookHandlers(deps: StoreDeps): Record<string, Handler> {
  return {
    [`GET ${M}/cash/entries`]: (request, reply) => inStore(deps, request, reply, async (tx) => {
      const query = request.query as z.infer<typeof apiSchema.dateRangeQuery>;
      const offset = offsetFrom(query.cursor);
      const rows = await tx.select().from(s.cashEntries)
        .where(and(eq(s.cashEntries.storeId, context(request).store.storeId), ...withinRange(s.cashEntries.date, query)))
        .orderBy(desc(s.cashEntries.date), desc(s.cashEntries.createdAt), desc(s.cashEntries.id))
        .limit(query.limit + 1).offset(offset);
      const more = rows.length > query.limit;
      return { items: rows.slice(0, query.limit).map(view), nextCursor: more ? String(offset + query.limit) : null };
    }),

    [`GET ${M}/cash/summary`]: (request, reply) => inStore(deps, request, reply, async (tx, today) => {
      const date = (request.query as z.infer<typeof apiSchema.dateQuery>).date ?? today;
      const { storeId } = context(request).store;
      const { moneyIn, moneyOut } = await daySums(tx, storeId, date);
      return { date, moneyIn, moneyOut, net: moneyIn - moneyOut, unpaidOrders: await unpaidOrders(tx, storeId) };
    }),

    [`GET ${M}/cash/report`]: (request, reply) => inStore(deps, request, reply, async (tx, today) => {
      const query = request.query as z.infer<typeof apiSchema.cashReportQuery>;
      const to = query.to ?? today;
      return periodReport(tx, context(request).store.storeId, query.from ?? `${to.slice(0, 8)}01`, to);
    }),

    [`POST ${M}/cash/entries/:entryId/reverse`]: async (request, reply) => {
      const outcome = await inStore(deps, request, reply, async (tx) => {
        const result = await correct(tx, request);
        if (!(result instanceof Refused)) reply.status(201);
        return result;
      });
      if (outcome instanceof Refused) return fail(reply, outcome.status, outcome.code, outcome.answer);
      return outcome;
    },
  };
}
