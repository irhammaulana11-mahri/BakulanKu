'use client';

import { formatRupiah } from '@bakulanku/shared';
import { Search } from 'lucide-react';
import { FormError } from '@/components/form-error';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { StatusBlock } from '@/components/ui/status-block';
import { errorMessage, type ResponseOf } from '@/lib/api';
import { type Order } from '@/lib/orders/board';
import { useLoad } from '@/lib/use-load';
import { cn } from '@/lib/utils';
import { CompactOrderItems } from './pickup-shared';

export function PickupQueue({ orders, filteredOrders, search, onSearch, selectedId, onSelect, waiting, wide }: {
  orders: Order[];
  filteredOrders: Order[];
  search: string;
  onSearch: (value: string) => void;
  selectedId: string | undefined;
  onSelect: (id: string) => void;
  waiting: ReturnType<typeof useLoad<ResponseOf<'listMerchantOrders'>>>;
  wide: boolean;
}) {
  return (
  <section aria-labelledby="menunggu" className="overflow-hidden rounded-2xl border bg-card shadow-card lg:col-span-7">
    <div className="space-y-3 border-b bg-card px-5 py-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 id="menunggu" className="text-base font-extrabold">Antrean Siap Diambil</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Pilih baris untuk memeriksa rincian barang dan total tagihan.
          </p>
        </div>
        <Badge tone={orders.length > 0 ? 'warning' : 'neutral'}>{orders.length}</Badge>
      </div>

      {orders.length > 0 && (
        <div className="relative">
          <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="search"
            aria-label="Cari pembeli di antrean"
            placeholder="Cari nama pembeli atau nomor pesanan…"
            value={search}
            onChange={(event) => onSearch(event.target.value)}
            className="min-h-12 w-full rounded-xl border border-border bg-surface/50 pr-3.5 pl-10 text-sm text-foreground placeholder:text-muted-foreground focus-visible:border-ring focus-visible:bg-card focus-visible:outline-2 focus-visible:outline-ring"
          />
        </div>
      )}
    </div>

    {waiting.error ? (
      <div className="space-y-3 p-4">
        <FormError message={`Daftar yang menunggu belum bisa dimuat. ${errorMessage(waiting.error)}`} />
        <Button
          variant="ghost"
          onClick={waiting.reload}
          loading={waiting.loading}
          className="border border-border bg-card text-foreground hover:bg-surface"
        >
          Muat daftar lagi
        </Button>
      </div>
    ) : waiting.loading && !waiting.data ? (
      <div className="p-4">
        <StatusBlock kind="loading" title="Memuat antrean…" />
      </div>
    ) : filteredOrders.length === 0 ? (
      <div className="p-5">
        <StatusBlock
          kind="empty"
          title={orders.length === 0 ? 'Belum ada pesanan siap diambil' : 'Pembeli tidak ditemukan'}
          description={orders.length === 0 ? 'Pesanan yang sudah disiapkan akan muncul di sini.' : 'Coba kata kunci pencarian lain.'}
        />
      </div>
    ) : wide ? (
      <div className="overflow-x-auto">
        <table className="w-full text-left">
          <caption className="sr-only">Daftar pesanan siap diambil</caption>
          <thead className="border-b bg-surface">
            <tr>
              <th scope="col" className="px-5 py-3 text-xs font-bold text-muted-foreground">Pembeli</th>
              <th scope="col" className="px-5 py-3 text-xs font-bold text-muted-foreground">Barang</th>
              <th scope="col" className="px-5 py-3 text-right text-xs font-bold text-muted-foreground">Tagihan</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {filteredOrders.map((order) => (
              <tr
                key={order.id}
                onClick={() => onSelect(order.id)}
                className={cn(
                  'cursor-pointer transition-colors hover:bg-surface/80',
                  order.id === selectedId && 'bg-primary-soft/45',
                )}
              >
                <td className="px-5 py-3">
                  <p className="font-bold text-foreground">{order.buyerName}</p>
                  <p className="text-xs text-muted-foreground">{order.code} · #{order.number}</p>
                </td>
                <td className="px-5 py-3"><CompactOrderItems items={order.items} /></td>
                <td className="px-5 py-3 text-right text-sm font-extrabold tabular-nums whitespace-nowrap">
                  {formatRupiah(order.finalTotal ?? 0)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    ) : (
      <ul className="divide-y">
        {filteredOrders.map((order) => (
          <li key={order.id}>
            <button
              type="button"
              onClick={() => onSelect(order.id)}
              className={cn(
                'w-full cursor-pointer p-4 text-left transition-colors hover:bg-surface focus-visible:outline-2 focus-visible:outline-ring',
                order.id === selectedId && 'bg-primary-soft/45',
              )}
            >
              <p className="flex items-baseline justify-between gap-2">
                <strong className="min-w-0 break-words">{order.buyerName} · {order.code}</strong>
                <span className="shrink-0 font-extrabold tabular-nums">{formatRupiah(order.finalTotal ?? 0)}</span>
              </p>
              <div className="mt-1.5">
                <CompactOrderItems items={order.items} />
              </div>
            </button>
          </li>
        ))}
      </ul>
    )}
  </section>
  );
}
