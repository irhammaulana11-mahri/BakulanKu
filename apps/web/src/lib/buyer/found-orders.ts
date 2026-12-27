import type { OrderStatus } from '@bakulanku/shared';

/** "Cari pesanan saya" lists running orders and, below them, the finished or cancelled ones of the last 30 days. */
export function splitFoundOrders<T extends { status: OrderStatus }>(orders: readonly T[]): { running: T[]; history: T[] } {
  const isHistory = (order: T) => order.status === 'selesai' || order.status === 'dibatalkan';
  return { running: orders.filter((order) => !isHistory(order)), history: orders.filter(isHistory) };
}
