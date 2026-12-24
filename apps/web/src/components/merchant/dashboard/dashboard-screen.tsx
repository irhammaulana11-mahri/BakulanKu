'use client';

import { PLAN_LABELS, formatRupiah, type OrderStatus } from '@bakulanku/shared';
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  CheckCircle2,
  ClipboardList,
  Crown,
  Package,
  RefreshCw,
  Scale,
  ShoppingBag,
  Store,
  Wallet,
} from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { AdminStatCard } from '@/components/admin/stat-card';
import { ErrorBlock } from '@/components/error-block';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { StatusBlock } from '@/components/ui/status-block';
import { api, type ResponseOf } from '@/lib/api';
import { todayIsoDate } from '@/lib/merchant/cash';
import { useMerchantStore } from '../merchant-store';
import { PageHeader } from '../page-header';
import { LowStockCard } from './low-stock-card';
import { TopProductsCard } from './top-products-card';

type OrderItem = ResponseOf<'listMerchantOrders'>['items'][number];
type CashSummary = ResponseOf<'getCashSummary'>;

interface DashboardData {
  orders: OrderItem[];
  productCount: number;
  cashSummary: CashSummary | null;
}

const STATUS_BADGE: Record<OrderStatus, { label: string; tone: 'warning' | 'neutral' | 'success' | 'outline' }> = {
  baru: { label: 'Baru', tone: 'warning' },
  // An open Kasir bill is not an online order; the dashboard order list never receives it, the entry only completes the map.
  bill_terbuka: { label: 'Bill terbuka', tone: 'neutral' },
  konfirmasi_harga: { label: 'Konfirmasi harga', tone: 'warning' },
  disiapkan: { label: 'Disiapkan', tone: 'neutral' },
  siap_diambil: { label: 'Siap diambil', tone: 'success' },
  menunggu_bayar: { label: 'Menunggu bayar', tone: 'warning' },
  bayar_saat_ambil: { label: 'Bayar saat ambil', tone: 'neutral' },
  selesai: { label: 'Selesai', tone: 'success' },
  dibatalkan: { label: 'Dibatalkan', tone: 'outline' },
};

