'use client';

import { formatRupiah } from '@bakulanku/shared';
import { ArrowDownLeft, ArrowUpRight, Clock, Wallet } from 'lucide-react';
import { AdminStatCard } from '@/components/admin/stat-card';
import { formatCashDate, type CashSummary } from '@/lib/merchant/cash';

/** The day in four numbers: money in, money out, what is left, and what is not yet paid. */
export function CashSummaryCards({ summary, date, isToday }: { summary: CashSummary; date: string; isToday: boolean }) {
  return (
    <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
      <AdminStatCard
        icon={ArrowDownLeft}
        label="Uang masuk"
        value={formatRupiah(summary.moneyIn)}
        hint={formatCashDate(date)}
        tone="success"
      />
      <AdminStatCard
        icon={ArrowUpRight}
        label="Uang keluar"
        value={formatRupiah(summary.moneyOut)}
        hint="Termasuk pengeluaran tercatat"
        tone="warning"
      />
      <AdminStatCard
        icon={Wallet}
        label={isToday ? 'Bersih hari ini' : 'Bersih'}
        value={formatRupiah(summary.net)}
        hint="Uang masuk dikurangi keluar"
        tone="primary"
      />
      <AdminStatCard
        icon={Clock}
        label="Belum dibayar"
        value={formatRupiah(summary.unpaidOrders)}
        hint="Semua pesanan berjalan"
        tone="neutral"
      />
    </div>
  );
}
