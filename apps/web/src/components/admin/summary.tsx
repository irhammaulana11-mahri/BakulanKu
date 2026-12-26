'use client';

import { ShieldAlert, Store, UserCheck, Users } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { isAccessLost } from '@/app/(admin)/admin/access';
import { formatTime } from '@/app/(admin)/admin/labels';
import { ErrorBlock } from '@/components/error-block';
import { StatusBlock } from '@/components/ui/status-block';
import { api } from '@/lib/api';
import { useAdminRefresh } from './admin-shell';
import { AdminStatCard } from './stat-card';
import type { Summary } from './summary-shared';
import { RegistrationColumnChart, PlanDistributionChart, DailySeriesChart } from './summary-charts';
import { WhatsappFailures, WhatsappHealthWidget, StoreHealthWidget } from './summary-widgets';

/** The admin's overview dashboard: counts and visual breakdowns only (no store financials). */
export function AdminSummary({ onAccessLost }: { onAccessLost: (error: unknown) => void }) {
  const [data, setData] = useState<Summary>();
  const [error, setError] = useState<unknown>();
  const [loading, setLoading] = useState(true);
  const latest = useRef(0);

  const load = useCallback(async () => {
    const ticket = ++latest.current;
    setLoading(true);
    try {
      const next = await api.request('getAdminSummary');
      if (ticket === latest.current) { setData(next); setError(undefined); }
    } catch (failure) {
      if (ticket !== latest.current) return;
      if (isAccessLost(failure)) onAccessLost(failure);
      else setError(failure);
    } finally {
      if (ticket === latest.current) setLoading(false);
    }
  }, [onAccessLost]);
  useEffect(() => void load(), [load]);
  useAdminRefresh({
    onRefresh: load,
    loading,
    note: data ? `Angka per ${formatTime(data.generatedAt)} · "Hari ini" menurut WIB` : undefined,
  });

  if (!data) {
    if (error !== undefined) return <ErrorBlock error={error} onRetry={load} retrying={loading} />;
    return <StatusBlock kind="loading" title="Memuat dashboard…" />;
  }
  const { stores, registrations: reg } = data;

  return (
    <div className="flex flex-col gap-6">

      {/* KPI Strip: 4 balanced cards */}
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <AdminStatCard
          icon={UserCheck}
          label="Perlu diperiksa"
          value={reg.waiting}
          hint={reg.oldestWaitingAt ? `Tertua sejak ${formatTime(reg.oldestWaitingAt)}` : 'Antrean kosong'}
          tone={reg.waiting > 0 ? 'warning' : 'success'}
          href="/admin/verifikasi"
          actionLabel="Buka antrean"
        />
        <AdminStatCard
          icon={Store}
          label="Toko aktif"
          value={stores.active}
          hint={`${stores.inactive.toLocaleString('id-ID')} nonaktif · ${stores.trialsEndingIn7Days.toLocaleString('id-ID')} masa coba berakhir`}
          tone="success"
          href="/admin/toko"
          actionLabel="Lihat toko"
        />
        <AdminStatCard
          icon={Users}
          label="Pengguna terdaftar"
          value={data.users.total}
          hint={`${stores.total.toLocaleString('id-ID')} total lapak`}
          tone="primary"
          href="/admin/pengguna"
          actionLabel="Lihat pengguna"
        />
        <AdminStatCard
          icon={ShieldAlert}
          label="Percobaan ditolak"
          value={data.audit.refusedToday}
          hint="Catatan keamanan hari ini"
          tone={data.audit.refusedToday > 0 ? 'warning' : 'neutral'}
          href="/admin/audit"
          actionLabel="Catatan audit"
        />
      </div>

      {/* Visual Charts Row 1 */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <RegistrationColumnChart reg={reg} />
        </div>
        <div className="lg:col-span-5">
          <PlanDistributionChart byPlan={stores.byPlan} total={stores.total} />
        </div>
      </div>

      {/* Visual Charts Row 2: Daily Transactions & Daily Active Stores */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-6">
          <DailySeriesChart
            headingId="chart-transaksi-harian"
            title="Grafik Aktivitas Transaksi Harian"
            subtitle="Jumlah pesanan masuk 7 hari terakhir (WIB, tanpa nominal uang)"
            unitLabel="transaksi"
            fillClass="fill-primary"
            series={data.dailyActivity.map((d) => ({ date: d.date, value: d.transactions }))}
          />
        </div>
        <div className="lg:col-span-6">
          <DailySeriesChart
            headingId="chart-toko-aktif-harian"
            title="Grafik Toko Aktif Harian"
            subtitle="Jumlah toko yang menerima pesanan 7 hari terakhir (WIB)"
            unitLabel="toko"
            fillClass="fill-success"
            series={data.dailyActivity.map((d) => ({ date: d.date, value: d.activeStores }))}
          />
        </div>
      </div>

      {/* Row 3: Store Health + WhatsApp Health */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className={data.whatsapp ? 'lg:col-span-6' : 'lg:col-span-12'}>
          <StoreHealthWidget stores={stores} />
        </div>
        {data.whatsapp && (
          <div className="lg:col-span-6">
            <WhatsappHealthWidget whatsapp={data.whatsapp} />
          </div>
        )}
      </div>

      {data.whatsapp && <WhatsappFailures />}

      <p className="text-xs text-muted-foreground">Data keuangan toko tidak ditampilkan di sini.</p>
    </div>
  );
}
