'use client';

import { MessageCircle, RefreshCw } from 'lucide-react';
import Link from 'next/link';
import { formatTime } from '@/app/(admin)/admin/labels';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api';
import { useLoad } from '@/lib/use-load';
import type { Summary } from './summary-shared';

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
export function WhatsappFailures() {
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

/** WhatsApp gateway health summary card paired with StoreHealthWidget. */
export function WhatsappHealthWidget({ whatsapp }: { whatsapp: NonNullable<Summary['whatsapp']> }) {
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
export function StoreHealthWidget({ stores }: { stores: Summary['stores'] }) {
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
