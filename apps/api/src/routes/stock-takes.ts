/**
 * Feature 4: stock count ("stok opname"). Starting it writes down what the books say for every stocked product; counting fills in what was
 * really there; finishing turns each difference into a "penyesuaian" movement, all in one transaction, and the count is then final.
 * Owner only (stok.opname is sensitive: fresh WhatsApp code, audited, refusals included).
 */
import { schema as s, type Transaction } from '@bakulanku/db';
import { apiSchema, costOfStock, formatStock, parseStock } from '@bakulanku/shared';
import { and, desc, eq, sql } from 'drizzle-orm';
import type { z } from 'zod';
import { fail } from './errors';
import { trimDecimal } from '../store-time';
import type { Handler } from './auth';
import { offsetFrom, withinRange } from './expenses';
import { context, inStore, M, Refused, type StoreDeps } from './store-scope';

const notFound = () => new Refused(404, 'opname_tidak_ada', 'Stok opname tidak ditemukan.');
const finished = () => new Refused(409, 'opname_selesai', 'Stok opname ini sudah selesai dan tidak bisa diubah lagi.');
/**
 * A refusal is returned rather than thrown: the transaction then commits and keeps the audit row of the refused attempt (rule 4).
 * Every refusal is decided before anything is written.
 */
async function refuse(tx: Transaction, request: Parameters<typeof context>[0], action: string, objectId: string | null, refusal: Refused) {
  const { store, userId } = context(request);
  await tx.insert(s.auditLogs).values({
    actorUserId: userId, actorRole: store.role, action, result: 'ditolak', category: 'keuangan', storeId: store.storeId,
    objectType: 'stok_opname', objectId, detail: { code: refusal.code },
  });
  return refusal;
}
const answer = (reply: Parameters<typeof fail>[0]) => (outcome: unknown) =>
  outcome instanceof Refused ? fail(reply, outcome.status, outcome.code, outcome.answer) : outcome;

const signed = (value: bigint) => trimDecimal(formatStock(value));

async function summaries(tx: Transaction, storeId: string, where: ReturnType<typeof and>, limit: number, offset: number) {
  const rows = await tx.select({
    id: s.stockTakes.id, date: s.stockTakes.date, status: s.stockTakes.status, note: s.stockTakes.note,
    recordedByName: s.users.name, finishedAt: s.stockTakes.finishedAt,
    lineCount: sql<number>`(select count(*)::int from ${s.stockTakeLines} l where l.opname_id = ${s.stockTakes.id})`,
    countedCount: sql<number>`(select count(*)::int from ${s.stockTakeLines} l where l.opname_id = ${s.stockTakes.id} and l.jumlah_hitung is not null)`,
  }).from(s.stockTakes).leftJoin(s.users, eq(s.users.id, s.stockTakes.recordedBy))
    .where(and(eq(s.stockTakes.storeId, storeId), where))
    .orderBy(desc(s.stockTakes.date), desc(s.stockTakes.createdAt), desc(s.stockTakes.id)).limit(limit).offset(offset);
  return rows.map((row) => ({ ...row, status: row.status as 'berjalan' | 'selesai', finishedAt: row.finishedAt?.toISOString() ?? null }));
}

async function detail(tx: Transaction, storeId: string, stockTakeId: string) {
  const [head] = await summaries(tx, storeId, eq(s.stockTakes.id, stockTakeId), 1, 0);
  if (!head) return undefined;
  const lines = await tx.select({
    productId: s.stockTakeLines.productId, productName: s.products.name, unit: s.products.unit,
    recorded: s.stockTakeLines.recorded, counted: s.stockTakeLines.counted,
  }).from(s.stockTakeLines)
    .innerJoin(s.products, and(eq(s.products.id, s.stockTakeLines.productId), eq(s.products.storeId, s.stockTakeLines.storeId)))
    .where(and(eq(s.stockTakeLines.stockTakeId, stockTakeId), eq(s.stockTakeLines.storeId, storeId))).orderBy(s.products.name);
  const applied = new Map((await tx.select({ productId: s.stockMovements.productId, quantity: s.stockMovements.quantity }).from(s.stockMovements)
    .where(and(eq(s.stockMovements.storeId, storeId), eq(s.stockMovements.stockTakeId, stockTakeId)))).map((row) => [row.productId, row.quantity]));
  return {
    ...head,
    lines: lines.map((line) => ({
      productId: line.productId, productName: line.productName, unit: line.unit, recorded: trimDecimal(line.recorded),
      counted: line.counted === null ? null : trimDecimal(line.counted),
      difference: line.counted === null ? null : signed(parseStock(line.counted) - parseStock(line.recorded)),
      adjustment: head.status === 'selesai' && line.counted !== null ? trimDecimal(applied.get(line.productId) ?? '0') : null,
    })),
  };
}

