'use client';

import { PLAN_LABELS, type Plan } from '@bakulanku/shared';
import {
  BarChart3,
  MessageCircle,
  RefreshCw,
  ShieldAlert,
  Store,
  UserCheck,
  Users,
} from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { isAccessLost } from '@/app/(admin)/admin/access';
import { formatTime } from '@/app/(admin)/admin/labels';
import { ErrorBlock } from '@/components/error-block';
import { Button } from '@/components/ui/button';
import { StatusBlock } from '@/components/ui/status-block';
import { api, type ResponseOf } from '@/lib/api';
import { useLoad } from '@/lib/use-load';
import { useAdminRefresh } from './admin-shell';
import { AdminStatCard } from './stat-card';

type Summary = ResponseOf<'getAdminSummary'>;

/** What the admin needs to know about the gateway: since when it is down, and today's counts. */
function whatsappHint(wa: NonNullable<Summary['whatsapp']>) {
  const counts = `Hari ini: ${wa.sentToday.toLocaleString('id-ID')} terkirim, ${wa.failedToday.toLocaleString('id-ID')} gagal`;
  if (wa.state === 'terputus' && wa.since) return `Sejak ${formatTime(wa.since)}. Cek sesi WhatsApp. ${counts}`;
  return counts;
}

const FAILURE_REASONS: Record<string, string> = {
  SESSION_UNAVAILABLE: 'Sesi WhatsApp tidak tersambung',
  EXPIRED: 'Terlambat, jadi tidak dikirim',
  UNAUTHENTICATED: 'Kunci gateway ditolak',
  INVALID_NUMBER: 'Nomor tidak dikenal WhatsApp',
};
const FAILURE_KINDS: Record<string, string> = { kode: 'Kode masuk', pesanan: 'Pesanan', status: 'Kabar lain', keamanan: 'Peringatan akun' };

