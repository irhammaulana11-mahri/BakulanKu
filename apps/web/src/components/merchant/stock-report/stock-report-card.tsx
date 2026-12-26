import { parseStock } from '@bakulanku/shared';
import { Badge } from '@/components/ui/badge';
import { type StockReportItem, formatStockNumber } from './stock-report-shared';

export function StockReportCard({ item }: { item: StockReportItem }) {
  const isNegative = parseStock(item.closing) < 0n;
  const cells = [
    { label: 'Stok awal', value: formatStockNumber(item.opening), negative: false },
    { label: 'Masuk', value: formatStockNumber(item.received), negative: false },
    { label: 'Keluar', value: formatStockNumber(item.sold), negative: false },
    { label: 'Rusak', value: formatStockNumber(item.damaged), negative: false },
    { label: 'Penyesuaian', value: formatStockNumber(item.adjustment, true), negative: false },
    { label: 'Stok akhir', value: formatStockNumber(item.closing), negative: isNegative },
  ];

  return (
    <li className="space-y-3 p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-bold text-foreground break-words">{item.name}</p>
          <p className="text-xs text-muted-foreground">Satuan dasar: {item.unit}</p>
        </div>
        {isNegative && (
          <Badge tone="warning" className="shrink-0">
            Minus
          </Badge>
        )}
      </div>

      <dl className="grid grid-cols-2 gap-2.5">
        {cells.map((cell) => (
          <div key={cell.label} className="rounded-xl border bg-surface/60 px-3 py-2">
            <dt className="text-[11px] font-semibold text-muted-foreground">{cell.label}</dt>
            <dd className={`mt-0.5 text-sm font-bold tabular-nums ${cell.negative ? 'text-destructive' : 'text-foreground'}`}>
              {cell.value} {item.unit}
            </dd>
          </div>
        ))}
      </dl>
    </li>
  );
}
