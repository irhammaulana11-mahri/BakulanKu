/**
 * Feature 4: suppliers and purchases ("kulakan"). A purchase puts the goods into stock WITH what they cost (so the weighted average cost
 * of goods stays right), writes the expense and its cash entry, all in one transaction (rule 12). The database checks again at commit
 * that the lines add up to the total and match the stock movements (`periksa_kulakan`). Cancelling is the owner's alone, audited,
 * refusals included, and reverses every one of those rows instead of deleting any.
 */
import { schema as s, type Transaction } from '@bakulanku/db';
import { apiSchema, formatStock, parseStock, toBaseQuantity } from '@bakulanku/shared';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import type { FastifyRequest } from 'fastify';
import type { z } from 'zod';
import { trimDecimal } from '../store-time';
import { maskPhone } from './admin-stores';
import type { Handler } from './auth';
import { fail } from './errors';
import { offsetFrom, withinRange } from './expenses';
import { context, inStore, M, Refused, type StoreDeps } from './store-scope';

type PurchaseBody = z.infer<typeof apiSchema.purchaseBody>;
type SupplierRow = typeof s.suppliers.$inferSelect;

const VOID_ACTION = 'kulakan.batal';
const SUPPLIER_TAKEN = new Refused(409, 'pemasok_sudah_ada', 'Sudah ada pemasok dengan nama itu.');

const supplierView = (row: SupplierRow) => ({
  id: row.id, name: row.name, phone: row.phone ? maskPhone(row.phone) : null, note: row.note, isActive: row.isActive,
});

async function purchaseView(tx: Transaction, storeId: string, purchaseId: string) {
  const [row] = await tx.select({
    id: s.purchases.id, date: s.purchases.date, total: s.purchases.total, note: s.purchases.note, voidedAt: s.purchases.voidedAt,
    createdAt: s.purchases.createdAt, supplierId: s.suppliers.id, supplierName: s.suppliers.name,
  }).from(s.purchases).leftJoin(s.suppliers, and(eq(s.suppliers.id, s.purchases.supplierId), eq(s.suppliers.storeId, s.purchases.storeId)))
    .where(and(eq(s.purchases.id, purchaseId), eq(s.purchases.storeId, storeId)));
  if (!row) return undefined;
  const items = await tx.select({
    productId: s.purchaseItems.productId, productName: s.products.name, unit: s.products.unit,
    quantity: s.purchaseItems.quantity, cost: s.purchaseItems.cost,
  }).from(s.purchaseItems).innerJoin(s.products, and(eq(s.products.id, s.purchaseItems.productId), eq(s.products.storeId, s.purchaseItems.storeId)))
    .where(and(eq(s.purchaseItems.purchaseId, purchaseId), eq(s.purchaseItems.storeId, storeId))).orderBy(s.products.name);
  return {
    id: row.id, date: row.date, total: row.total, note: row.note,
    supplier: row.supplierId ? { id: row.supplierId, name: row.supplierName! } : null,
    items: items.map((item) => ({ ...item, quantity: trimDecimal(item.quantity) })),
    voidedAt: row.voidedAt?.toISOString() ?? null, createdAt: row.createdAt.toISOString(),
  };
}

/** What a retry with the same key must match: the same person, day, supplier and lines. */
async function sameRequest(tx: Transaction, earlier: typeof s.purchases.$inferSelect, body: PurchaseBody, userId: string, base: Map<string, bigint>) {
  if (earlier.recordedBy !== userId || (earlier.supplierId ?? null) !== (body.supplierId ?? null)
    || earlier.note !== (body.note || null) || (body.date !== undefined && earlier.date !== body.date)) return false;
  const lines = await tx.select().from(s.purchaseItems).where(eq(s.purchaseItems.purchaseId, earlier.id));
  return lines.length === body.items.length && lines.every((line) => {
    const asked = body.items.find((item) => item.productId === line.productId);
    return asked !== undefined && asked.totalCost === line.cost && base.get(line.productId) === parseStock(line.quantity);
  });
}

