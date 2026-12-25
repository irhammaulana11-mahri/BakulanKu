/**
 * RSP-2: moving stock between the stalls of one owner (Juragan). The move itself is one database function (`buat_transfer_stok`): it checks
 * that the caller owns both stalls, takes stock out of one and puts it into the other with the cost it carried, in one transaction, and
 * never touches the cash book. Here we only read the stalls' stock (each stall in its own context, nothing joined across stores), call
 * the function, and answer. A transfer is undone by `batalkan_transfer_stok`, only when the destination still holds what came in.
 */
import { schema as s, withContext } from '@bakulanku/db';
import type { apiSchema } from '@bakulanku/shared';
import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import type { z } from 'zod';
import type { Handler } from './auth';
import { fail } from './errors';
import { stallsOf } from './stalls';
import { context, inStore, M, Refused, type StoreDeps } from './store-scope';

type StallStock = z.infer<typeof apiSchema.stallStock>;
type Transfer = z.infer<typeof apiSchema.stockTransfer>;
const PER_STALL = 200;

const likeOf = (text: string) => `%${text.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

export function stockTransferHandlers(deps: StoreDeps): Record<string, Handler> {
  /** The awake stalls of the owner, main stall first. A stall that sleeps (plan fell back) is never part of a move. */
  const awakeStalls = (tx: Parameters<typeof stallsOf>[0], request: Parameters<typeof context>[0]) => {
    const { store } = context(request);
    return stallsOf(tx, store.parentStoreId ?? store.storeId, store, deps.now()).then((all) => all.filter((stall) => !stall.asleep));
  };

  /** Turns transfer rows into answers. Product names are read stall by stall, because a stall may only see its own goods. */
  async function viewOf(userId: string, ids: string[], mainId: string, stallNames: Map<string, string>): Promise<Transfer[]> {
    if (ids.length === 0) return [];
    const loaded = await withContext(deps.db, { userId, storeId: mainId }, async (tx) => {
      const rows = await tx.select({
        id: s.stockTransfers.id, number: s.stockTransfers.number, fromStoreId: s.stockTransfers.fromStoreId, toStoreId: s.stockTransfers.toStoreId,
        note: s.stockTransfers.note, status: s.stockTransfers.status, createdAt: s.stockTransfers.createdAt, createdByName: s.users.name,
        cancelledAt: s.stockTransfers.cancelledAt, cancelReason: s.stockTransfers.cancelReason,
      }).from(s.stockTransfers).innerJoin(s.users, eq(s.users.id, s.stockTransfers.createdBy))
        .where(inArray(s.stockTransfers.id, ids)).orderBy(desc(s.stockTransfers.number));
      const items = await tx.select({
        transferId: s.stockTransferItems.transferId, fromStoreId: s.stockTransferItems.fromStoreId, toStoreId: s.stockTransferItems.toStoreId,
        fromProductId: s.stockTransferItems.fromProductId, toProductId: s.stockTransferItems.toProductId,
        quantity: sql<string>`trim_scale(${s.stockTransferItems.quantity})::text`, costValue: s.stockTransferItems.costValue,
      }).from(s.stockTransferItems).where(inArray(s.stockTransferItems.transferId, ids)).orderBy(asc(s.stockTransferItems.id));
      return { rows, items };
    });
    const namesByProduct = new Map<string, { name: string; unit: string }>();
    for (const storeId of new Set(loaded.items.flatMap((item) => [item.fromStoreId, item.toStoreId]))) {
      const wanted = loaded.items.flatMap((item) => [item.fromProductId, item.toProductId]);
      const found = await withContext(deps.db, { userId, storeId }, (tx) => tx.select({ id: s.products.id, name: s.products.name, unit: s.products.unit })
        .from(s.products).where(and(eq(s.products.storeId, storeId), inArray(s.products.id, wanted))));
      for (const row of found) namesByProduct.set(row.id, { name: row.name, unit: row.unit });
    }
    return loaded.rows.map((row) => ({
      ...row, fromStoreName: stallNames.get(row.fromStoreId) ?? '', toStoreName: stallNames.get(row.toStoreId) ?? '',
      createdAt: row.createdAt.toISOString(), cancelledAt: row.cancelledAt?.toISOString() ?? null,
      items: loaded.items.filter((item) => item.transferId === row.id).map((item) => ({
        fromProductId: item.fromProductId, toProductId: item.toProductId, quantity: item.quantity, costValue: item.costValue,
        name: namesByProduct.get(item.fromProductId)?.name ?? '', toName: namesByProduct.get(item.toProductId)?.name ?? '',
        unit: namesByProduct.get(item.fromProductId)?.unit ?? '',
      })),
    }));
  }

  const groupOf = async (request: Parameters<typeof context>[0], reply: Parameters<Handler>[1]) => {
    const { store, userId } = context(request);
    const mainId = store.parentStoreId ?? store.storeId;
    const stalls = await inStore(deps, request, reply, async (tx) => awakeStalls(tx, request));
    return reply.sent ? null : { userId, mainId, stalls: stalls as Awaited<ReturnType<typeof awakeStalls>> };
  };

  return {
    [`GET ${M}/stalls/stock`]: async (request, reply) => {
      const query = request.query as z.infer<typeof apiSchema.stallStockQuery>;
      const group = await groupOf(request, reply);
      if (!group) return reply;
      const isEmpty = sql`${s.productStock.onHand} <= 0`;
      const isLow = sql`${s.productStock.minimum} > 0 AND ${s.productStock.onHand} <= ${s.productStock.minimum}`;
      const stalls: StallStock['stalls'] = [];
      for (const stall of group.stalls) {
        const rows = await withContext(deps.db, { userId: group.userId, storeId: stall.storeId }, (tx) => tx.select({
          productId: s.products.id, name: s.products.name, unit: s.products.unit, kind: s.products.kind, categoryName: s.categories.name,
          onHand: sql<string>`trim_scale(${s.productStock.onHand})::text`, minimum: sql<string | null>`trim_scale(${s.productStock.minimum})::text`,
          empty: sql<boolean>`(${isEmpty})`, low: sql<boolean>`coalesce(${isLow}, false)`,
        }).from(s.products)
          .innerJoin(s.productStock, and(eq(s.productStock.productId, s.products.id), eq(s.productStock.storeId, s.products.storeId)))
          .leftJoin(s.categories, eq(s.categories.id, s.products.categoryId))
          .where(and(
            eq(s.products.storeId, stall.storeId), eq(s.products.tracksStock, true), eq(s.products.isActive, true),
            query.q ? sql`${s.products.name} ilike ${likeOf(query.q)}` : undefined,
            query.level === 'perhatian' ? sql`(${isEmpty} OR ${isLow})` : undefined,
          ))
          .orderBy(asc(s.products.name), asc(s.products.id)).limit(PER_STALL + 1));
        stalls.push({
          storeId: stall.storeId, name: stall.name, isMain: stall.isMain, truncated: rows.length > PER_STALL,
          items: rows.slice(0, PER_STALL).map(({ empty, low, ...row }) => ({ ...row, level: empty ? 'habis' as const : low ? 'menipis' as const : 'ada' as const })),
        });
      }
      return { stalls };
    },

    [`GET ${M}/stalls/transfers`]: async (request, reply) => {
      const group = await groupOf(request, reply);
      if (!group) return reply;
      const ids = await withContext(deps.db, { userId: group.userId, storeId: group.mainId }, (tx) => tx.select({ id: s.stockTransfers.id })
        .from(s.stockTransfers).where(eq(s.stockTransfers.groupStoreId, group.mainId)).orderBy(desc(s.stockTransfers.number)).limit(50));
      const names = new Map(group.stalls.map((stall) => [stall.storeId, stall.name]));
      return { items: await viewOf(group.userId, ids.map((row) => row.id), group.mainId, names) };
    },

    [`POST ${M}/stalls/transfers`]: async (request, reply) => {
      const body = request.body as z.infer<typeof apiSchema.transferBody>;
      const key = request.headers['idempotency-key'] as string;
      const group = await groupOf(request, reply);
      if (!group) return reply;
      const payload = JSON.stringify(body.items.map((item) => ({ dari_produk: item.fromProductId, ke_produk: item.toProductId, jumlah: item.quantity })));
      const made = await inStore(deps, request, reply, async (tx) => {
        const awake = new Set(group.stalls.map((stall) => stall.storeId));
        if (!awake.has(body.fromStoreId) || !awake.has(body.toStoreId)) throw new Refused(404, 'lapak_tidak_ada', 'Lapak tidak ditemukan atau sedang tidak aktif.');
        const result = await tx.execute(sql`select buat_transfer_stok(${body.fromStoreId}::uuid, ${body.toStoreId}::uuid, ${body.note ?? null}, ${key}, ${payload}::jsonb) as id`);
        return (result.rows[0] as { id: string }).id;
      }, { action: 'transfer_stok.buat', category: 'keuangan', objectType: 'transfer_stok' });
      if (reply.sent) return reply;
      const names = new Map(group.stalls.map((stall) => [stall.storeId, stall.name]));
      reply.status(201);
      return (await viewOf(group.userId, [made as string], group.mainId, names))[0];
    },

    [`POST ${M}/stalls/transfers/:transferId/void`]: async (request, reply) => {
      const { transferId } = request.params as { transferId: string };
      const { reason } = request.body as z.infer<typeof apiSchema.reasonBody>;
      const group = await groupOf(request, reply);
      if (!group) return reply;
      await inStore(deps, request, reply, async (tx) => {
        await tx.execute(sql`select batalkan_transfer_stok(${transferId}::uuid, ${reason})`);
      }, { action: 'transfer_stok.batal', category: 'keuangan', objectType: 'transfer_stok', objectId: transferId, reason });
      if (reply.sent) return reply;
      const names = new Map(group.stalls.map((stall) => [stall.storeId, stall.name]));
      return (await viewOf(group.userId, [transferId], group.mainId, names))[0];
    },

    /**
     * The same good in another stall. Only what makes it the same good is copied (name, kind, unit, ingredient or not, and for packaged goods the
     * price of the base unit); the destination keeps its own category, prices and stock, which start empty. Juragan has no cap on goods, so no room check.
     */
    [`POST ${M}/stalls/product-copy`]: async (request, reply) => {
      const body = request.body as z.infer<typeof apiSchema.productCopyBody>;
      const group = await groupOf(request, reply);
      if (!group) return reply;
      const awake = new Set(group.stalls.map((stall) => stall.storeId));
      if (body.fromStoreId === body.toStoreId || !awake.has(body.fromStoreId) || !awake.has(body.toStoreId)) {
        return fail(reply, 404, 'lapak_tidak_ada', 'Lapak tidak ditemukan atau sedang tidak aktif.');
      }
      try {
        const source = await withContext(deps.db, { userId: group.userId, storeId: body.fromStoreId }, async (tx) => {
          const [row] = await tx.select({
            name: s.products.name, kind: s.products.kind, unit: s.products.unit, tobacco: s.products.tobacco, isIngredient: s.products.isIngredient,
            basePrice: s.productUnits.price,
          }).from(s.products).innerJoin(s.productUnits, and(eq(s.productUnits.productId, s.products.id), eq(s.productUnits.isBase, true)))
            .where(and(eq(s.products.storeId, body.fromStoreId), eq(s.products.id, body.productId)));
          return row;
        });
        if (!source) throw new Refused(404, 'produk_tidak_ada', 'Barang tidak ditemukan.');
        const copied = await withContext(deps.db, { userId: group.userId, storeId: body.toStoreId }, async (tx) => {
          let categoryTobacco = false;
          if (body.categoryId) {
            const [category] = await tx.select({ tobacco: s.categories.tobacco }).from(s.categories)
              .where(and(eq(s.categories.id, body.categoryId), eq(s.categories.storeId, body.toStoreId)));
            if (!category) throw new Refused(400, 'kategori_tidak_ada', 'Kategori tidak ditemukan di lapak tujuan.');
            categoryTobacco = category.tobacco;
          }
          if (source.tobacco !== categoryTobacco) {
            throw new Refused(409, 'tembakau_beda', source.tobacco
              ? 'Rokok harus masuk kategori rokok di lapak tujuan.' : 'Kategori rokok hanya untuk barang rokok.');
          }
          const [product] = await tx.insert(s.products).values({
            storeId: body.toStoreId, name: source.name, categoryId: body.categoryId, kind: source.kind, unit: source.unit,
            tracksStock: true, isIngredient: source.isIngredient,
          }).returning({ id: s.products.id, name: s.products.name });
          if (source.kind === 'kemasan' && source.basePrice !== null) {
            await tx.update(s.productUnits).set({ price: source.basePrice })
              .where(and(eq(s.productUnits.productId, product!.id), eq(s.productUnits.isBase, true)));
          }
          return product!;
        });
        reply.status(201);
        return { productId: copied.id, name: copied.name };
      } catch (error) {
        if (error instanceof Refused) return fail(reply, error.status, error.code, error.answer);
        throw error;
      }
    },
  };
}
