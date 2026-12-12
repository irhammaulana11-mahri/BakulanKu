/** Proof of payment of an order, as the buyer and the store see it. The files themselves are served by `routes/order-payments.ts`. */
import { schema as s, type Transaction } from '@bakulanku/db';
import { asc, inArray } from 'drizzle-orm';

export async function proofsOf(tx: Transaction, orderIds: string[]) {
  const rows = orderIds.length
    ? await tx.select().from(s.orderProofs).where(inArray(s.orderProofs.orderId, orderIds)).orderBy(asc(s.orderProofs.createdAt), asc(s.orderProofs.id))
    : [];
  return (orderId: string) => rows.filter((r) => r.orderId === orderId).map((r) => ({
    id: r.id, contentType: r.contentType as 'image/jpeg', size: r.size, status: r.status, refusalReason: r.refusalReason,
    createdAt: r.createdAt.toISOString(),
  }));
}
