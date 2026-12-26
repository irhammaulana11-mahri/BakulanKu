'use client';

import { formatRupiah } from '@bakulanku/shared';
import { CheckCircle2, ReceiptText, XCircle } from 'lucide-react';
import { AdminStatCard } from '@/components/admin/stat-card';
import type { HistoryFilter } from './pos-history-shared';

/** Three cards: the day's total and the completed and cancelled counts. Each one filters the list. */
export function PosHistoryStats({ loaded, total, completedCount, cancelledCount, statusFilter, onFilter }: {
  /** The list has arrived; until then the cards show a dash. */
  loaded: boolean;
  total: number;
  completedCount: number;
  cancelledCount: number;
  statusFilter: HistoryFilter;
  onFilter: (filter: HistoryFilter) => void;
}) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
      <AdminStatCard
        icon={ReceiptText}
        label="Total penjualan"
        value={loaded ? formatRupiah(total) : '—'}
        hint="Penjualan kasir pada tanggal dipilih"
        tone="primary"
        active={statusFilter === 'semua'}
        onClick={() => onFilter('semua')}
      />
      <AdminStatCard
        icon={CheckCircle2}
        label="Transaksi selesai"
        value={loaded ? completedCount : '—'}
        hint="Masuk kas & mengurangi stok"
        tone="success"
        active={statusFilter === 'selesai'}
        onClick={() => onFilter('selesai')}
      />
      <AdminStatCard
        icon={XCircle}
        label="Dibatalkan"
        value={loaded ? cancelledCount : '—'}
        hint="Stok & kas dikembalikan"
        tone={cancelledCount > 0 ? 'warning' : 'neutral'}
        active={statusFilter === 'dibatalkan'}
        onClick={() => onFilter('dibatalkan')}
      />
    </div>
  );
}
