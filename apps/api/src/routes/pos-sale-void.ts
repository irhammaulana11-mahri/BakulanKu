/** Voiding a till sale. */
import { schema as s, type Transaction } from '@bakulanku/db';
import { POS_VOID_WINDOW_HOURS, type apiSchema } from '@bakulanku/shared';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import type { FastifyRequest } from 'fastify';
import type { z } from 'zod';
import { trimDecimal } from '../store-time';
import { lockCustomer } from './customers';
import { view } from './merchant-orders';
import { context, Refused } from './store-scope';

export const VOID_ACTION = 'kasir.dibatalkan';

/**
 * Takes a sale at the stall back: the goods return to stock at the cost they left with, the money is reversed in the cash book, and the
 * order is marked cancelled. A refusal is returned rather than thrown, so the audit row of the refused attempt is kept (rule 4).
 */
export async function voidSale(tx: Transaction, request: FastifyRequest, now: Date) {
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
