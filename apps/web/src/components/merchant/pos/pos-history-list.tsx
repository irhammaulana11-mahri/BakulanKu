'use client';

import { formatRupiah } from '@bakulanku/shared';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { clock, itemsSummary, type SaleItem } from './pos-history-shared';
import { SaleActions } from './pos-sale-actions';

/** The sales of the page: a table on tablet and desktop, two-line cards on a phone. */
export function PosHistoryList({ sales, canVoid, onPreview, onVoid }: {
  sales: readonly SaleItem[];
  canVoid: boolean;
  onPreview: (sale: SaleItem) => void;
  onVoid: (saleId: string) => void;
}) {
  return (
  <>
    {/* Tablet & desktop: same table layout as Pesanan */}
    <div className="hidden overflow-x-auto md:block">
      <table className="w-full text-left">
        <caption className="sr-only">Daftar histori transaksi kasir</caption>
        <thead className="border-b bg-surface">
          <tr>
            <th scope="col" className="px-4 py-3 text-xs font-bold text-muted-foreground">No. struk</th>
            <th scope="col" className="px-4 py-3 text-xs font-bold text-muted-foreground">Jam</th>
            <th scope="col" className="px-4 py-3 text-xs font-bold text-muted-foreground">Barang</th>
            <th scope="col" className="px-4 py-3 text-xs font-bold text-muted-foreground">Status</th>
            <th scope="col" className="px-4 py-3 text-xs font-bold text-muted-foreground">Total</th>
            <th scope="col" className="px-4 py-3 text-right text-xs font-bold text-muted-foreground">Aksi</th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {sales.map((sale) => {
            const cancelled = sale.status === 'dibatalkan';
            return (
              <tr
                key={sale.id}
                onClick={() => onPreview(sale)}
                className="cursor-pointer transition-colors hover:bg-surface/80"
              >
                <td className="px-4 py-3 text-sm font-extrabold tabular-nums text-foreground whitespace-nowrap">
                  #{sale.number}
                </td>
                <td className="px-4 py-3 text-sm tabular-nums text-muted-foreground whitespace-nowrap">
                  {clock.format(new Date(sale.createdAt))}
                </td>
                <td className="max-w-xs px-4 py-3 text-sm text-muted-foreground">
                  <span className="line-clamp-2 break-words">{itemsSummary(sale)}</span>
                </td>
                <td className="px-4 py-3 whitespace-nowrap">
                  <Badge tone={cancelled ? 'warning' : 'success'}>{cancelled ? 'Dibatalkan' : 'Selesai'}</Badge>
                </td>
                <td
                  className={cn(
                    'px-4 py-3 text-sm font-extrabold tabular-nums text-foreground whitespace-nowrap',
                    cancelled && 'text-muted-foreground line-through',
                  )}
                >
                  {formatRupiah(sale.finalTotal ?? sale.estimatedTotal)}
                </td>
                <td className="px-4 py-3 text-right" onClick={(event) => event.stopPropagation()}>
                  <SaleActions sale={sale} canVoid={canVoid} onPreview={onPreview} onVoid={onVoid} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>

    {/* Phone: two-line cards */}
    <ul className="divide-y md:hidden">
      {sales.map((sale) => {
        const cancelled = sale.status === 'dibatalkan';
        return (
          <li key={sale.id} className="space-y-3 p-4">
            <button
              type="button"
              onClick={() => onPreview(sale)}
              className="flex w-full cursor-pointer items-start justify-between gap-3 text-left"
            >
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-extrabold tabular-nums text-foreground">#{sale.number}</p>
                  <span className="text-xs font-medium tabular-nums text-muted-foreground">
                    {clock.format(new Date(sale.createdAt))}
                  </span>
                  <Badge tone={cancelled ? 'warning' : 'success'}>
                    {cancelled ? 'Dibatalkan' : 'Selesai'}
                  </Badge>
                </div>
                <p className="line-clamp-2 break-words text-sm text-muted-foreground">{itemsSummary(sale)}</p>
              </div>
              <p
                className={cn(
                  'shrink-0 text-base font-extrabold tabular-nums text-foreground',
                  cancelled && 'text-muted-foreground line-through',
                )}
              >
                {formatRupiah(sale.finalTotal ?? sale.estimatedTotal)}
              </p>
            </button>
            <div className="flex justify-end">
              <SaleActions sale={sale} canVoid={canVoid} onPreview={onPreview} onVoid={onVoid} />
            </div>
          </li>
        );
      })}
    </ul>
  </>
  );
}
