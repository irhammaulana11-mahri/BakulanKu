/**
 * Kasir: a buyer standing at the stall. The sale is finished and paid on the spot, so the order, its payment, the cash book, the
 * stock taken out and the cost of goods are written in one database transaction. Prices are read here, never accepted.
 */
import { schema as s, storeCanTakeOrder, type Transaction } from '@bakulanku/db';
import { canUse, estimateReadyAt, hasPermission, parseQuantity, POS_VOID_WINDOW_HOURS, parseStock, priceLine, sumRupiah, toBaseQuantity, type apiSchema } from '@bakulanku/shared';
import { and, asc, desc, eq, inArray, lte, sql } from 'drizzle-orm';
import type { FastifyRequest } from 'fastify';
import type { z } from 'zod';
import type { StoreAccess } from '../guard';
import { hashSessionToken } from '../session';
import { trimDecimal } from '../store-time';
import type { Handler } from './auth';
import { lockCustomer } from './customers';
import { view, views } from './merchant-orders';
import { takeFromStock } from './pickups';
import { fail } from './errors';
import { context, inStore, M, Refused, type StoreDeps } from './store-scope';

const VOID_ACTION = 'kasir.dibatalkan';

type SaleBody = z.infer<typeof apiSchema.posSaleBody>;

/** Shown on the order and the receipt: nobody is asked for a name or a number at the stall. */
export const WALK_IN_BUYER = 'Pembeli di lapak';

/** The lines as the store sells them right now. Unlike an online order, tobacco is allowed, since the buyer is standing there. */
export async function priceLines(tx: Transaction, storeId: string, today: string, items: SaleBody['items']) {
  const rows = await tx.select({ unit: s.productUnits, product: s.products }).from(s.productUnits)
    .innerJoin(s.products, eq(s.products.id, s.productUnits.productId))
    .where(and(inArray(s.productUnits.id, items.map((i) => i.unitId)), eq(s.products.storeId, storeId),
      eq(s.products.isActive, true), eq(s.products.isIngredient, false), eq(s.productUnits.isActive, true)));
  const daily = await tx.selectDistinctOn([s.dailyPrices.productId], { productId: s.dailyPrices.productId, price: s.dailyPrices.price })
    .from(s.dailyPrices).where(and(inArray(s.dailyPrices.productId, items.map((i) => i.productId)), lte(s.dailyPrices.date, today)))
    .orderBy(s.dailyPrices.productId, desc(s.dailyPrices.date));

  return items.map((item) => {
    const row = rows.find((r) => r.unit.id === item.unitId && r.product.id === item.productId);
    const usesDaily = row && row.unit.isBase && row.product.kind !== 'kemasan';
    const price = !row ? null : usesDaily ? daily.find((d) => d.productId === row.product.id)?.price ?? null : row.unit.price;
    if (!row || price === null) {
      throw new Refused(400, 'barang_tidak_tersedia', 'Ada barang yang tidak dijual atau belum ada harganya. Muat ulang halaman Kasir.');
    }
    const { product, unit } = row;
    if (!product.inStock && !product.tracksStock) throw new Refused(409, 'barang_habis', `${product.name} sedang ditandai kosong.`);
    const weighed = unit.isBase && product.kind === 'timbang';
    if (!weighed && parseQuantity(item.quantity) % 1000n !== 0n) {
      throw new Refused(400, 'jumlah_pecahan', `${product.name} dijual per ${unit.name}, jadi jumlahnya harus bulat.`);
    }
    const wholesale = unit.wholesalePrice !== null && unit.wholesaleMinQuantity !== null
      ? { price: unit.wholesalePrice, minQuantity: trimDecimal(unit.wholesaleMinQuantity) } : undefined;
    const line = priceLine(item.quantity, { price, wholesale }, { weighed });
    return {
      storeId, productId: product.id, unitId: unit.id, productName: product.name, unit: unit.name, tracksStock: product.tracksStock,
      serviceDurationHours: product.serviceDurationHours ?? null,
      content: trimDecimal(unit.content), requestedQuantity: item.quantity, finalQuantity: item.quantity,
      unitPrice: line.unitPrice, estimatedSubtotal: line.total, finalSubtotal: line.total,
    };
  });
}

