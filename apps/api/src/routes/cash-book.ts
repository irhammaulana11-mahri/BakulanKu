/**
 * T25: the cash book. It is append-only: a correction is a new entry that mirrors the original, on the original's
 * date, and is the owner's alone (kas.koreksi), audited, refusals included.
 */
import { schema as s, type Transaction } from '@bakulanku/db';
import { apiSchema, type OrderStatus } from '@bakulanku/shared';
import { and, desc, eq, gte, inArray, isNull, lte, notExists, sql, type SQL } from 'drizzle-orm';
import type { FastifyRequest } from 'fastify';
import type { z } from 'zod';
import { buildWorkbook } from '../xlsx';
import { XLSX_TYPE } from './contract';
import type { Handler } from './auth';
import { fail } from './errors';
import { offsetFrom, withinRange } from './expenses';
import { profitReport } from './profit';
import { context, inStore, M, Refused, type StoreDeps } from './store-scope';

type EntryRow = typeof s.cashEntries.$inferSelect;

const CHANNEL_NAME = { tunai: 'Tunai', qris_di_lapak: 'QRIS di lapak', qris_online: 'QRIS online', transfer: 'Transfer' } as const;
const SOURCE_NAME = { pesanan: 'Pesanan', kasir: 'Kasir', pengeluaran: 'Pengeluaran', bayar_bon: 'Bayar bon', koreksi: 'Koreksi' } as const;
const CATEGORY_NAME = { kulakan: 'Kulakan', transport: 'Transport', retribusi: 'Retribusi', sewa_lapak: 'Sewa lapak', listrik_air: 'Listrik dan air', kemasan: 'Kemasan', perawatan: 'Perawatan', pulsa_internet: 'Pulsa dan internet', lainnya: 'Lainnya', gaji: 'Gaji' } as const;
/** A workbook this large still opens in any spreadsheet; beyond it the owner is asked for a shorter period. */
const EXPORT_MAX_ENTRIES = 20_000;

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

/** Net money on one side, so a correction takes money off the side it corrected (see `daySums`). */
const netSide = (own: 'masuk' | 'keluar') => {
  const { amount, direction, reversesId } = s.cashEntries;
  return total(sql`case
    when ${reversesId} is null and ${direction} = ${own} then ${amount}
    when ${reversesId} is not null and ${direction} <> ${own} then -${amount}
    else 0 end`);
};

/** A correction takes money off the side it corrects: a voided expense is less money out, not money in. */
async function daySums(tx: Transaction, storeId: string, date: string) {
  const [sums] = await tx.select({ moneyIn: netSide('masuk'), moneyOut: netSide('keluar') }).from(s.cashEntries)
    .where(and(eq(s.cashEntries.storeId, storeId), eq(s.cashEntries.date, date)));
  return sums!;
}

const dayNumber = (isoDate: string) => Date.parse(`${isoDate}T00:00:00Z`) / 86_400_000;