function OrderStatusChart({ orders }: { orders: OrderItem[] }) {
  const counts = {
    action: orders.filter((o) => o.status === 'baru' || o.status === 'konfirmasi_harga').length,
    preparing: orders.filter((o) => o.status === 'disiapkan').length,
    ready: orders.filter((o) => o.status === 'siap_diambil' || o.status === 'menunggu_bayar' || o.status === 'bayar_saat_ambil').length,
    done: orders.filter((o) => o.status === 'selesai').length,
  };
  const columns = [
    { label: 'Perlu Aksi', value: counts.action, fillClass: 'fill-primary' },
    { label: 'Disiapkan', value: counts.preparing, fillClass: 'fill-chip' },
    { label: 'Siap Diambil', value: counts.ready, fillClass: 'fill-primary-strong' },
    { label: 'Selesai', value: counts.done, fillClass: 'fill-success' },
  ];
  const max = Math.max(1, ...columns.map((c) => c.value));
  const chartHeight = 140;
  const topPad = 24;
  const barWidth = 38;
  const gap = 72;
  const startX = 72;

  return (
    <section aria-labelledby="merchant-orders-chart" className="flex h-full flex-col justify-between rounded-2xl border bg-card p-5 shadow-card">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="flex size-9 items-center justify-center rounded-xl bg-primary-soft text-primary-strong">
            <BarChart3 aria-hidden className="size-4" />
          </span>
          <div>
            <h2 id="merchant-orders-chart" className="text-base font-extrabold sm:text-lg">Grafik Status Pesanan</h2>
            <p className="text-xs text-muted-foreground">Distribusi pesanan aktif dan selesai terbaru</p>
          </div>
        </div>
        <Link href="/pedagang/pesanan" className="text-xs font-bold text-primary-strong underline-offset-4 hover:underline">
          Kelola pesanan →
        </Link>
      </div>

      <div className="mt-4 overflow-x-auto">
        <svg
          viewBox="0 0 500 205"
          preserveAspectRatio="xMidYMid meet"
          role="img"
          aria-label="Grafik status pesanan lapak"
          className="mx-auto h-52 w-full max-w-[500px]"
        >
          {[0, 0.5, 1].map((ratio) => {
            const y = topPad + chartHeight * (1 - ratio);
            return (
              <g key={ratio}>
                <line
                  x1="34"
                  y1={y}
                  x2="478"
                  y2={y}
                  className="stroke-border"
                  strokeDasharray={ratio === 0 ? undefined : '4 4'}
                  strokeWidth="1"
                />
                <text x="26" y={y + 4} textAnchor="end" className="fill-muted-foreground text-[11px] font-medium tabular-nums">
                  {Math.round(max * ratio)}
                </text>
              </g>
            );
          })}
          {columns.map((col, idx) => {
            const x = startX + idx * (barWidth + gap);
            const h = col.value === 0 ? 4 : Math.max(12, Math.round((col.value / max) * (chartHeight - 8)));
            const y = topPad + chartHeight - h;
            return (
              <g key={col.label}>
                <rect x={x} y={y} width={barWidth} height={h} rx="6" className={`${col.fillClass} transition-all duration-300`} />
                <text x={x + barWidth / 2} y={y - 7} textAnchor="middle" className="fill-foreground text-xs font-extrabold tabular-nums">
                  {col.value}
                </text>
                <text x={x + barWidth / 2} y={topPad + chartHeight + 22} textAnchor="middle" className="fill-muted-foreground text-xs font-semibold">
                  {col.label}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </section>
  );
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
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <AdminStatCard
              icon={ClipboardList}
              label="Pesanan aktif"
              value={activeOrders.length}
              hint="Perlu diproses hari ini"
              tone={activeOrders.length > 0 ? 'warning' : 'neutral'}
              href="/pedagang/pesanan"
              actionLabel="Buka pesanan"
            />
            <AdminStatCard
              icon={CheckCircle2}
              label="Siap diambil"
              value={readyOrders.length}
              hint="Menunggu pembeli datang"
              tone={readyOrders.length > 0 ? 'success' : 'neutral'}
              href="/pedagang/pesanan/ambil"
              actionLabel="Serahkan"
            />
            <AdminStatCard
              icon={Package}
              label="Produk di katalog"
              value={data.productCount > 0 ? 'Tersedia' : 'Kosong'}
              hint="Kelola harga & stok barang"
              tone="primary"
              href="/pedagang/produk"
              actionLabel="Lihat produk"
            />
            {canSeeCash && data.cashSummary ? (
              <AdminStatCard
                icon={Wallet}
                label="Uang masuk hari ini"
                value={formatRupiah(data.cashSummary.moneyIn)}
                hint={`Keluar: ${formatRupiah(data.cashSummary.moneyOut)}`}
                tone="success"
                href="/pedagang/kas"
                actionLabel="Buka kas"
              />
            ) : (
              <AdminStatCard
                icon={Crown}
                label="Paket lapak"
                value={PLAN_LABELS[store.plan]}
                hint="Status keaktifan lapak"
                tone="primary"
                href="/pedagang/lainnya"
                actionLabel="Pengaturan"
              />
            )}
          </div>

          {/* Charts & Cash / Shortcuts Row */}
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
            <div className="xl:col-span-7">
              <OrderStatusChart orders={data.orders} />
            </div>

            <div className="xl:col-span-5">
              <section aria-labelledby="merchant-quick-panel" className="flex h-full flex-col justify-between rounded-2xl border bg-card p-5 shadow-card">
                <div>
                  <h2 id="merchant-quick-panel" className="text-base font-extrabold sm:text-lg">
                    {canSeeCash && data.cashSummary ? 'Ringkasan Kas Hari Ini' : 'Akses Cepat Lapak'}
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    {canSeeCash && data.cashSummary
                      ? 'Catatan uang masuk dan keluar hari ini'
                      : 'Pintasan menu harian untuk operasional lapak'}
                  </p>

                  {canSeeCash && data.cashSummary ? (
                    <dl className="mt-4 space-y-2.5">
                      <div className="flex items-center justify-between rounded-xl bg-surface px-3.5 py-2.5">
                        <dt className="text-sm font-medium text-muted-foreground">Uang masuk</dt>
                        <dd className="text-sm font-extrabold tabular-nums text-success-strong">
                          {formatRupiah(data.cashSummary.moneyIn)}
                        </dd>
                      </div>
                      <div className="flex items-center justify-between rounded-xl bg-surface px-3.5 py-2.5">
                        <dt className="text-sm font-medium text-muted-foreground">Uang keluar</dt>
                        <dd className="text-sm font-extrabold tabular-nums text-primary-strong">
                          {formatRupiah(data.cashSummary.moneyOut)}
                        </dd>
                      </div>
                      <div className="flex items-center justify-between rounded-xl border bg-card px-3.5 py-2.5">
                        <dt className="text-sm font-bold">Selisih bersih</dt>
                        <dd className="text-base font-extrabold tabular-nums">
                          {formatRupiah(data.cashSummary.net)}
                        </dd>
                      </div>
                    </dl>
                  ) : (
                    <ul className="mt-4 space-y-2">
                      <li>
                        <Link href="/pedagang/produk/harga" className="flex min-h-12 items-center justify-between rounded-xl bg-surface px-3.5 py-2 text-sm font-semibold hover:bg-primary-soft/50">
                          <span className="inline-flex items-center gap-2.5"><Scale aria-hidden className="size-4 text-primary-strong" />Atur harga hari ini</span>
                          <ArrowRight aria-hidden className="size-4 text-muted-foreground" />
                        </Link>
                      </li>
                      <li>
                        <Link href="/pedagang/pesanan/ambil" className="flex min-h-12 items-center justify-between rounded-xl bg-surface px-3.5 py-2 text-sm font-semibold hover:bg-primary-soft/50">
                          <span className="inline-flex items-center gap-2.5"><ShoppingBag aria-hidden className="size-4 text-primary-strong" />Serahkan pesanan (kode ambil)</span>
                          <ArrowRight aria-hidden className="size-4 text-muted-foreground" />
                        </Link>
                      </li>
                      <li>
                        <Link href="/pedagang/mulai" className="flex min-h-12 items-center justify-between rounded-xl bg-surface px-3.5 py-2 text-sm font-semibold hover:bg-primary-soft/50">
                          <span className="inline-flex items-center gap-2.5"><BookOpen aria-hidden className="size-4 text-primary-strong" />Panduan mulai lapak</span>
                          <ArrowRight aria-hidden className="size-4 text-muted-foreground" />
                        </Link>
                      </li>
                    </ul>
                  )}
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-xs">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-muted-foreground">
                    <Store aria-hidden className="size-3.5 text-primary-strong" />
                    Paket {PLAN_LABELS[store.plan]}
                  </span>
                  <Link
                    href={canSeeCash ? '/pedagang/kas/laporan' : '/pedagang/lainnya'}
                    className="font-bold text-primary-strong underline-offset-4 hover:underline"
                  >
                    {canSeeCash ? 'Laporan lengkap →' : 'Kelola lapak →'}
                  </Link>
                </div>
              </section>
            </div>
          </div>

          {canSeeCash && <TopProductsCard />}

          {/* Recent Orders */}
          <section aria-labelledby="recent-orders-heading" className="overflow-hidden rounded-2xl border bg-card shadow-card">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-card p-4">
              <div>
                <h2 id="recent-orders-heading" className="text-base font-extrabold sm:text-lg">Pesanan Terbaru</h2>
                <p className="text-xs text-muted-foreground">5 pesanan terakhir yang masuk ke lapak Anda</p>
              </div>
              <Link href="/pedagang/pesanan" className="text-xs font-bold text-primary-strong underline-offset-4 hover:underline">
                Lihat semua pesanan →
              </Link>
            </div>

            {recentOrders.length === 0 ? (
              <div className="p-4">
                <StatusBlock kind="empty" title="Belum ada pesanan masuk." description="Bagikan link toko Anda ke pelanggan lewat menu Lainnya." />
              </div>
            ) : (
              <div className="divide-y">
                {recentOrders.map((order) => {
                  const badge = STATUS_BADGE[order.status];
                  return (
                    <Link
                      key={order.id}
                      href={`/pedagang/pesanan/${order.id}`}
                      className="flex min-h-14 flex-wrap items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-surface"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-bold">{order.buyerName}</p>
                        <p className="text-xs text-muted-foreground">
                          {order.items.length} barang ·{' '}
                          {new Date(order.createdAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}
                        </p>
                      </div>
                      <div className="flex items-center gap-3">
                        <Badge tone={badge.tone}>{badge.label}</Badge>
                        <span className="text-sm font-extrabold tabular-nums">
                          {formatRupiah(order.finalTotal ?? order.estimatedTotal)}
                        </span>
                      </div>
                    </Link>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}
    </main>
  );
}
