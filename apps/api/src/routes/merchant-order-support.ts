/** What the merchant order routes share: the dependencies, the row types, the refusals and the order lock. */
import { schema as s, type Transaction } from '@bakulanku/db';
import { type apiSchema } from '@bakulanku/shared';
import { and, asc, eq, inArray } from 'drizzle-orm';
import type { z } from 'zod';
import type { OrderGate } from '../order-gate';
import type { Services } from './auth';
import { Refused, type StoreDeps } from './store-scope';

export interface MerchantOrderDeps extends StoreDeps {
  notify?: Services['notify'];
  webUrl?: string;
  /** Rebuilds the buyer's link for messages. */
  gate?: OrderGate;
}

export type Order = typeof s.orders.$inferSelect;

export type Item = typeof s.orderItems.$inferSelect;

export type ConfirmBody = z.infer<typeof apiSchema.confirmPriceBody>;

export const NOTHING_LEFT = 'Semua barang habis atau pengganti ditolak';

export const unconfirmed = () => new Refused(409, 'nomor_belum_dikonfirmasi', 'Pembeli belum menekan "Ya, ini pesanan saya" di WhatsApp-nya. Tunggu, atau hubungi pembeli lewat WhatsApp.');

export const wrongStatus = () => new Refused(409, 'status_tidak_cocok', 'Pesanan ini sudah berubah. Muat ulang daftar pesanan.');

export async function lockOrder(tx: Transaction, storeId: string, orderId: string): Promise<Order> {
  const [order] = await tx.select().from(s.orders)
    .where(and(eq(s.orders.id, orderId), eq(s.orders.storeId, storeId))).for('update');
  if (!order) throw new Refused(404, 'pesanan_tidak_ditemukan', 'Pesanan tidak ditemukan.');
  return order;
}

export const itemsOf = (tx: Transaction, orderIds: string[]) => tx.select().from(s.orderItems)
  .where(inArray(s.orderItems.orderId, orderIds)).orderBy(asc(s.orderItems.productName), asc(s.orderItems.id));
