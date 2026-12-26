import { formatRupiah } from '@bakulanku/shared';
import { ChevronRight } from 'lucide-react';
import { formatCashDate } from '@/lib/merchant/cash';
import { type PurchaseSummary } from '@/lib/merchant/purchase';

/** The purchases as a list, for phones. */
export function PurchaseMobileList({ items, onView }: { items: PurchaseSummary[]; onView: (id: string) => void }) {
  return (
    <ul className="divide-y">
      {items.map((item) => (
        <li key={item.id}>
          <button
            type="button"
            onClick={() => onView(item.id)}
            className="flex min-h-14 w-full cursor-pointer items-center justify-between gap-3 p-4 text-left hover:bg-surface focus-visible:outline-2 focus-visible:outline-ring"
          >
            <span>
              <span className="block font-bold tabular-nums">
                {formatRupiah(item.total)}{item.voidedAt ? ' (dibatalkan)' : ''}
              </span>
              <span className="block text-xs text-muted-foreground">
                {formatCashDate(item.date)} · {item.itemCount} barang{item.supplierName ? ` · ${item.supplierName}` : ''}
              </span>
            </span>
            <ChevronRight aria-hidden className="size-5 text-muted-foreground" />
          </button>
        </li>
      ))}
    </ul>
  );
}