export async function periodReport(tx: Transaction, storeId: string, from: string, to: string) {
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

/**
 * The report and the entries behind it, as sheets. Nothing about buyers goes in: no names, phone numbers or order numbers, and
 * no free-text notes, only amounts, dates, and the kind and way of payment.
 */
async function exportSheets(tx: Transaction, storeId: string, from: string, to: string) {
  const report = await periodReport(tx, storeId, from, to);
  const [{ timezone }] = await tx.select({ timezone: s.stores.timezone }).from(s.stores).where(eq(s.stores.id, storeId)) as [{ timezone: string }];
  const profit = await profitReport(tx, storeId, timezone, from, to);
  const rows = await tx.select().from(s.cashEntries)
    .where(and(eq(s.cashEntries.storeId, storeId), gte(s.cashEntries.date, from), lte(s.cashEntries.date, to)))
    .orderBy(s.cashEntries.date, s.cashEntries.createdAt, s.cashEntries.id).limit(EXPORT_MAX_ENTRIES + 1);
  if (rows.length > EXPORT_MAX_ENTRIES) {
    throw new Refused(400, 'terlalu_banyak_catatan', 'Catatan kas pada periode ini terlalu banyak untuk satu berkas. Pilih periode yang lebih pendek.');
  }
  return {
    report,
    sheets: [
      { name: 'Ringkasan', widths: [34, 18], rows: [
        ['Laporan uang masuk dan keluar', 'Rupiah'], ['Dari tanggal', report.from], ['Sampai tanggal', report.to],
        ['Uang masuk', report.moneyIn], ['Uang keluar', report.moneyOut], ['Selisih (masuk dikurangi keluar)', report.net],
      ] },
      { name: 'Per hari', widths: [14, 18, 18], rows: [['Tanggal', 'Uang masuk', 'Uang keluar'], ...report.days.map((d) => [d.date, d.moneyIn, d.moneyOut])] },
      { name: 'Cara bayar', widths: [22, 18], rows: [['Cara bayar', 'Uang masuk'], ...report.inByChannel.map((r) => [r.channel ? CHANNEL_NAME[r.channel] : 'Lainnya', r.amount])] },
      { name: 'Jenis pengeluaran', widths: [22, 18], rows: [['Jenis', 'Uang keluar'], ...report.outByCategory.map((r) => [CATEGORY_NAME[r.category], r.amount])] },
      { name: 'Buku kas', widths: [14, 12, 16, 18, 18], rows: [
        ['Tanggal', 'Arah', 'Sumber', 'Cara bayar', 'Jumlah'],
        ...rows.map((e) => [e.date, e.direction === 'masuk' ? 'Masuk' : 'Keluar', SOURCE_NAME[e.source], e.channel ? CHANNEL_NAME[e.channel] : null, e.amount]),
      ] },
      { name: 'Untung rugi', widths: [44, 18, 18], rows: [
        ['Untung rugi', 'Rupiah'], ['Dari tanggal', profit.from], ['Sampai tanggal', profit.to],
        ['Penjualan (modal diketahui)', profit.salesWithCost], ['Modal barang terjual', profit.costOfGoods], ['Untung kotor', profit.grossProfit],
        ['Biaya selain kulakan', profit.operatingExpenses], ['Untung rugi', profit.profit],
        ['Penjualan tanpa modal diketahui (tidak dihitung)', profit.salesWithoutCost], ['Laporan lengkap', profit.complete ? 'Ya' : 'Belum'],
        [], ['20 barang dengan untung terbesar (modal diketahui)', 'Penjualan', 'Untung'],
        ...profit.products.map((p) => [p.productName, p.sales, p.profit]),
      ] },
    ],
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
  // Cancelling the bon payment reverses this entry and the customer's balance together, so the two never disagree.
  if (original.source === 'bayar_bon') {
    return refuse(409, 'batalkan_lewat_bon', 'Ini uang masuk dari bayar bon. Batalkan lewat catatan bon pelanggan.');
  }
  // Taking a sale at the stall back also returns the goods to the shelf, so the two never disagree.
  if (original.source === 'kasir') {
    return refuse(409, 'batalkan_lewat_kasir', 'Ini uang masuk dari penjualan Kasir. Batalkan penjualannya lewat Kasir supaya stok ikut kembali.');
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

    [`GET ${M}/cash/export`]: async (request, reply) => {
      const query = request.query as z.infer<typeof apiSchema.cashReportQuery>;
      const { store } = context(request);
      const built = await inStore(deps, request, reply, async (tx, today) => {
        const to = query.to ?? today;
        return exportSheets(tx, store.storeId, query.from ?? `${to.slice(0, 8)}01`, to);
      });
      if (reply.sent) return reply;
      const { report, sheets } = built as Awaited<ReturnType<typeof exportSheets>>;
      return reply
        .header('content-type', XLSX_TYPE)
        .header('content-disposition', `attachment; filename="kas-${report.from}-${report.to}.xlsx"`)
        .header('cache-control', 'no-store')
        .send(buildWorkbook(sheets));
    },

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