/** Each line in base units, and the product it is for. Everything wrong with a line is said before anything is written. */
async function resolveLines(tx: Transaction, storeId: string, body: PurchaseBody) {
  const products = await tx.select().from(s.products)
    .where(and(eq(s.products.storeId, storeId), inArray(s.products.id, body.items.map((item) => item.productId))));
  const units = await tx.select().from(s.productUnits)
    .where(and(eq(s.productUnits.storeId, storeId), inArray(s.productUnits.productId, body.items.map((item) => item.productId))));
  const base = new Map<string, bigint>();
  for (const line of body.items) {
    const product = products.find((p) => p.id === line.productId);
    if (!product) throw new Refused(404, 'produk_tidak_ada', 'Barang tidak ditemukan.');
    if (!product.tracksStock) {
      throw new Refused(400, 'stok_tidak_dicatat', `Stok ${product.name} tidak dicatat. Nyalakan pencatatan stok dulu di pengaturan barang.`);
    }
    const unit = line.unitId ? units.find((u) => u.id === line.unitId && u.productId === product.id) : units.find((u) => u.productId === product.id && u.isBase);
    if (!unit || !unit.isActive) throw new Refused(400, 'satuan_tidak_ada', `Satuan untuk ${product.name} tidak ditemukan atau sudah tidak dipakai.`);
    let quantity: bigint;
    try {
      quantity = parseStock(toBaseQuantity(line.quantity, unit.content));
    } catch {
      throw new Refused(400, 'jumlah_tidak_bisa', `Jumlah ${product.name} tidak bisa diubah ke ${product.unit} dengan tepat. Periksa angkanya.`);
    }
    if (product.kind !== 'timbang' && quantity % 1000n !== 0n) {
      throw new Refused(400, 'jumlah_pecahan', `${product.name} dihitung per ${product.unit}, jadi jumlahnya harus bulat.`);
    }
    if (quantity <= 0n) throw new Refused(400, 'jumlah_nol', `Jumlah ${product.name} harus lebih dari nol.`);
    base.set(product.id, quantity);
  }
  return { products, base };
}

