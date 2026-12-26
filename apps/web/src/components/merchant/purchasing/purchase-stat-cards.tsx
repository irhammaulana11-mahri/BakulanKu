import type { StatusFilter } from './purchase-status-filter';
import { formatRupiah } from '@bakulanku/shared';
import { PackagePlus, Receipt, Users } from 'lucide-react';
import { AdminStatCard } from '@/components/admin/stat-card';

/** The counters above the list; the first two also filter it. */
export function PurchaseStatCards({ activeCount, activeTotal, supplierCount, statusFilter, onFilter }: {
  activeCount: number; activeTotal: number; supplierCount: number; statusFilter: StatusFilter; onFilter: (filter: StatusFilter) => void;
}) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
      <AdminStatCard
        icon={PackagePlus}
        label="Catatan kulakan"
        value={activeCount}
        hint="Transaksi aktif"
        tone="primary"
        active={statusFilter === 'aktif'}
        onClick={() => onFilter('aktif')}
      />
      <AdminStatCard
        icon={Receipt}
        label="Total belanja"
        value={formatRupiah(activeTotal)}
        hint="Sesuai daftar dimuat"
        tone="warning"
        active={statusFilter === 'semua'}
        onClick={() => onFilter('semua')}
      />
      <AdminStatCard icon={Users} label="Supplier aktif" value={supplierCount} hint="Pemasok terdaftar" tone="neutral" />
    </div>
  );
}