/** Stock counts what is on the shelf: the goods are in the buyer's hands, so none of it can be spoken for. */
export async function checkShelf(tx: Transaction, lines: Awaited<ReturnType<typeof priceLines>>) {
  const needed = new Map<string, { name: string; base: bigint }>();
  for (const line of lines.filter((l) => l.tracksStock)) {
    const entry = needed.get(line.productId) ?? { name: line.productName, base: 0n };
    try {
      entry.base += parseStock(toBaseQuantity(line.finalQuantity, line.content));
    } catch (error) {
      if (!(error instanceof RangeError)) throw error;
      throw new Refused(400, 'jumlah_terlalu_besar', `Jumlah ${line.productName} terlalu besar. Periksa lagi jumlahnya.`);
    }
    needed.set(line.productId, entry);
  }
  if (needed.size === 0) return;
  // Locked in product order, as everyone who changes stock does, so two sales at once cannot both take the last piece.
  const balances = await tx.select().from(s.productStock).where(inArray(s.productStock.productId, [...needed.keys()]))
    .orderBy(asc(s.productStock.productId)).for('update');
  for (const [productId, { name, base }] of needed) {
    const balance = balances.find((b) => b.productId === productId);
    if (!balance || parseStock(balance.onHand) < base) {
      throw new Refused(409, 'stok_kurang', `Stok ${name} tidak cukup untuk jumlah ini. Cek lagi stoknya.`);
    }
  }
}

/** Bon is for those who manage it, on a plan that has it. Checked first, before anything is looked up or written. */
export function assertMayUseBon(store: StoreAccess, deps: StoreDeps) {
  if (!hasPermission(store, 'bon.kelola')) throw new Refused(403, 'tidak_diizinkan', 'Hanya pemilik toko yang boleh mencatat bon. Minta ke pemilik toko.');
  if (!canUse('customer_credit', store, deps.now())) {
    throw new Refused(403, 'fitur_paket', 'Bon pelanggan ada di paket Pedagang. Naikkan paket untuk memakainya.');
  }
}

export interface SalePayment {
  order: typeof s.orders.$inferSelect;
  total: number;
  channel: 'tunai' | 'qris_di_lapak' | 'bon';
  customerId?: string;
  /** The request's idempotency key: kept on the receivable, so a debt is never written twice. */
  key: string;
  today: string;
  userId: string;
  store: StoreAccess;
  now: Date;
  deps: StoreDeps;
}

/**
 * How a Kasir order is paid: a debt on the customer's bon, or a payment with its cash book entry. Shared by the sale at the stall and
 * the paying of an open bill, so both book money the same way. The caller's transaction holds the order.
 */
export async function recordSalePayment(tx: Transaction, ctx: SalePayment) {
  const { order, total, channel, customerId, key, today, userId, store, now, deps } = ctx;
  const onCredit = channel === 'bon';
  if (onCredit) assertMayUseBon(store, deps);
  const debtor = onCredit ? await lockCustomer(tx, store.storeId, customerId!) : null;
  if (debtor) {
    if (!debtor.customer.isActive) throw new Refused(409, 'pelanggan_nonaktif', 'Pelanggan ini sudah dinonaktifkan.');
    if (debtor.customer.creditLimit !== null && debtor.balance + total > debtor.customer.creditLimit) {
      throw new Refused(409, 'melebihi_batas_bon', 'Bon ini melewati batas bon pelanggan.');
    }
  }
  if (debtor && total > 0) {
    await tx.insert(s.receivables).values({
      storeId: store.storeId, customerId: debtor.customer.id, kind: 'utang', amount: total, orderId: order.id,
      note: `Kasir #${order.number}`, recordedBy: userId, idempotencyKey: key,
    });
  } else if (!debtor && total > 0) {
    await tx.insert(s.payments).values({
      storeId: store.storeId, orderId: order.id, channel: channel as 'tunai' | 'qris_di_lapak', status: 'lunas', amount: total, paidAt: now,
    });
    await tx.insert(s.cashEntries).values({
      storeId: store.storeId, direction: 'masuk', amount: total, source: 'kasir', channel: channel as 'tunai' | 'qris_di_lapak',
      orderId: order.id, description: `Kasir #${order.number}`, date: today, recordedBy: userId,
    });
  }
}

