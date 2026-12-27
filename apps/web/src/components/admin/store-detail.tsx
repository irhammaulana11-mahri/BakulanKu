'use client';

import { PLAN_LABELS } from '@bakulanku/shared';
import { Crown, ExternalLink, Lock, MessageCircle, Power, ShieldAlert, ShieldOff, Star, Store as StoreIcon } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { ErrorBlock } from '@/components/error-block';
import { RatingBadge } from '@/components/buyer/store-reviews';
import { SubscriptionPanel } from './subscription-panel';
import { SupportAccessPanel } from './support-access';
import { AdminTabs } from './tabs';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { StatusBlock } from '@/components/ui/status-block';
import { api } from '@/lib/api';
import { type Props, STATUS_LABEL, PLAN_TONE, useDetail, initials } from './directory-shared';
import { StoreInfoTab } from './store-info-tab';
import { StoreReviewsPanel } from './store-reviews-panel';
import { StatusDialog } from './store-status-dialog';

export function StoreDetail({ storeId, onAccessLost }: Props & { storeId: string }) {
  const { data, error, loading, reload, lost, setData } = useDetail(
    () => api.request('getAdminStore', { params: { targetStoreId: storeId } }), `store-${storeId}`, onAccessLost);
  const [tab, setTab] = useState<'info' | 'billing' | 'support' | 'reviews'>('info');
  const [statusDialog, setStatusDialog] = useState<'aktif' | 'nonaktif' | null>(null);

  if (data) {
    const activePlan = data.effectivePlan ?? data.plan;
    const ownerWa = data.owner?.phone
      ? (() => {
          const digits = data.owner.phone.replace(/\D/g, '');
          return digits.startsWith('0') ? `62${digits.slice(1)}` : digits;
        })()
      : null;

    return (
      <div className="space-y-5">
        {/* Store Header + Compact Metrics */}
        <section aria-label="Profil toko" className="rounded-2xl border bg-card p-5 shadow-card sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex min-w-0 items-center gap-3.5">
              <span
                aria-hidden
                className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-primary-soft text-base font-extrabold text-primary-strong"
              >
                {initials(data.name)}
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-xl font-extrabold tracking-tight break-words sm:text-2xl">{data.name}</h2>
                  <Badge tone={data.status === 'aktif' ? 'success' : 'outline'}>{STATUS_LABEL[data.status]}</Badge>
                  <Badge tone={PLAN_TONE[activePlan]}>{PLAN_LABELS[activePlan]}</Badge>
                </div>
                <p className="mt-1 text-sm text-muted-foreground">
                  /{data.slug} · {data.marketName ?? 'Lokasi belum diisi'}{data.stall ? ` · ${data.stall}` : ''}
                </p>
                <div className="mt-1">
                  <RatingBadge average={data.rating.average} count={data.rating.count} />
                </div>
                {data.status === 'nonaktif' && (
                  <p className="mt-1 text-sm text-muted-foreground">
                    Nonaktif {data.deactivatedBy === 'sistem' ? 'otomatis oleh sistem' : 'oleh admin'}
                    {data.deactivationReason ? `: ${data.deactivationReason}` : ''}
                  </p>
                )}
              </div>
            </div>

            <div className="flex w-full flex-col gap-3 lg:w-auto lg:items-end">
              <div className="grid w-full grid-cols-3 divide-x rounded-xl border bg-surface/60 text-center lg:w-auto">
                <div className="px-3 py-2.5 sm:px-4">
                  <p className="text-xs text-muted-foreground">Anggota</p>
                  <p className="mt-0.5 text-sm font-extrabold tabular-nums">{data.memberCount} org</p>
                </div>
                <div className="px-3 py-2.5 sm:px-4">
                  <p className="text-xs text-muted-foreground">Produk</p>
                  <p className="mt-0.5 text-sm font-extrabold tabular-nums">{data.productCount}</p>
                </div>
                <div className="px-3 py-2.5 sm:px-4">
                  <p className="text-xs text-muted-foreground">Pesanan</p>
                  <p className="mt-0.5 text-sm font-extrabold">{data.acceptsOnlineOrders ? 'Aktif' : 'Nonaktif'}</p>
                </div>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:flex sm:flex-wrap sm:items-center lg:justify-end">
                <Button asChild variant="ghost" className="w-full gap-1.5 whitespace-nowrap border border-border bg-card text-xs text-foreground hover:bg-surface sm:w-auto">
                  <Link href={`/admin/audit?storeId=${data.id}`}>
                    <ShieldAlert aria-hidden className="size-3.5 text-primary-strong" />
                    Catatan audit
                  </Link>
                </Button>
                <Button asChild variant="ghost" className="w-full gap-1.5 whitespace-nowrap border border-border bg-card text-xs text-foreground hover:bg-surface sm:w-auto">
                  <Link href={`/${data.slug}`} target="_blank" rel="noreferrer">
                    <ExternalLink aria-hidden className="size-3.5" />
                    Buka toko
                  </Link>
                </Button>
                {ownerWa && (
                  <Button asChild variant="ghost" className="w-full gap-1.5 whitespace-nowrap border border-border bg-card text-xs text-foreground hover:bg-surface sm:w-auto">
                    <a href={`https://wa.me/${ownerWa}`} target="_blank" rel="noreferrer">
                      <MessageCircle aria-hidden className="size-3.5 text-success-strong" />
                      Chat pemilik
                    </a>
                  </Button>
                )}
                {data.status === 'aktif' ? (
                  <Button
                    type="button" variant="ghost"
                    className="w-full gap-1.5 whitespace-nowrap border border-border bg-card text-xs text-destructive hover:bg-surface sm:w-auto"
                    onClick={() => setStatusDialog('nonaktif')}
                  >
                    <ShieldOff aria-hidden className="size-3.5" />
                    Nonaktifkan toko
                  </Button>
                ) : (
                  <Button
                    type="button" variant="ghost"
                    className="w-full gap-1.5 whitespace-nowrap border border-border bg-card text-xs text-foreground hover:bg-surface sm:w-auto"
                    onClick={() => setStatusDialog('aktif')}
                  >
                    <Power aria-hidden className="size-3.5 text-success-strong" />
                    Aktifkan toko
                  </Button>
                )}
              </div>
            </div>
          </div>
        </section>

        {statusDialog && (
          <StatusDialog
            nextStatus={statusDialog}
            onCancel={() => setStatusDialog(null)}
            onConfirm={async (reason) => {
              const updated = await api.request('setAdminStoreStatus', { params: { targetStoreId: storeId }, body: { status: statusDialog, reason } });
              setData(updated);
              setStatusDialog(null);
            }}
          />
        )}

        <div className="overflow-x-auto pb-1">
          <AdminTabs
            ariaLabel="Detail dan pengelolaan toko"
            value={tab}
            onChange={setTab}
            items={[
              { id: 'info', label: 'Informasi Toko', icon: StoreIcon },
              { id: 'billing', label: 'Paket & Tagihan', icon: Crown },
              { id: 'support', label: 'Akses Support', icon: Lock },
              { id: 'reviews', label: 'Rating & Ulasan', icon: Star },
            ]}
          />
        </div>

        {tab === 'info' && <StoreInfoTab data={data} />}

        {tab === 'billing' && (
          <SubscriptionPanel
            storeId={data.id}
            onAccessLost={onAccessLost}
            onChanged={(next) => setData({ ...data, plan: next.plan, trialEndsAt: next.trialEndsAt, periodEndsAt: next.periodEndsAt, effectivePlan: next.effectivePlan })}
          />
        )}

        {tab === 'support' && (
          <div className="rounded-2xl border bg-card p-5 shadow-card sm:p-6">
            <SupportAccessPanel storeId={data.id} onAccessLost={onAccessLost} />
          </div>
        )}

        {tab === 'reviews' && <StoreReviewsPanel storeId={data.id} />}
      </div>
    );
  }
  if (error && !lost) return <ErrorBlock error={error} onRetry={reload} retrying={loading} />;
  return <StatusBlock kind="loading" title="Memuat toko…" />;
}
