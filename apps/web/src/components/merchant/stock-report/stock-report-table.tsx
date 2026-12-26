import { parseStock } from '@bakulanku/shared';
import { Badge } from '@/components/ui/badge';
import { type StockReportItem, formatStockNumber } from './stock-report-shared';

export function StockReportTable({ items, forPrint = false }: { items: StockReportItem[]; forPrint?: boolean }) {
  return (
    <div className={forPrint ? undefined : 'overflow-x-auto'}>
      <table className={forPrint ? 'w-full text-left text-xs' : 'w-full text-left'}>
        <caption className="sr-only">Laporan keluar masuk barang per produk</caption>
        <thead className="border-b bg-surface print:table-header-group">
          <tr>
            <th scope="col" className="px-4 py-3 text-xs font-bold text-muted-foreground">Produk</th>
            <th scope="col" className="px-4 py-3 text-right text-xs font-bold text-muted-foreground">Stok awal</th>
            <th scope="col" className="px-4 py-3 text-right text-xs font-bold text-muted-foreground">Masuk</th>
            <th scope="col" className="px-4 py-3 text-right text-xs font-bold text-muted-foreground">Keluar</th>
            <th scope="col" className="px-4 py-3 text-right text-xs font-bold text-muted-foreground">Rusak</th>
            <th scope="col" className="px-4 py-3 text-right text-xs font-bold text-muted-foreground">Penyesuaian</th>
            <th scope="col" className="px-4 py-3 text-right text-xs font-bold text-muted-foreground">Stok akhir</th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {items.map((item) => {
            const isNegative = parseStock(item.closing) < 0n;
            return (
              <tr key={item.productId} className="break-inside-avoid transition-colors hover:bg-surface/80">
                <td className="px-4 py-3">
                  <span className="font-bold text-foreground">{item.name}</span>
                  <span className="ml-2 text-xs font-medium text-muted-foreground">({item.unit})</span>
                </td>
                <td className="px-4 py-3 text-right text-sm font-semibold tabular-nums whitespace-nowrap print:text-xs">
                  {formatStockNumber(item.opening)}
                </td>
                <td className="px-4 py-3 text-right text-sm font-semibold tabular-nums whitespace-nowrap text-success-strong print:text-xs">
                  {formatStockNumber(item.received)}
                </td>
                <td className="px-4 py-3 text-right text-sm font-semibold tabular-nums whitespace-nowrap print:text-xs">
                  {formatStockNumber(item.sold)}
                </td>
                <td className="px-4 py-3 text-right text-sm font-semibold tabular-nums whitespace-nowrap print:text-xs">
                  {formatStockNumber(item.damaged)}
                </td>
                <td className="px-4 py-3 text-right text-sm font-semibold tabular-nums whitespace-nowrap print:text-xs">
                  {formatStockNumber(item.adjustment, true)}
                </td>
                <td className="px-4 py-3 text-right text-sm font-bold tabular-nums whitespace-nowrap print:text-xs">
                  <span className="inline-flex items-center justify-end gap-2">
                    <span className={isNegative ? 'text-destructive' : 'text-foreground'}>
                      {formatStockNumber(item.closing)}
                    </span>
                    {isNegative && <Badge tone="warning">Minus</Badge>}
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
