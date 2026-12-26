'use client';

import { AlertTriangle, CheckCircle2, Package } from 'lucide-react';
import { AdminStatCard } from '@/components/admin/stat-card';

export type StockFilter = 'semua' | 'aktif' | 'perhatian';

/** The three counts above the list; each one filters the list when tapped. */
export function ProductStatCards({ totalCount, activeCount, lowOrEmptyCount, atLimit, productLimit, stockFilter, onFilter }: {
  totalCount: number;
  activeCount: number;
  lowOrEmptyCount: number;
  atLimit: boolean;
  productLimit: number | null;
  stockFilter: StockFilter;
  onFilter: (filter: StockFilter) => void;
}) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4">
      <AdminStatCard
        icon={Package}
        label="Total produk"
        value={totalCount}
        hint={productLimit !== null ? `Batas paket: ${productLimit} aktif` : 'Semua kategori lapak'}
        tone="primary"
        active={stockFilter === 'semua'}
        onClick={() => onFilter('semua')}
      />
      <AdminStatCard
        icon={CheckCircle2}
        label="Produk aktif"
        value={activeCount}
        hint={atLimit ? 'Batas paket Pemula penuh' : 'Siap dijual di katalog'}
        tone={atLimit ? 'warning' : 'success'}
        active={stockFilter === 'aktif'}
        onClick={() => onFilter('aktif')}
      />
      <AdminStatCard
        icon={AlertTriangle}
        label="Perlu perhatian stok"
        value={lowOrEmptyCount}
        hint="Stok menipis, habis, atau kosong"
        tone={lowOrEmptyCount > 0 ? 'warning' : 'neutral'}
        className="col-span-2 sm:col-span-1"
        active={stockFilter === 'perhatian'}
        onClick={() => onFilter('perhatian')}
      />
    </div>
  );
}
