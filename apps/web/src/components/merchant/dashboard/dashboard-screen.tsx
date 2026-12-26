'use client';

import { PLAN_LABELS } from '@bakulanku/shared';
import { RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { ErrorBlock } from '@/components/error-block';
import { Button } from '@/components/ui/button';
import { StatusBlock } from '@/components/ui/status-block';
import { api } from '@/lib/api';
import { todayIsoDate } from '@/lib/merchant/cash';
import { useMerchantStore } from '../merchant-store';
import { PageHeader } from '../page-header';
import { KpiCards } from './dashboard-kpi-cards';
import { DashboardQuickActions } from './dashboard-quick-actions';
import type { CashSummary, OrderItem } from './dashboard-shared';
import { LowStockCard } from './low-stock-card';
import { OrderStatusChart } from './order-status-chart';
import { QuickPanelCard } from './quick-panel-card';
import { RecentOrdersCard } from './recent-orders-card';
import { TopProductsCard } from './top-products-card';

interface DashboardData {
  orders: OrderItem[];
  productCount: number;
  cashSummary: CashSummary | null;
}

/** Merchant Dashboard overview for all plans (Pemula, Pedagang, Juragan). */
export function MerchantDashboard() {
  const { store, stalls, chooseStall } = useMerchantStore();
  const canSeeCash = store.permissions.includes('kas.lihat_laporan');
  const canSeeStock = store.permissions.includes('stok.lihat');
  const [data, setData] = useState<DashboardData>();
  const [error, setError] = useState<unknown>();
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError(undefined);
    try {
      const today = todayIsoDate();
      const [ordersRes, productsRes, cashRes] = await Promise.all([
        api.request('listMerchantOrders', { params: { storeId: store.storeId }, query: { limit: 100 } }),
        api.request('listProducts', { params: { storeId: store.storeId }, query: { limit: 1 } }),
        canSeeCash
          ? api.request('getCashSummary', { params: { storeId: store.storeId }, query: { date: today } }).catch(() => null)
          : Promise.resolve(null),
      ]);
      setData({
        orders: ordersRes.items,
        productCount: productsRes.items.length,
        cashSummary: cashRes,
      });
    } catch (failure) {
      setError(failure);
    } finally {
      setLoading(false);
    }
  }, [store.storeId, canSeeCash]);

  useEffect(() => {
    void load();
  }, [load]);

  const activeOrders = data?.orders.filter((o) => o.status !== 'selesai' && o.status !== 'dibatalkan') ?? [];
  const readyOrders = data?.orders.filter((o) => o.status === 'siap_diambil') ?? [];
  const recentOrders = data?.orders.slice(0, 5) ?? [];

  return (
    <main className="w-full pb-24 lg:pb-8">
      <PageHeader
        title="Dashboard Lapak"
        subtitle={`Ringkasan pesanan, kas harian, dan performa ${store.name} · Paket ${PLAN_LABELS[store.plan]}.`}
        action={
          <div className="flex flex-wrap items-center gap-2">
            {stalls.length > 1 && (
              <select
                aria-label="Pilih lapak aktif"
                value={store.storeId}
                onChange={(e) => chooseStall(e.target.value)}
                className="min-h-11 cursor-pointer rounded-xl border border-border bg-card px-3 text-sm font-semibold text-foreground focus-visible:border-ring focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/20"
              >
                {stalls.map((s) => (
                  <option key={s.storeId} value={s.storeId}>{s.name}</option>
                ))}
              </select>
            )}
            <Button type="button" variant="default" loading={loading} onClick={load} className="gap-2 text-sm">
              <RefreshCw aria-hidden className="size-4" />
              Segarkan
            </Button>
          </div>
        }
      />

      {!data && loading && <StatusBlock kind="loading" title="Memuat dashboard lapak…" />}
      {!data && error !== undefined && <ErrorBlock error={error} onRetry={load} retrying={loading} />}

      {data && (
        <div className="space-y-6">
          {canSeeStock && <LowStockCard />}
          {/* KPI Cards */}
          <KpiCards activeCount={activeOrders.length} readyCount={readyOrders.length} productCount={data.productCount}
            canSeeCash={canSeeCash} cashSummary={data.cashSummary} plan={store.plan} />

          <DashboardQuickActions />

          {/* Charts & Cash / Shortcuts Row */}
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
            <div className="xl:col-span-7">
              <OrderStatusChart orders={data.orders} />
            </div>

            <div className="xl:col-span-5">
              <QuickPanelCard canSeeCash={canSeeCash} cashSummary={data.cashSummary} plan={store.plan} />
            </div>
          </div>

          {canSeeCash && <TopProductsCard />}

          <RecentOrdersCard orders={recentOrders} />
        </div>
      )}
    </main>
  );
}
