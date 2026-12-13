'use client';

import { PLAN_LABELS, type Plan } from '@bakulanku/shared';
import {
  Activity,
  BarChart3,
  Clock,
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
const FAILURE_KINDS: Record<string, string> = { kode: 'Kode masuk', pesanan: 'Pesanan', status: 'Kabar lain' };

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

/** Horizontal progress-bar breakdown comparing registration activity. */
function ActivityBarChart({
  title,
  subtitle,
  headingId,
  bars,
}: {
  title: string;
  subtitle: string;
  headingId: string;
  bars: { label: string; value: number; barClass: string }[];
}) {
  const max = Math.max(1, ...bars.map((b) => b.value));
  return (
    <section aria-labelledby={headingId} className="rounded-2xl border bg-card p-5 shadow-card">
      <div className="flex items-center gap-2.5">
        <span className="flex size-9 items-center justify-center rounded-xl bg-success-soft text-success-strong">
          <Activity aria-hidden className="size-4" />
        </span>
        <div>
          <h2 id={headingId} className="text-lg font-extrabold">{title}</h2>
          <p className="text-xs text-muted-foreground">{subtitle}</p>
        </div>
      </div>
      <ul className="mt-5 space-y-3.5">
        {bars.map(({ label, value, barClass }) => {
          const widthPct = value === 0 ? 0 : Math.max(6, Math.round((value / max) * 100));
          return (
            <li key={label} className="space-y-1.5">
              <div className="flex items-center justify-between text-sm">
                <span className="font-medium text-foreground">{label}</span>
                <span className="font-extrabold tabular-nums">{value.toLocaleString('id-ID')}</span>
              </div>
              <progress
                aria-label={label}
                value={widthPct}
                max={100}
                className={`block h-2.5 w-full appearance-none overflow-hidden rounded-full bg-surface [&::-webkit-progress-bar]:rounded-full [&::-webkit-progress-bar]:bg-surface [&::-webkit-progress-value]:rounded-full [&::-webkit-progress-value]:transition-all [&::-webkit-progress-value]:duration-300 [&::-moz-progress-bar]:rounded-full ${
                  barClass === 'bg-success'
                    ? '[&::-webkit-progress-value]:bg-success [&::-moz-progress-bar]:bg-success'
                    : barClass === 'bg-danger'
                      ? '[&::-webkit-progress-value]:bg-danger [&::-moz-progress-bar]:bg-danger'
                      : '[&::-webkit-progress-value]:bg-primary [&::-moz-progress-bar]:bg-primary'
                }`}
              />
            </li>
          );
        })}
      </ul>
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

  if (!data) {
    if (error !== undefined) return <ErrorBlock error={error} onRetry={load} retrying={loading} />;
    return <StatusBlock kind="loading" title="Memuat dashboard…" />;
  }
  const { stores, registrations: reg } = data;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-card px-4 py-3 shadow-card">
        <p className="inline-flex items-center gap-2 text-sm text-muted-foreground">
          <Clock aria-hidden className="size-4 text-primary-strong" />
          <span>Angka per {formatTime(data.generatedAt)} · &quot;Hari ini&quot; menurut WIB</span>
        </p>
        <Button type="button" variant="outline" onClick={load} loading={loading} className="gap-2 text-sm">
          <RefreshCw aria-hidden className="size-4" />
          Muat ulang
        </Button>
      </div>

      {/* KPI Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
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
        {data.whatsapp && (
          <AdminStatCard
            icon={MessageCircle}
            label="Pengiriman WhatsApp"
            value={data.whatsapp.state === 'ok' ? 'Lancar' : data.whatsapp.state === 'terputus' ? 'Terputus' : 'Belum ada kabar'}
            hint={whatsappHint(data.whatsapp)}
            tone={data.whatsapp.state === 'terputus' ? 'warning' : data.whatsapp.state === 'ok' ? 'success' : 'neutral'}
          />
        )}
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

      {/* Visual Charts Row 2 (Horizontal Breakdown + Store Health) */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <ActivityBarChart
            headingId="chart-aktivitas"
            title="Rincian Aktivitas Pendaftaran"
            subtitle="Perbandingan proporsi setiap tahap pendaftaran pedagang"
            bars={[
              { label: 'Menunggu diperiksa', value: reg.waiting, barClass: 'bg-primary' },
              { label: 'Belum isi kode OTP', value: reg.waitingForCode, barClass: 'bg-chip' },
              { label: 'Masuk hari ini', value: reg.receivedToday, barClass: 'bg-primary-strong' },
              { label: 'Disetujui hari ini', value: reg.decidedToday.approved, barClass: 'bg-success' },
              { label: 'Ditolak hari ini', value: reg.decidedToday.rejected, barClass: 'bg-destructive' },
            ]}
          />
        </div>
        <div className="lg:col-span-5">
          <StoreHealthWidget stores={stores} />
        </div>
      </div>

      {data.whatsapp && <WhatsappFailures />}

      <p className="text-xs text-muted-foreground">Data keuangan toko tidak ditampilkan di sini.</p>
    </div>
  );
}
