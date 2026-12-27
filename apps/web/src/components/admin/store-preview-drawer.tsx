'use client';

import { PLAN_LABELS } from '@bakulanku/shared';
import { ExternalLink, Lock, ShieldAlert } from 'lucide-react';
import Link from 'next/link';
import { ErrorBlock } from '@/components/error-block';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { PreviewDrawer } from '@/components/ui/preview-drawer';
import { StatusBlock } from '@/components/ui/status-block';
import { api } from '@/lib/api';
import { formatTime } from '@/app/(admin)/admin/labels';
import { planLine } from '@/lib/admin/subscription-form';
import { STATUS_LABEL, PLAN_TONE, useDetail, initials } from './directory-shared';

/** Slide-over preview of one store in the admin directory. */
export function StorePreviewDrawer({
  storeId,
  onClose,
  onAccessLost,
}: {
  storeId: string | null;
  onClose: () => void;
  onAccessLost: (error: unknown) => void;
}) {
  return (
    <PreviewDrawer
      open={storeId !== null}
      onOpenChange={(open) => { if (!open) onClose(); }}
      title="Pratinjau Toko"
      subtitle="Ringkasan informasi lapak, langganan, dan akses dukungan."
      footer={
        storeId ? (
          <div className="grid w-full grid-cols-2 gap-2.5">
            <Button asChild variant="outline" className="gap-1.5 text-sm">
              <Link href={`/admin/audit?storeId=${storeId}`}>
                <ShieldAlert aria-hidden className="size-4 text-primary-strong" />
                Catatan audit
              </Link>
            </Button>
            <Button asChild className="gap-1.5 text-sm">
              <Link href={`/admin/toko/${storeId}`}>
                <ExternalLink aria-hidden className="size-4" />
                Buka penuh
              </Link>
            </Button>
          </div>
        ) : undefined
      }
    >
      {storeId && <StorePreviewBody storeId={storeId} onAccessLost={onAccessLost} />}
    </PreviewDrawer>
  );
}

function StorePreviewBody({
  storeId,
  onAccessLost,
}: {
  storeId: string;
  onAccessLost: (error: unknown) => void;
}) {
  const { data, error, loading, reload, lost } = useDetail(
    () => api.request('getAdminStore', { params: { targetStoreId: storeId } }),
    `store-${storeId}`,
    onAccessLost,
  );

  if (data) {
    const activePlan = data.effectivePlan ?? data.plan;
    return (
      <div className="space-y-4">
        <div className="flex items-center gap-3 rounded-2xl border bg-surface/60 p-4">
          <span
            aria-hidden
            className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-primary-soft text-base font-extrabold text-primary-strong"
          >
            {initials(data.name)}
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-lg font-extrabold tracking-tight">{data.name}</h3>
              <Badge tone={data.status === 'aktif' ? 'success' : 'outline'}>{STATUS_LABEL[data.status]}</Badge>
              <Badge tone={PLAN_TONE[activePlan]}>{PLAN_LABELS[activePlan]}</Badge>
            </div>
            <p className="mt-0.5 text-sm text-muted-foreground">
              /{data.slug} · {data.marketName ?? 'Lokasi belum diisi'}{data.stall ? ` · ${data.stall}` : ''}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-xl border bg-card p-3">
            <p className="text-xs text-muted-foreground">Anggota lapak</p>
            <p className="mt-1 text-base font-extrabold">{data.memberCount} orang</p>
          </div>
          <div className="rounded-xl border bg-card p-3">
            <p className="text-xs text-muted-foreground">Produk di katalog</p>
            <p className="mt-1 text-base font-extrabold">{data.productCount} produk</p>
          </div>
        </div>

        <dl className="divide-y rounded-2xl border bg-card px-4">
          <div className="flex items-center justify-between gap-3 py-3">
            <dt className="text-sm text-muted-foreground">Link toko</dt>
            <dd className="font-bold break-all">/{data.slug}</dd>
          </div>
          <div className="flex items-center justify-between gap-3 py-3">
            <dt className="text-sm text-muted-foreground">Pemilik</dt>
            <dd className="text-right font-semibold">
              {data.owner ? `${data.owner.name} (${data.owner.phone})` : '-'}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-3 py-3">
            <dt className="text-sm text-muted-foreground">Pesanan online</dt>
            <dd className="font-semibold">{data.acceptsOnlineOrders ? 'Diterima' : 'Tidak diterima'}</dd>
          </div>
          <div className="flex items-center justify-between gap-3 py-3">
            <dt className="text-sm text-muted-foreground">Paket aktif</dt>
            <dd className="text-right text-sm font-semibold">{planLine(data, formatTime)}</dd>
          </div>
          <div className="flex items-center justify-between gap-3 py-3">
            <dt className="text-sm text-muted-foreground">Terdaftar</dt>
            <dd className="text-right text-sm font-semibold tabular-nums">{formatTime(data.createdAt)}</dd>
          </div>
        </dl>

        <div className="flex items-start gap-2.5 rounded-xl bg-surface p-3.5 text-xs leading-relaxed text-muted-foreground">
          <Lock aria-hidden className="mt-0.5 size-4 shrink-0 text-primary-strong" />
          <span>
            Pratinjau bersifat baca-saja dan tercatat di audit. Untuk mengubah langganan atau membuka akses support, klik <strong>Buka halaman penuh</strong> di bawah.
          </span>
        </div>
      </div>
    );
  }
  if (error && !lost) return <ErrorBlock error={error} onRetry={reload} retrying={loading} />;
  return <StatusBlock kind="loading" title="Memuat toko…" />;
}
