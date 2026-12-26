'use client';

import { CheckCircle2, ClipboardList, Clock, PackageCheck } from 'lucide-react';
import { AdminStatCard } from '@/components/admin/stat-card';
import { pickupHref } from '@/lib/orders/pickup';
import type { ViewId } from './order-board-shared';

export type OrderCounts = {
  baru: number | undefined;
  siapkan: number | undefined;
  siap: number | undefined;
  finishedThisMonth: number | undefined;
};

/** Four cards: new, being prepared, ready, and finished this month. Each one picks its tab. */
export function OrderBoardStats({ counts, tab, canHandOver, onSelect }: {
  /** `undefined` while a count is not known; it shows as a dash, never as zero. */
  counts: OrderCounts;
  tab: ViewId;
  canHandOver: boolean;
  onSelect: (tab: ViewId) => void;
}) {
  const known = (n: number | undefined) => n ?? '–';

  return (
    <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
      <AdminStatCard
        icon={ClipboardList}
        label="Pesanan baru"
        value={known(counts.baru)}
        hint="Perlu konfirmasi"
        tone={(counts.baru ?? 0) > 0 ? 'warning' : 'neutral'}
        active={tab === 'baru'}
        onClick={() => onSelect('baru')}
      />
      <AdminStatCard
        icon={Clock}
        label="Disiapkan"
        value={known(counts.siapkan)}
        hint="Sedang dikemas"
        tone="primary"
        active={tab === 'siapkan'}
        onClick={() => onSelect('siapkan')}
      />
      <AdminStatCard
        icon={PackageCheck}
        label="Siap diambil"
        value={known(counts.siap)}
        hint="Menunggu pembeli"
        tone={(counts.siap ?? 0) > 0 ? 'success' : 'neutral'}
        href={canHandOver ? pickupHref() : undefined}
        actionLabel={canHandOver ? 'Serahkan' : undefined}
        active={tab === 'siap'}
        onClick={() => onSelect('siap')}
      />
      <AdminStatCard
        icon={CheckCircle2}
        label="Selesai bulan ini"
        value={known(counts.finishedThisMonth)}
        hint="Transaksi bulan berjalan"
        tone="success"
        active={tab === 'selesai'}
        onClick={() => onSelect('selesai')}
      />
    </div>
  );
}
