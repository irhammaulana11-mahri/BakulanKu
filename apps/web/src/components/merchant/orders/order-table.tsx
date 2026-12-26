'use client';

import type { Order } from '@/lib/orders/board';
import { OrderRow } from './order-row';

/** The orders as a table, for wide screens. */
export function OrderTable({ orders, onChanged, onPreview }: {
  orders: readonly Order[];
  onChanged: (result?: Order, message?: string) => void;
  onPreview: (order: Order) => void;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left">
        <caption className="sr-only">Daftar pesanan lapak</caption>
        <thead className="border-b bg-surface">
          <tr>
            <th scope="col" className="px-4 py-3 text-xs font-bold text-muted-foreground">Pembeli</th>
            <th scope="col" className="px-4 py-3 text-xs font-bold text-muted-foreground">Sumber & waktu</th>
            <th scope="col" className="px-4 py-3 text-xs font-bold text-muted-foreground">Barang</th>
            <th scope="col" className="px-4 py-3 text-xs font-bold text-muted-foreground">Status</th>
            <th scope="col" className="px-4 py-3 text-xs font-bold text-muted-foreground">Total</th>
            <th scope="col" className="px-4 py-3 text-right text-xs font-bold text-muted-foreground">Aksi</th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {orders.map((order) => (
            <OrderRow
              key={order.id}
              order={order}
              onChanged={onChanged}
              onPreview={onPreview}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}