/** The last messages the gateway did not take: when, what, which store, and why. No number and no text, so nothing private is shown. */
function WhatsappFailures() {
  const list = useLoad((signal) => api.request('getAdminWaFailures', { signal }), 'wa-failures');
  const items = list.data?.items ?? [];
  if (items.length === 0) return null;
  return (
    <section aria-labelledby="wa-gagal" className="rounded-2xl border bg-card p-5 shadow-card">
      <div className="flex items-center justify-between gap-2">
        <h2 id="wa-gagal" className="text-lg font-extrabold">Pesan WhatsApp yang gagal terkirim</h2>
        <Button type="button" variant="outline" onClick={list.reload} loading={list.loading} className="gap-1.5">
          <RefreshCw aria-hidden className="size-4" />
          Muat ulang
        </Button>
      </div>
      <p className="mt-1 text-xs text-muted-foreground">Yang terakhir saja. Nomor dan isi pesan tidak disimpan di daftar ini.</p>
      <ul className="mt-3 divide-y">
        {items.slice(0, 10).map((item, index) => (
          <li key={`${item.at}-${index}`} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2.5 text-sm">
            <span className="font-semibold text-foreground">
              {item.storeName ?? 'Platform'} <span className="font-normal text-muted-foreground">· {(item.kind && FAILURE_KINDS[item.kind]) ?? 'Pesan'}</span>
            </span>
            <span className="text-muted-foreground">
              {FAILURE_REASONS[item.reason] ?? `Ditolak gateway (${item.reason})`} · {formatTime(item.at)}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Proportional SVG vertical column chart for daily registration flow on the Dashboard. */
function RegistrationColumnChart({ reg }: { reg: Summary['registrations'] }) {
  const columns = [
    { label: 'Menunggu', value: reg.waiting, fillClass: 'fill-primary' },
    { label: 'Belum OTP', value: reg.waitingForCode, fillClass: 'fill-chip' },
    { label: 'Masuk', value: reg.receivedToday, fillClass: 'fill-primary-strong' },
    { label: 'Disetujui', value: reg.decidedToday.approved, fillClass: 'fill-success' },
    { label: 'Ditolak', value: reg.decidedToday.rejected, fillClass: 'fill-destructive' },
  ];
  const max = Math.max(1, ...columns.map((c) => c.value));
  const chartHeight = 148;
  const topPad = 24;
  const barWidth = 34;
  const gap = 62;
  const startX = 68;

  return (
    <section aria-labelledby="chart-pendaftaran" className="flex h-full flex-col justify-between rounded-2xl border bg-card p-5 shadow-card">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="flex size-9 items-center justify-center rounded-xl bg-primary-soft text-primary-strong">
            <BarChart3 aria-hidden className="size-4" />
          </span>
          <div>
            <h2 id="chart-pendaftaran" className="text-lg font-extrabold">Grafik Pendaftaran Pedagang</h2>
            <p className="text-xs text-muted-foreground">Ringkasan antrean & keputusan hari ini (WIB)</p>
          </div>
        </div>
        <span className="rounded-full bg-surface px-2.5 py-1 text-xs font-semibold text-muted-foreground">
          Masuk hari ini: <strong className="tabular-nums text-foreground">{reg.receivedToday}</strong>
        </span>
      </div>

      <div className="mt-4 overflow-x-auto">
        <svg
          viewBox="0 0 540 212"
          preserveAspectRatio="xMidYMid meet"
          role="img"
          aria-label="Grafik batang aktivitas pendaftaran pedagang"
          className="mx-auto h-56 w-full max-w-[540px]"
        >
          {[0, 0.5, 1].map((ratio) => {
            const y = topPad + chartHeight * (1 - ratio);
            const tickVal = Math.round(max * ratio);
            return (
              <g key={ratio}>
                <line
                  x1="36"
                  y1={y}
                  x2="516"
                  y2={y}
                  className="stroke-border"
                  strokeDasharray={ratio === 0 ? undefined : '4 4'}
                  strokeWidth="1"
                />
                <text
                  x="28"
                  y={y + 4}
                  textAnchor="end"
                  className="fill-muted-foreground text-[11px] font-medium tabular-nums"
                >
                  {tickVal}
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
                <rect
                  x={x}
                  y={y}
                  width={barWidth}
                  height={h}
                  rx="6"
                  className={`${col.fillClass} transition-all duration-300`}
                />
                <text
                  x={x + barWidth / 2}
                  y={y - 7}
                  textAnchor="middle"
                  className="fill-foreground text-xs font-extrabold tabular-nums"
                >
                  {col.value}
                </text>
                <text
                  x={x + barWidth / 2}
                  y={topPad + chartHeight + 22}
                  textAnchor="middle"
                  className="fill-muted-foreground text-xs font-semibold"
                >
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

/** SVG Donut Chart for store plan distribution using semantic theme tokens. */
function PlanDistributionChart({ byPlan, total }: { byPlan: Record<Plan, number>; total: number }) {
  const plans: { key: Plan; label: string; strokeClass: string; dotClass: string }[] = [
    { key: 'pemula', label: PLAN_LABELS.pemula, strokeClass: 'stroke-chip', dotClass: 'bg-chip' },
    { key: 'pedagang', label: PLAN_LABELS.pedagang, strokeClass: 'stroke-primary', dotClass: 'bg-primary' },
    { key: 'juragan', label: PLAN_LABELS.juragan, strokeClass: 'stroke-success', dotClass: 'bg-success' },
  ];

  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;

  return (
    <section aria-labelledby="chart-paket" className="flex h-full flex-col justify-between rounded-2xl border bg-card p-5 shadow-card">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 id="chart-paket" className="text-lg font-extrabold">Distribusi Paket Toko</h2>
          <p className="text-xs text-muted-foreground">Proporsi toko berdasarkan paket langganan</p>
        </div>
        <Link href="/admin/toko" className="inline-flex min-h-12 items-center text-xs font-bold text-primary-strong underline-offset-4 hover:underline">
          Daftar toko
        </Link>
      </div>

      <div className="mt-5 flex flex-col items-center gap-6 sm:flex-row">
        <div className="relative flex size-36 shrink-0 items-center justify-center">
          <svg viewBox="0 0 140 140" role="img" aria-label="Grafik distribusi paket toko" className="size-full -rotate-90">
            <circle cx="70" cy="70" r={radius} fill="none" strokeWidth="18" className="stroke-surface" />
            {total > 0 &&
              plans.map(({ key, strokeClass }) => {
                const count = byPlan[key];
                const dash = (count / total) * circumference;
                const currentOffset = offset;
                offset += dash;
                if (count === 0) return null;
                return (
                  <circle
                    key={key}
                    cx="70"
                    cy="70"
                    r={radius}
                    fill="none"
                    strokeWidth="18"
                    strokeDasharray={`${dash} ${circumference}`}
                    strokeDashoffset={-currentOffset}
                    className={`${strokeClass} transition-all duration-300`}
                  />
                );
              })}
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
            <span className="text-2xl font-extrabold tabular-nums">{total.toLocaleString('id-ID')}</span>
            <span className="text-xs text-muted-foreground">Total toko</span>
          </div>
        </div>

        <ul className="w-full space-y-2.5">
          {plans.map(({ key, label, dotClass }) => {
            const count = byPlan[key];
            const pct = total > 0 ? Math.round((count / total) * 100) : 0;
            return (
              <li key={key} className="flex items-center justify-between gap-3 rounded-xl bg-surface px-3.5 py-2.5">
                <span className="inline-flex items-center gap-2 text-sm font-semibold">
                  <span aria-hidden className={`size-3 rounded-full ${dotClass}`} />
                  Paket {label}
                </span>
                <span className="text-sm font-extrabold tabular-nums">
                  {count.toLocaleString('id-ID')}{' '}
                  <span className="font-normal text-muted-foreground">({pct}%)</span>
                </span>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}

function shortDayLabel(isoDate: string): string {
  return new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', timeZone: 'UTC' })
    .format(new Date(`${isoDate}T00:00:00Z`));
}

/** 7-day WIB column chart for daily platform counts (transactions or active stores). */
function DailySeriesChart({
  headingId,
  title,
  subtitle,
  unitLabel,
  series,
  fillClass,
}: {
  headingId: string;
  title: string;
  subtitle: string;
  unitLabel: string;
  series: { date: string; value: number }[];
  fillClass: string;
}) {
  const max = Math.max(1, ...series.map((s) => s.value));
  const total = series.reduce((sum, s) => sum + s.value, 0);
  const chartHeight = 140;
  const topPad = 24;
  const barWidth = 32;
  const gap = 36;
  const startX = 58;

  return (
    <section aria-labelledby={headingId} className="flex h-full flex-col justify-between rounded-2xl border bg-card p-5 shadow-card">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="flex size-9 items-center justify-center rounded-xl bg-primary-soft text-primary-strong">
            <BarChart3 aria-hidden className="size-4" />
          </span>
          <div>
            <h2 id={headingId} className="text-lg font-extrabold">{title}</h2>
            <p className="text-xs text-muted-foreground">{subtitle}</p>
          </div>
        </div>
        <span className="rounded-full bg-surface px-2.5 py-1 text-xs font-semibold text-muted-foreground">
          7 hari: <strong className="tabular-nums text-foreground">{total.toLocaleString('id-ID')} {unitLabel}</strong>
        </span>
      </div>

      <div className="mt-4 overflow-x-auto">
        <svg
          viewBox="0 0 540 204"
          preserveAspectRatio="xMidYMid meet"
          role="img"
          aria-label={title}
          className="mx-auto h-52 w-full max-w-[540px]"
        >
          {[0, 0.5, 1].map((ratio) => {
            const y = topPad + chartHeight * (1 - ratio);
            const tickVal = Math.round(max * ratio);
            return (
              <g key={ratio}>
                <line
                  x1="36"
                  y1={y}
                  x2="520"
                  y2={y}
                  className="stroke-border"
                  strokeDasharray={ratio === 0 ? undefined : '4 4'}
                  strokeWidth="1"
                />
                <text
                  x="28"
                  y={y + 4}
                  textAnchor="end"
                  className="fill-muted-foreground text-[11px] font-medium tabular-nums"
                >
                  {tickVal}
                </text>
              </g>
            );
          })}

          {series.map((point, idx) => {
            const x = startX + idx * (barWidth + gap);
            const h = point.value === 0 ? 4 : Math.max(10, Math.round((point.value / max) * (chartHeight - 8)));
            const y = topPad + chartHeight - h;
            return (
              <g key={point.date}>
                <rect
                  x={x}
                  y={y}
                  width={barWidth}
                  height={h}
                  rx="6"
                  className={`${fillClass} transition-all duration-300`}
                />
                <text
                  x={x + barWidth / 2}
                  y={y - 7}
                  textAnchor="middle"
                  className="fill-foreground text-xs font-extrabold tabular-nums"
                >
                  {point.value.toLocaleString('id-ID')}
                </text>
                <text
                  x={x + barWidth / 2}
                  y={topPad + chartHeight + 20}
                  textAnchor="middle"
                  className="fill-muted-foreground text-[11px] font-semibold"
                >
                  {shortDayLabel(point.date)}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </section>
  );
}

/** WhatsApp gateway health summary card paired with StoreHealthWidget. */
function WhatsappHealthWidget({ whatsapp }: { whatsapp: NonNullable<Summary['whatsapp']> }) {
  const statusText = whatsapp.state === 'ok' ? 'Lancar' : whatsapp.state === 'terputus' ? 'Terputus' : 'Belum ada kabar';
  const badgeTone = whatsapp.state === 'terputus' ? 'bg-primary-soft text-primary-strong' : whatsapp.state === 'ok' ? 'bg-success-soft text-success-strong' : 'bg-chip text-foreground';
  return (
    <section aria-labelledby="widget-wa-health" className="flex h-full flex-col justify-between rounded-2xl border bg-card p-5 shadow-card">
      <div>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="flex size-9 items-center justify-center rounded-xl bg-primary-soft text-primary-strong">
              <MessageCircle aria-hidden className="size-4" />
            </span>
            <div>
              <h2 id="widget-wa-health" className="text-lg font-extrabold">Pengiriman WhatsApp</h2>
              <p className="text-xs text-muted-foreground">{whatsappHint(whatsapp)}</p>
            </div>
          </div>
          <span className={`rounded-full px-2.5 py-0.5 text-xs font-extrabold ${badgeTone}`}>
            {statusText}
          </span>
        </div>
        <ul className="mt-5 space-y-3">
          <li className="flex items-center justify-between gap-3 rounded-xl bg-surface px-4 py-3">
            <span className="text-sm font-semibold text-foreground">Terkirim hari ini</span>
            <span className="rounded-full bg-success-soft px-2.5 py-0.5 text-sm font-extrabold tabular-nums text-success-strong">
              {whatsapp.sentToday.toLocaleString('id-ID')}
            </span>
          </li>
          <li className="flex items-center justify-between gap-3 rounded-xl bg-surface px-4 py-3">
            <span className="text-sm font-semibold text-foreground">Gagal hari ini</span>
            <span className={`rounded-full px-2.5 py-0.5 text-sm font-extrabold tabular-nums ${whatsapp.failedToday > 0 ? 'bg-primary-soft text-primary-strong' : 'bg-chip text-foreground'}`}>
              {whatsapp.failedToday.toLocaleString('id-ID')}
            </span>
          </li>
        </ul>
      </div>
      <div className="mt-4 border-t pt-3 text-right">
        <Link href="/admin/whatsapp" className="inline-flex min-h-12 items-center text-xs font-bold text-primary-strong underline-offset-4 hover:underline">
          Pengaturan WhatsApp →
        </Link>
      </div>
    </section>
  );
}

/** Store operational status breakdown widget. */
function StoreHealthWidget({ stores }: { stores: Summary['stores'] }) {
  const rows = [
    { label: 'Toko aktif', value: stores.active, tone: 'bg-success-soft text-success-strong' },
    { label: 'Toko nonaktif', value: stores.inactive, tone: 'bg-chip text-foreground' },
    { label: 'Masa coba berakhir 7 hari', value: stores.trialsEndingIn7Days, tone: 'bg-primary-soft text-primary-strong' },
  ];

  return (
    <section aria-labelledby="widget-status-toko" className="flex h-full flex-col justify-between rounded-2xl border bg-card p-5 shadow-card">
      <div>
        <h2 id="widget-status-toko" className="text-lg font-extrabold">Status Operasional Toko</h2>
        <p className="text-xs text-muted-foreground">Ringkasan keaktifan dan masa uji coba lapak</p>
        <ul className="mt-5 space-y-3">
          {rows.map((row) => (
            <li key={row.label} className="flex items-center justify-between gap-3 rounded-xl bg-surface px-4 py-3">
              <span className="text-sm font-semibold text-foreground">{row.label}</span>
              <span className={`rounded-full px-2.5 py-0.5 text-sm font-extrabold tabular-nums ${row.tone}`}>
                {row.value.toLocaleString('id-ID')}
              </span>
            </li>
          ))}
        </ul>
      </div>
      <div className="mt-4 border-t pt-3 text-right">
        <Link href="/admin/toko" className="inline-flex min-h-12 items-center text-xs font-bold text-primary-strong underline-offset-4 hover:underline">
          Kelola seluruh toko →
        </Link>
      </div>
    </section>
  );
}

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