/**
 * Takes a sale at the stall back: the goods return to stock at the cost they left with, the money is reversed in the cash book, and the
 * order is marked cancelled. A refusal is returned rather than thrown, so the audit row of the refused attempt is kept (rule 4).
 */
async function voidSale(tx: Transaction, request: FastifyRequest, now: Date) {
  const { orderId } = request.params as { orderId: string };
  const { reason } = request.body as z.infer<typeof apiSchema.reasonBody>;
  const { store, userId } = context(request);
  const audit = (result: 'berhasil' | 'ditolak', detail: Record<string, unknown>) => tx.insert(s.auditLogs).values({
    actorUserId: userId, actorRole: store.role, action: VOID_ACTION, result, category: 'keuangan', storeId: store.storeId,
    objectType: 'pesanan', objectId: orderId, reason, detail,
  });
  const refuse = async (status: number, code: string, answer: string) => {
    await audit('ditolak', { code });
    return new Refused(status, code, answer);
  };

  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`kasir-batal:${orderId}`}, 0))`);
  const [order] = await tx.select().from(s.orders)
    .where(and(eq(s.orders.id, orderId), eq(s.orders.storeId, store.storeId), eq(s.orders.source, 'kasir'))).for('update');
  if (!order) return refuse(404, 'penjualan_tidak_ada', 'Penjualan Kasir tidak ditemukan.');
  if (order.status === 'dibatalkan') return refuse(409, 'sudah_dibatalkan', 'Penjualan ini sudah dibatalkan.');
  if (order.status !== 'selesai') {
    return refuse(409, 'bill_belum_dibayar', 'Bill ini belum dibayar, jadi tidak bisa dibatalkan lewat riwayat penjualan. Batalkan bill-nya dari daftar bill.');
  }
  // The window runs from the moment it was paid: a bill may have been opened long before.
  if (now.getTime() - (order.completedAt ?? order.createdAt).getTime() > POS_VOID_WINDOW_HOURS * 3_600_000) {
    return refuse(409, 'lewat_batas_waktu', `Penjualan ini sudah lewat ${POS_VOID_WINDOW_HOURS} jam, jadi tidak bisa dibatalkan lagi. Catat koreksinya di buku kas.`);
  }

  const [original] = await tx.select().from(s.cashEntries).where(and(
    eq(s.cashEntries.storeId, store.storeId), eq(s.cashEntries.orderId, orderId), sql`${s.cashEntries.reversesId} is null`));
  if (original) {
    const [corrected] = await tx.select({ id: s.cashEntries.id }).from(s.cashEntries).where(eq(s.cashEntries.reversesId, original.id));
    if (corrected) return refuse(409, 'kas_sudah_dikoreksi', 'Uang masuk penjualan ini sudah dikoreksi di buku kas.');
  }

  // A sale on credit has a debt instead of money: it is taken off the customer's bon, unless they have already paid part of it.
  const [debt] = await tx.select().from(s.receivables).where(and(
    eq(s.receivables.storeId, store.storeId), eq(s.receivables.orderId, orderId), eq(s.receivables.kind, 'utang'), sql`${s.receivables.reversesId} is null`));
  if (debt) {
    const { balance } = await lockCustomer(tx, store.storeId, debt.customerId);
    const [undone] = await tx.select({ id: s.receivables.id }).from(s.receivables).where(eq(s.receivables.reversesId, debt.id));
    if (undone) return refuse(409, 'bon_sudah_dibatalkan', 'Bon penjualan ini sudah dibatalkan lewat catatan bon.');
    if (balance - debt.amount < 0) return refuse(409, 'saldo_negatif', 'Bon ini sebagian sudah dibayar. Batalkan pembayarannya dulu.');
  }

  // What left the shelf with this sale comes back, with the cost it left with, in product order like every stock change.
  const out = await tx.select({ movement: s.stockMovements }).from(s.stockMovements)
    .innerJoin(s.orderItems, eq(s.orderItems.id, s.stockMovements.orderItemId))
    .where(and(eq(s.orderItems.orderId, orderId), eq(s.orderItems.status, 'tersedia'), eq(s.stockMovements.kind, 'keluar')))
    .orderBy(asc(s.stockMovements.productId));
  if (out.length > 0) {
    await tx.select({ id: s.productStock.productId }).from(s.productStock)
      .where(inArray(s.productStock.productId, out.map((o) => o.movement.productId))).orderBy(asc(s.productStock.productId)).for('update');
  }
  for (const { movement } of out) {
    await tx.insert(s.stockMovements).values({
      storeId: store.storeId, productId: movement.productId, kind: 'penyesuaian', quantity: trimDecimal(movement.quantity).replace('-', ''),
      value: -movement.value, reason: `Penjualan Kasir #${order.number} dibatalkan: ${reason}`, recordedBy: userId,
    });
  }
  // Dated like the original, so that day's money comes back to what really happened; the row itself is new.
  let cashEntryId: string | null = null;
  if (original) {
    const [reversal] = await tx.insert(s.cashEntries).values({
      storeId: store.storeId, direction: 'keluar', amount: original.amount, source: 'koreksi', channel: original.channel, orderId,
      reversesId: original.id, description: reason, date: original.date, recordedBy: userId,
    }).returning({ id: s.cashEntries.id });
    cashEntryId = reversal!.id;
  }
  if (debt) {
    await tx.insert(s.receivables).values({
      storeId: store.storeId, customerId: debt.customerId, kind: 'bayar', amount: debt.amount, reversesId: debt.id, orderId,
      note: reason, recordedBy: userId,
    });
  }
  await tx.update(s.orders).set({ status: 'dibatalkan', cancelledBy: 'pedagang', cancelReason: reason, updatedAt: now })
    .where(eq(s.orders.id, orderId));
  await audit('berhasil', { number: String(order.number), total: order.finalTotal, lines: out.length, cashEntryId });
  return view(tx, store, orderId);
}

