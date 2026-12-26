'use client';

import type { Order } from '@/lib/orders/board';
import { OrderCard } from './order-card';

/** The orders as cards, for phones. */
export function OrderCardList({ orders, onChanged, onPreview }: {
  orders: readonly Order[];
  onChanged: (result?: Order, message?: string) => void;
  onPreview: (order: Order) => void;
}) {
  return (
    <ul className="space-y-3 bg-surface/40 p-3 sm:p-4">
      {orders.map((order) => (
        <OrderCard
          key={order.id}
          order={order}
          onChanged={onChanged}
          onPreview={onPreview}
        />
      ))}
    </ul>
  );
}
