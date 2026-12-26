import { CheckCircle2, Clock, Tags } from 'lucide-react';
import { AdminStatCard } from '@/components/admin/stat-card';

/** Three counters above the list: all items, checked today, not checked yet. */
export function PriceStats({ total, checkedTotal, uncheckedTotal, changesCount }: { total: number; checkedTotal: number; uncheckedTotal: number; changesCount: number }) {
  return (
  <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
    <AdminStatCard
      icon={Tags}
      label="Barang harian"
      value={total}
      hint="Barang timbang & satuan"
      tone="primary"
    />
    <AdminStatCard
      icon={CheckCircle2}
      label="Sudah dicek"
      value={checkedTotal}
      hint={`dari ${total} barang hari ini`}
      tone="success"
    />
    <AdminStatCard
      icon={Clock}
      label="Belum dicek"
      value={uncheckedTotal}
      hint={changesCount > 0 ? `${changesCount} harga siap disimpan` : 'Belum ada perubahan'}
      tone={uncheckedTotal > 0 ? 'warning' : 'neutral'}
    />
  </div>
  );
}
