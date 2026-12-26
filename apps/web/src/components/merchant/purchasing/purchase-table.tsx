import { formatRupiah } from '@bakulanku/shared';
import { Eye } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { formatCashDate } from '@/lib/merchant/cash';
import { type PurchaseSummary } from '@/lib/merchant/purchase';

/** The purchases as a table, for wide screens. */
export function PurchaseTable({ items, onView }: { items: PurchaseSummary[]; onView: (id: string) => void }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left">
        <caption className="sr-only">Daftar riwayat kulakan</caption>
        <thead className="border-b bg-surface">
          <tr>
            <th scope="col" className="px-5 py-3 text-xs font-bold text-muted-foreground">Tanggal</th>
            <th scope="col" className="px-5 py-3 text-xs font-bold text-muted-foreground">Supplier</th>
            <th scope="col" className="px-5 py-3 text-xs font-bold text-muted-foreground">Barang</th>
            <th scope="col" className="px-5 py-3 text-xs font-bold text-muted-foreground">Status</th>
            <th scope="col" className="px-5 py-3 text-right text-xs font-bold text-muted-foreground">Total</th>
            <th scope="col" className="px-5 py-3 text-right text-xs font-bold text-muted-foreground">Aksi</th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {items.map((item) => (
            <tr key={item.id} className="transition-colors hover:bg-surface/80">
              <td className="px-5 py-3 font-semibold whitespace-nowrap">{formatCashDate(item.date)}</td>
              <td className="px-5 py-3 text-sm">{item.supplierName ?? <span className="text-muted-foreground">-</span>}</td>
              <td className="px-5 py-3 text-sm tabular-nums">{item.itemCount} barang</td>
              <td className="px-5 py-3 whitespace-nowrap">
                <Badge tone={item.voidedAt ? 'warning' : 'success'}>
                  {item.voidedAt ? 'Dibatalkan' : 'Tercatat'}
                </Badge>
              </td>
              <td className="px-5 py-3 text-right text-sm font-extrabold tabular-nums whitespace-nowrap">
                {formatRupiah(item.total)}
              </td>
              <td className="px-5 py-3 text-right">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label="Lihat rincian kulakan"
                  title="Lihat rincian"
                  onClick={() => onView(item.id)}
                >
                  <Eye aria-hidden className="size-4" />
                </Button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
