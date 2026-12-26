import { PLAN_LABELS, formatRupiah, type Plan } from '@bakulanku/shared';
import { CheckCircle2, ClipboardList, Crown, Package, Wallet } from 'lucide-react';
import { AdminStatCard } from '@/components/admin/stat-card';
import type { CashSummary } from './dashboard-shared';

/** The four numbers at the top of the dashboard. */
export function KpiCards({ activeCount, readyCount, productCount, canSeeCash, cashSummary, plan }: {
  activeCount: number; readyCount: number; productCount: number; canSeeCash: boolean; cashSummary: CashSummary | null; plan: Plan;
}) {
  return (
  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
    <AdminStatCard
      icon={ClipboardList}
      label="Pesanan aktif"
      value={activeCount}
      hint="Perlu diproses hari ini"
      tone={activeCount > 0 ? 'warning' : 'neutral'}
      href="/pedagang/pesanan"
      actionLabel="Buka pesanan"
    />
    <AdminStatCard
      icon={CheckCircle2}
      label="Siap diambil"
      value={readyCount}
      hint="Menunggu pembeli datang"
      tone={readyCount > 0 ? 'success' : 'neutral'}
      href="/pedagang/pesanan/ambil"
      actionLabel="Serahkan"
    />
    <AdminStatCard
      icon={Package}
      label="Produk di katalog"
      value={productCount > 0 ? 'Tersedia' : 'Kosong'}
      hint="Kelola harga & stok barang"
      tone="primary"
      href="/pedagang/produk"
      actionLabel="Lihat produk"
    />
    {canSeeCash && cashSummary ? (
      <AdminStatCard
        icon={Wallet}
        label="Uang masuk hari ini"
        value={formatRupiah(cashSummary.moneyIn)}
        hint={`Keluar: ${formatRupiah(cashSummary.moneyOut)}`}
        tone="success"
        href="/pedagang/kas"
        actionLabel="Buka kas"
      />
    ) : (
      <AdminStatCard
        icon={Crown}
        label="Paket lapak"
        value={PLAN_LABELS[plan]}
        hint="Status keaktifan lapak"
        tone="primary"
        href="/pedagang/lainnya"
        actionLabel="Pengaturan"
      />
    )}
  </div>
  );
}