export function stockTakeHandlers(deps: StoreDeps): Record<string, Handler> {
  return {
    [`GET ${M}/stock-takes`]: (request, reply) => inStore(deps, request, reply, async (tx) => {
      const query = request.query as z.infer<typeof apiSchema.dateRangeQuery>;
      const offset = offsetFrom(query.cursor);
      const rows = await summaries(tx, context(request).store.storeId, and(...withinRange(s.stockTakes.date, query)), query.limit + 1, offset);
      return { items: rows.slice(0, query.limit), nextCursor: rows.length > query.limit ? String(offset + query.limit) : null };
    }),

    [`POST ${M}/stock-takes`]: async (request, reply) => answer(reply)(await inStore(deps, request, reply, async (tx, today) => {
      const body = request.body as z.infer<typeof apiSchema.stockTakeBody>;
      const { store, userId } = context(request);
      await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`opname:${store.storeId}`}, 0))`);
      const [running] = await tx.select({ id: s.stockTakes.id }).from(s.stockTakes)
        .where(and(eq(s.stockTakes.storeId, store.storeId), eq(s.stockTakes.status, 'berjalan')));
      if (running) return refuse(tx, request, 'stok.opname_mulai', running.id, new Refused(409, 'opname_berjalan', 'Masih ada stok opname yang belum selesai. Selesaikan dulu sebelum memulai yang baru.'));
      const [{ stocked }] = await tx.select({ stocked: sql<number>`count(*)::int` }).from(s.products)
        .where(and(eq(s.products.storeId, store.storeId), eq(s.products.tracksStock, true), eq(s.products.isActive, true))) as [{ stocked: number }];
      if (stocked === 0) {
        return refuse(tx, request, 'stok.opname_mulai', null, new Refused(400, 'tidak_ada_barang_berstok', 'Belum ada barang yang stoknya dicatat. Nyalakan pencatatan stok di pengaturan barang.'));
      }
      const [take] = await tx.insert(s.stockTakes).values({ storeId: store.storeId, date: today, note: body.note || null, recordedBy: userId }).returning();
      // "Recorded" is filled in by the database from the balance of that moment.
      await tx.execute(sql`insert into baris_opname (opname_id, toko_id, produk_id)
        select ${take!.id}, p.toko_id, p.id from produk p where p.toko_id = ${store.storeId} and p.lacak_stok and p.aktif`);
      const count = stocked;
      await tx.insert(s.auditLogs).values({
        actorUserId: userId, actorRole: store.role, action: 'stok.opname_mulai', category: 'keuangan', storeId: store.storeId,
        objectType: 'stok_opname', objectId: take!.id, detail: { lines: count },
      });
      reply.status(201);
      return (await detail(tx, store.storeId, take!.id))!;
    })),

    [`GET ${M}/stock-takes/:stockTakeId`]: (request, reply) => inStore(deps, request, reply, async (tx) => {
      const { stockTakeId } = request.params as { stockTakeId: string };
      return (await detail(tx, context(request).store.storeId, stockTakeId)) ?? (() => { throw notFound(); })();
    }),

    [`PATCH ${M}/stock-takes/:stockTakeId/counts`]: async (request, reply) => answer(reply)(await inStore(deps, request, reply, async (tx) => {
      const { stockTakeId } = request.params as { stockTakeId: string };
      const { counts } = request.body as z.infer<typeof apiSchema.stockTakeCountBody>;
      const { storeId } = context(request).store;
      const [take] = await tx.select().from(s.stockTakes).where(and(eq(s.stockTakes.id, stockTakeId), eq(s.stockTakes.storeId, storeId))).for('update');
      if (!take) return refuse(tx, request, 'stok.opname_hitung', null, notFound());
      if (take.status === 'selesai') return refuse(tx, request, 'stok.opname_hitung', take.id, finished());
      const lines = await tx.select({ productId: s.stockTakeLines.productId, kind: s.products.kind, name: s.products.name, unit: s.products.unit })
        .from(s.stockTakeLines).innerJoin(s.products, and(eq(s.products.id, s.stockTakeLines.productId), eq(s.products.storeId, s.stockTakeLines.storeId)))
        .where(eq(s.stockTakeLines.stockTakeId, stockTakeId));
      for (const row of counts) {
        const line = lines.find((l) => l.productId === row.productId);
        if (!line) return refuse(tx, request, 'stok.opname_hitung', take.id, new Refused(400, 'barang_tidak_ikut_opname', 'Barang itu tidak termasuk dalam stok opname ini.'));
        if (line.kind !== 'timbang' && parseStock(row.counted) % 1000n !== 0n) {
          return refuse(tx, request, 'stok.opname_hitung', take.id, new Refused(400, 'jumlah_pecahan', `${line.name} dihitung per ${line.unit}, jadi jumlahnya harus bulat.`));
        }
      }
      for (const row of counts) {
        await tx.update(s.stockTakeLines).set({ counted: row.counted })
          .where(and(eq(s.stockTakeLines.stockTakeId, stockTakeId), eq(s.stockTakeLines.productId, row.productId), eq(s.stockTakeLines.storeId, storeId)));
      }
      return (await detail(tx, storeId, stockTakeId))!;
    })),

    [`POST ${M}/stock-takes/:stockTakeId/finish`]: async (request, reply) => answer(reply)(await inStore(deps, request, reply, async (tx) => {
      const { stockTakeId } = request.params as { stockTakeId: string };
      const { store, userId } = context(request);
      const [take] = await tx.select().from(s.stockTakes).where(and(eq(s.stockTakes.id, stockTakeId), eq(s.stockTakes.storeId, store.storeId))).for('update');
      if (!take) return refuse(tx, request, 'stok.opname_selesai', null, notFound());
      if (take.status === 'selesai') return refuse(tx, request, 'stok.opname_selesai', take.id, finished());
      const counted = (await tx.select().from(s.stockTakeLines).where(eq(s.stockTakeLines.stockTakeId, stockTakeId)).orderBy(s.stockTakeLines.productId))
        .filter((line) => line.counted !== null);
      if (counted.length === 0) return refuse(tx, request, 'stok.opname_selesai', take.id, new Refused(400, 'belum_ada_hitungan', 'Belum ada barang yang dihitung. Isi hasil hitung dulu.'));

      // Against the balance of NOW (locked), not the one at the start: sales during the count are not "missing goods".
      let changed = 0;
      for (const line of counted) {
        const [balance] = await tx.select().from(s.productStock)
          .where(and(eq(s.productStock.productId, line.productId), eq(s.productStock.storeId, store.storeId))).for('update');
        const change = parseStock(line.counted!) - parseStock(balance!.onHand);
        if (change === 0n) continue;
        const value = change < 0n ? -costOfStock(balance!.value, balance!.onHand, formatStock(-change)) : 0;
        await tx.insert(s.stockMovements).values({
          storeId: store.storeId, productId: line.productId, kind: 'penyesuaian', quantity: formatStock(change), value,
          reason: 'Stok opname', stockTakeId, recordedBy: userId,
        });
        changed += 1;
      }
      await tx.update(s.stockTakes).set({ status: 'selesai', finishedAt: deps.now() }).where(eq(s.stockTakes.id, stockTakeId));
      await tx.insert(s.auditLogs).values({
        actorUserId: userId, actorRole: store.role, action: 'stok.opname_selesai', category: 'keuangan', storeId: store.storeId,
        objectType: 'stok_opname', objectId: stockTakeId, detail: { counted: counted.length, adjusted: changed },
      });
      return (await detail(tx, store.storeId, stockTakeId))!;
    })),
  };
}