async function create(tx: Transaction, request: FastifyRequest, reply: { status: (code: number) => unknown }, today: string) {
  const body = request.body as PurchaseBody;
  const key = request.headers['idempotency-key'] as string;
  const { store, userId } = context(request);

  // Same key at the same moment: the second waits, then finds the first one's purchase.
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`kulakan:${store.storeId}:${key}`}, 0))`);
  const { base } = await resolveLines(tx, store.storeId, body);
  const [earlier] = await tx.select().from(s.purchases).where(and(eq(s.purchases.storeId, store.storeId), eq(s.purchases.idempotencyKey, key)));
  if (earlier) {
    if (!(await sameRequest(tx, earlier, body, userId, base))) {
      throw new Refused(409, 'kunci_dipakai', 'Permintaan ini sudah dipakai untuk kulakan lain. Muat ulang lalu coba lagi.');
    }
    reply.status(201);
    return (await purchaseView(tx, store.storeId, earlier.id))!;
  }

  const date = body.date ?? today;
  if (date > today) throw new Refused(400, 'tanggal_nanti', 'Tanggal kulakan tidak boleh lewat dari hari ini.');
  if (date <= '2000-01-01') throw new Refused(400, 'tanggal_lama', 'Tanggal kulakan terlalu lama.');
  if (body.supplierId) {
    const [supplier] = await tx.select().from(s.suppliers).where(and(eq(s.suppliers.id, body.supplierId), eq(s.suppliers.storeId, store.storeId)));
    if (!supplier || !supplier.isActive) throw new Refused(404, 'pemasok_tidak_ada', 'Pemasok tidak ditemukan atau sudah dinonaktifkan.');
  }
  const total = body.items.reduce((sum, item) => sum + item.totalCost, 0);
  if (!Number.isSafeInteger(total)) throw new Refused(400, 'total_terlalu_besar', 'Total kulakan terlalu besar.');

  // The money first (the purchase points at the expense), then the stock, then the lines. Rows of one product are locked in a fixed
  // order so two purchases of the same goods cannot wait on each other.
  const note = body.note || null;
  const [expense] = await tx.insert(s.expenses).values({
    storeId: store.storeId, category: 'kulakan', amount: total, note, date, recordedBy: userId,
  }).returning();
  await tx.insert(s.cashEntries).values({
    storeId: store.storeId, direction: 'keluar', amount: total, source: 'pengeluaran', expenseId: expense!.id, description: note, date, recordedBy: userId,
  });
  const [purchase] = await tx.insert(s.purchases).values({
    storeId: store.storeId, supplierId: body.supplierId ?? null, date, total, note, expenseId: expense!.id, recordedBy: userId, idempotencyKey: key,
  }).returning();
  const lines = [...body.items].sort((a, b) => (a.productId < b.productId ? -1 : 1));
  for (const line of lines) {
    await tx.select().from(s.productStock).where(and(eq(s.productStock.productId, line.productId), eq(s.productStock.storeId, store.storeId))).for('update');
    const quantity = formatStock(base.get(line.productId)!);
    const [movement] = await tx.insert(s.stockMovements).values({
      storeId: store.storeId, productId: line.productId, kind: 'masuk', quantity, value: line.totalCost, recordedBy: userId,
    }).returning({ id: s.stockMovements.id });
    await tx.insert(s.purchaseItems).values({
      purchaseId: purchase!.id, storeId: store.storeId, productId: line.productId, quantity, cost: line.totalCost, movementId: movement!.id,
    });
  }
  reply.status(201);
  return (await purchaseView(tx, store.storeId, purchase!.id))!;
}

/**
 * A refusal is returned rather than thrown: the transaction then commits, keeping the audit row of the refused attempt (rule 4).
 * Nothing else has been written at that point.
 */
async function voidPurchase(tx: Transaction, request: FastifyRequest, now: Date) {
  const { purchaseId } = request.params as { purchaseId: string };
  const { reason } = request.body as z.infer<typeof apiSchema.reasonBody>;
  const { store, userId } = context(request);
  const audit = (result: 'berhasil' | 'ditolak', detail: Record<string, unknown>) => tx.insert(s.auditLogs).values({
    actorUserId: userId, actorRole: store.role, action: VOID_ACTION, result, category: 'keuangan', storeId: store.storeId,
    objectType: 'kulakan', objectId: purchaseId, reason, detail,
  });
  const refuse = async (status: number, code: string, answer: string) => {
    await audit('ditolak', { code });
    return new Refused(status, code, answer);
  };

  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`kulakan:${purchaseId}`}, 0))`);
  const [purchase] = await tx.select().from(s.purchases).where(and(eq(s.purchases.id, purchaseId), eq(s.purchases.storeId, store.storeId)));
  if (!purchase) return refuse(404, 'kulakan_tidak_ada', 'Kulakan tidak ditemukan.');
  // The expense row is what a cash-book correction locks too, so the two cannot both reverse the same money.
  await tx.select({ id: s.expenses.id }).from(s.expenses).where(and(eq(s.expenses.id, purchase.expenseId), eq(s.expenses.storeId, store.storeId))).for('update');
  const [fresh] = await tx.select({ voidedAt: s.purchases.voidedAt }).from(s.purchases).where(eq(s.purchases.id, purchase.id));
  if (purchase.voidedAt || fresh?.voidedAt) return refuse(409, 'sudah_dibatalkan', 'Kulakan ini sudah dibatalkan.');

  const [original] = await tx.select().from(s.cashEntries).where(and(
    eq(s.cashEntries.storeId, store.storeId), eq(s.cashEntries.expenseId, purchase.expenseId), sql`${s.cashEntries.reversesId} is null`));
  if (!original) throw new Error(`purchase ${purchase.id} has no cash entry`);
  const [corrected] = await tx.select({ id: s.cashEntries.id }).from(s.cashEntries).where(eq(s.cashEntries.reversesId, original.id));
  if (corrected) return refuse(409, 'kas_sudah_dikoreksi', 'Uang keluar untuk kulakan ini sudah dikoreksi di buku kas.');

  // Goods already sold or counted away cannot come back out of stock: the books would go below what is there, or take back cost that
  // already left with a sale. The owner fixes that with a stock count instead.
  const lines = await tx.select().from(s.purchaseItems).where(eq(s.purchaseItems.purchaseId, purchase.id)).orderBy(s.purchaseItems.productId);
  for (const line of lines) {
    const [balance] = await tx.select().from(s.productStock).where(and(eq(s.productStock.productId, line.productId), eq(s.productStock.storeId, store.storeId))).for('update');
    if (!balance || parseStock(balance.onHand) < parseStock(line.quantity) || balance.value < line.cost) {
      return refuse(409, 'stok_sudah_terpakai', 'Sebagian barang dari kulakan ini sudah terjual atau berkurang. Koreksi lewat stok opname.');
    }
  }
  for (const line of lines) {
    await tx.insert(s.stockMovements).values({
      storeId: store.storeId, productId: line.productId, kind: 'penyesuaian', quantity: `-${trimDecimal(line.quantity)}`, value: -line.cost,
      reason: `Kulakan dibatalkan: ${reason}`, recordedBy: userId,
    });
  }
  // Dated like the original, so that day's money out comes back to what really happened; the row itself is new.
  const [reversal] = await tx.insert(s.cashEntries).values({
    storeId: store.storeId, direction: 'masuk', amount: original.amount, source: 'koreksi', expenseId: purchase.expenseId,
    reversesId: original.id, description: reason, date: original.date, recordedBy: userId,
  }).returning({ id: s.cashEntries.id });
  await tx.update(s.expenses).set({ voidedAt: now, voidedBy: userId }).where(eq(s.expenses.id, purchase.expenseId));
  await tx.update(s.purchases).set({ voidedAt: now, voidedBy: userId }).where(eq(s.purchases.id, purchase.id));
  await audit('berhasil', { total: purchase.total, date: purchase.date, lines: lines.length, cashEntryId: reversal!.id });
  return (await purchaseView(tx, store.storeId, purchase.id))!;
}

