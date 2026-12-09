'use client';

import { PLAN_LABELS, type Plan } from '@bakulanku/shared';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { isAccessLost } from '@/app/(admin)/admin/access';
import { formatTime } from '@/app/(admin)/admin/labels';
import { ErrorBlock } from '@/components/error-block';
import { StatusBlock } from '@/components/ui/status-block';
import { api, type ResponseOf } from '@/lib/api';
import { link } from './directory';

type Summary = ResponseOf<'getAdminSummary'>;

function Group({ id, title, href, action, children }: { id: string; title: string; href: string; action: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="rounded-xl border border-border bg-card p-4 shadow-card">
      <h2 id={id} className="text-lg font-bold">{title}</h2>
      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3 lg:grid-cols-4">{children}</dl>
      <Link href={href} className={`${link} mt-2`}>{action}</Link>
    </section>
  );
}

function Figure({ label, value, hint }: { label: string; value: number; hint?: string }) {
  return (
    <div>
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="text-2xl font-bold tabular-nums">
        {value.toLocaleString('id-ID')}
        {hint && <span className="block text-sm font-normal text-muted-foreground">{hint}</span>}
      </dd>
    </div>
  );
}

/** The admin's first page: counts only. No money and no order counts (see the contract note). */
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
    return <StatusBlock kind="loading" title="Memuat ringkasan…" />;
  }
  const { stores, registrations: reg } = data;
  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">
        Angka per {formatTime(data.generatedAt)}. &quot;Hari ini&quot; dihitung menurut WIB.
      </p>
      <Group id="g-pendaftaran" title="Pendaftaran pedagang" href="/admin" action="Buka antrean verifikasi">
        <Figure label="Perlu diperiksa" value={reg.waiting}
          hint={reg.oldestWaitingAt ? `Tertua sejak ${formatTime(reg.oldestWaitingAt)}` : undefined} />
        <Figure label="Belum isi kode" value={reg.waitingForCode} />
        <Figure label="Masuk hari ini" value={reg.receivedToday} hint="Termasuk yang belum isi kode" />
        <Figure label="Disetujui hari ini" value={reg.decidedToday.approved} />
        <Figure label="Ditolak hari ini" value={reg.decidedToday.rejected} />
      </Group>
      <Group id="g-toko" title="Toko" href="/admin/toko" action="Lihat daftar toko">
        <Figure label="Semua toko" value={stores.total} />
        <Figure label="Aktif" value={stores.active} />
        <Figure label="Nonaktif" value={stores.inactive} />
        <Figure label="Masa coba berakhir 7 hari ke depan" value={stores.trialsEndingIn7Days} />
        {(Object.keys(PLAN_LABELS) as Plan[]).map((plan) => (
          <Figure key={plan} label={`Paket ${PLAN_LABELS[plan]}`} value={stores.byPlan[plan]} />
        ))}
      </Group>
      <Group id="g-lainnya" title="Lainnya" href="/admin/audit" action="Buka catatan audit">
        <Figure label="Pengguna terdaftar" value={data.users.total} />
        <Figure label="Percobaan ditolak hari ini" value={data.audit.refusedToday} />
      </Group>
      <p className="text-sm text-muted-foreground">Data keuangan toko tidak ditampilkan di sini.</p>
    </div>
  );
}
