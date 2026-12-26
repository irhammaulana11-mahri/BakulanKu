import { AlertTriangle, Package } from 'lucide-react';
import { AdminStatCard } from '@/components/admin/stat-card';

/** Two numbers above the report: how many products moved, and how many ended at zero or below. */
export function StockReportSummary({ count, zeroOrNegativeCount, rangeLabel }: { count: number; zeroOrNegativeCount: number; rangeLabel: string }) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 print:hidden">
      <AdminStatCard
        icon={Package}
        label="Produk bergerak"
        value={count}
        hint={rangeLabel}
        tone="primary"
      />
      <AdminStatCard
        icon={AlertTriangle}
        label="Stok akhir 0 atau minus"
        value={zeroOrNegativeCount}
        hint="Perlu dicek atau kulakan lagi"
        tone={zeroOrNegativeCount > 0 ? 'warning' : 'success'}
      />
    </div>
  );
}