export function posSaleHandlers(deps: StoreDeps): Record<string, Handler> {
  return {
    [`POST ${M}/pos-sales`]: async (request, reply) => {
      const body = request.body as SaleBody;
      const key = request.headers['idempotency-key'] as string;
      const { store, userId } = context(request);
      let repeated = false;
      const sale = await inStore(deps, request, reply, async (tx, today) => {
        const onCredit = body.paymentChannel === 'bon';
        if (onCredit) assertMayUseBon(store, deps);
        // The same request arriving twice at once: the second waits and finds the first one's sale.
        await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`kasir:${store.storeId}:${key}`}, 0))`);
        const [earlier] = await tx.select({ id: s.orders.id }).from(s.orders)
          .where(and(eq(s.orders.storeId, store.storeId), eq(s.orders.idempotencyKey, key)));
        if (earlier) {
          const existing = await view(tx, store, earlier.id);
          const asKey = (productId: string | null, unitId: string | null, quantity: string) => `${productId}:${unitId}:${parseQuantity(quantity)}`;
          const before = existing.items.map((i) => asKey(i.productId, i.unitId, i.requestedQuantity)).sort().join();
          const after = body.items.map((i) => asKey(i.productId, i.unitId, i.quantity)).sort().join();
          const [paid] = await tx.select({ channel: s.payments.channel }).from(s.payments).where(eq(s.payments.orderId, earlier.id));
          const [owedBy] = await tx.select({ customerId: s.receivables.customerId }).from(s.receivables)
            .where(and(eq(s.receivables.orderId, earlier.id), eq(s.receivables.kind, 'utang')));
          const sameWay = onCredit ? owedBy?.customerId === body.customerId : !owedBy && (!paid || paid.channel === body.paymentChannel);
          if (existing.source !== 'kasir' || before !== after || !sameWay) {
            throw new Refused(409, 'kunci_dipakai', 'Permintaan ini sudah dipakai untuk penjualan lain. Muat ulang lalu coba lagi.');
          }
          repeated = true;
          return existing;
        }

        const now = deps.now();
        const lines = await priceLines(tx, store.storeId, today, body.items);
        await checkShelf(tx, lines);
        const total = sumRupiah(lines.map((l) => l.finalSubtotal));
        // Sales at the stall count toward the month's transactions with the online orders (Pemula: 100). Takes the store's lock.
        if (!(await storeCanTakeOrder(tx, store.storeId, deps.now()))) {
          throw new Refused(409, 'transaksi_penuh', 'Batas transaksi bulan ini sudah penuh. Naikkan paket untuk menambah, atau tunggu bulan depan.');
        }
        const pickupAt = estimateReadyAt(now, lines.map((l) => l.serviceDurationHours));
        const [order] = await tx.insert(s.orders).values({
          storeId: store.storeId, buyerName: WALK_IN_BUYER, buyerPhone: '-', source: 'kasir', status: 'selesai',
          pickupAt, pickupAtAuto: pickupAt !== null, itemPieceCount: body.itemPieceCount ?? null,
          estimatedTotal: total, finalTotal: total, trackingTokenHash: hashSessionToken(crypto.randomUUID()),
          idempotencyKey: key, createdAt: now, completedAt: now, updatedAt: now,
        }).returning();
        await tx.insert(s.orderItems).values(lines.map(({ tracksStock: _tracks, content: _content, serviceDurationHours: _dur, ...line }) => ({ ...line, orderId: order!.id })));
        await recordSalePayment(tx, {
          order: order!, total, channel: body.paymentChannel, customerId: body.customerId, key, today, userId, store, now, deps,
        });
        await takeFromStock(tx, order!, userId);
        return view(tx, store, order!.id);
      });
      // A refusal has already been answered by `inStore`; only a finished sale reaches here as a plain object.
      if (reply.sent || !sale || typeof sale !== 'object' || !('id' in sale)) return sale;
      reply.status(repeated ? 200 : 201);
      return sale;
    },

    [`GET ${M}/pos-sales`]: (request, reply) => inStore(deps, request, reply, async (tx, today) => {
      const { date = today } = request.query as z.infer<typeof apiSchema.posSalesQuery>;
      const { store } = context(request);
      const [row] = await tx.select({ timezone: s.stores.timezone }).from(s.stores).where(eq(s.stores.id, store.storeId));
      // The day is the store's own, not the server's: a sale at 23:30 belongs to that evening. It is the day the money came in
      // (`completedAt`; the same instant as `createdAt` for a plain sale), so a bill opened yesterday and paid today is today's.
      // An open bill, or one cancelled before it was paid, has no `completedAt` and is never listed.
      const rows = await tx.select().from(s.orders).where(and(
        eq(s.orders.storeId, store.storeId), eq(s.orders.source, 'kasir'),
        sql`(${s.orders.completedAt} at time zone ${row!.timezone})::date = ${date}::date`))
        .orderBy(desc(s.orders.completedAt), desc(s.orders.number)).limit(300);
      const kept = rows.filter((o) => o.status === 'selesai');
      return { date, items: await views(tx, store, rows), total: sumRupiah(kept.map((o) => o.finalTotal ?? 0)) };
    }),

    [`POST ${M}/pos-sales/:orderId/void`]: async (request, reply) => {
      const outcome = await inStore(deps, request, reply, (tx) => voidSale(tx, request, deps.now()));
      return outcome instanceof Refused ? fail(reply, outcome.status, outcome.code, outcome.answer) : outcome;
    },
  };
}