export function purchaseHandlers(deps: StoreDeps): Record<string, Handler> {
  return {
    [`GET ${M}/suppliers`]: (request, reply) => inStore(deps, request, reply, async (tx) => {
      const query = request.query as z.infer<typeof apiSchema.supplierQuery>;
      const offset = offsetFrom(query.cursor);
      const rows = await tx.select().from(s.suppliers)
        .where(and(eq(s.suppliers.storeId, context(request).store.storeId), ...(query.includeInactive === 'true' ? [] : [eq(s.suppliers.isActive, true)])))
        .orderBy(sql`lower(${s.suppliers.name})`, s.suppliers.id).limit(query.limit + 1).offset(offset);
      return { items: rows.slice(0, query.limit).map(supplierView), nextCursor: rows.length > query.limit ? String(offset + query.limit) : null };
    }),

    [`POST ${M}/suppliers`]: (request, reply) => inStore(deps, request, reply, async (tx) => {
      const body = request.body as z.infer<typeof apiSchema.supplierBody>;
      const { storeId } = context(request).store;
      const [same] = await tx.select({ id: s.suppliers.id }).from(s.suppliers)
        .where(and(eq(s.suppliers.storeId, storeId), sql`lower(trim(${s.suppliers.name})) = lower(trim(${body.name}))`));
      if (same) throw SUPPLIER_TAKEN;
      const [row] = await tx.insert(s.suppliers).values({ storeId, name: body.name, phone: body.phone ?? null, note: body.note || null }).returning();
      reply.status(201);
      return supplierView(row!);
    }),

    [`PATCH ${M}/suppliers/:supplierId`]: (request, reply) => inStore(deps, request, reply, async (tx) => {
      const { supplierId } = request.params as { supplierId: string };
      const body = request.body as z.infer<typeof apiSchema.supplierPatchBody>;
      const { storeId } = context(request).store;
      if (body.name) {
        const [same] = await tx.select({ id: s.suppliers.id }).from(s.suppliers).where(and(
          eq(s.suppliers.storeId, storeId), sql`lower(trim(${s.suppliers.name})) = lower(trim(${body.name}))`, sql`${s.suppliers.id} <> ${supplierId}`));
        if (same) throw SUPPLIER_TAKEN;
      }
      const [row] = await tx.update(s.suppliers).set({
        ...(body.name !== undefined && { name: body.name }), ...(body.phone !== undefined && { phone: body.phone }),
        ...(body.note !== undefined && { note: body.note || null }), ...(body.isActive !== undefined && { isActive: body.isActive }),
      }).where(and(eq(s.suppliers.id, supplierId), eq(s.suppliers.storeId, storeId))).returning();
      if (!row) throw new Refused(404, 'pemasok_tidak_ada', 'Pemasok tidak ditemukan.');
      return supplierView(row);
    }),

    [`GET ${M}/purchases`]: (request, reply) => inStore(deps, request, reply, async (tx) => {
      const query = request.query as z.infer<typeof apiSchema.dateRangeQuery>;
      const { storeId } = context(request).store;
      const offset = offsetFrom(query.cursor);
      const rows = await tx.select({
        id: s.purchases.id, date: s.purchases.date, total: s.purchases.total, voidedAt: s.purchases.voidedAt, supplierName: s.suppliers.name,
        itemCount: sql<number>`(select count(*)::int from ${s.purchaseItems} where ${s.purchaseItems.purchaseId} = ${s.purchases.id})`,
      }).from(s.purchases).leftJoin(s.suppliers, and(eq(s.suppliers.id, s.purchases.supplierId), eq(s.suppliers.storeId, s.purchases.storeId)))
        .where(and(eq(s.purchases.storeId, storeId), ...withinRange(s.purchases.date, query)))
        .orderBy(desc(s.purchases.date), desc(s.purchases.createdAt), desc(s.purchases.id)).limit(query.limit + 1).offset(offset);
      return {
        items: rows.slice(0, query.limit).map((row) => ({ ...row, voidedAt: row.voidedAt?.toISOString() ?? null })),
        nextCursor: rows.length > query.limit ? String(offset + query.limit) : null,
      };
    }),

    [`POST ${M}/purchases`]: (request, reply) => inStore(deps, request, reply, (tx, today) => create(tx, request, reply, today)),

    [`GET ${M}/purchases/:purchaseId`]: (request, reply) => inStore(deps, request, reply, async (tx) => {
      const { purchaseId } = request.params as { purchaseId: string };
      const view = await purchaseView(tx, context(request).store.storeId, purchaseId);
      if (!view) throw new Refused(404, 'kulakan_tidak_ada', 'Kulakan tidak ditemukan.');
      return view;
    }),

    [`POST ${M}/purchases/:purchaseId/void`]: async (request, reply) => {
      const outcome = await inStore(deps, request, reply, (tx) => voidPurchase(tx, request, deps.now()));
      return outcome instanceof Refused ? fail(reply, outcome.status, outcome.code, outcome.answer) : outcome;
    },
  };
}
