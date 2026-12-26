/** Recording how a till sale was paid, including the bon limit. */
import { schema as s, type Transaction } from '@bakulanku/db';
import { canUse, hasPermission } from '@bakulanku/shared';
import type { StoreAccess } from '../guard';
import { lockCustomer } from './customers';
import { Refused, type StoreDeps } from './store-scope';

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
