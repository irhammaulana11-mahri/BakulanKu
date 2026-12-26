'use client';

import { PLAN_LABELS } from '@bakulanku/shared';
import { Crown, ExternalLink, Lock, MessageCircle, Power, ShieldAlert, ShieldOff, Star, Store as StoreIcon, User as UserIcon } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { ErrorBlock } from '@/components/error-block';
import { FormError } from '@/components/form-error';
import { RatingBadge } from '@/components/buyer/store-reviews';
import { SubscriptionPanel } from './subscription-panel';
import { SupportAccessPanel } from './support-access';
import { AdminTabs } from './tabs';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { StatusBlock } from '@/components/ui/status-block';
import { TextAreaField } from '@/components/ui/text-area-field';
import { api } from '@/lib/api';
import { errorMessage } from '@/lib/api/errors';
import { formatTime } from '@/app/(admin)/admin/labels';
import { planLine } from '@/lib/admin/subscription-form';
import { type Props, STATUS_LABEL, PLAN_TONE, useDetail, initials } from './directory-shared';
import { StoreReviewsPanel } from './store-reviews-panel';

/** Asks for a mandatory reason before the store's status changes, since the owner sees it and it goes to the audit log. */
function StatusDialog({ nextStatus, onConfirm, onCancel }: {
  nextStatus: 'aktif' | 'nonaktif'; onConfirm: (reason: string) => Promise<void>; onCancel: () => void;
}) {
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string>();
  const valid = reason.trim().length >= 3;

  const submit = async () => {
    if (!valid || saving) return;
    setSaving(true);
    setFormError(undefined);
    try {
      await onConfirm(reason.trim());
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div aria-hidden onClick={() => !saving && onCancel()} className="fixed inset-0 bg-foreground/50 backdrop-blur-xs" />
      <div role="alertdialog" aria-modal="true" className="relative z-10 w-full max-w-md rounded-2xl border bg-card p-6 shadow-xl">
        <h2 className="text-lg font-extrabold leading-snug">
          {nextStatus === 'nonaktif' ? 'Nonaktifkan toko ini?' : 'Aktifkan kembali toko ini?'}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {nextStatus === 'nonaktif'
            ? 'Toko hilang dari pencarian dan peta pembeli. Pemilik tetap bisa masuk ke dashboard, dan diberi tahu lewat WhatsApp.'
            : 'Toko tampil lagi di pencarian dan peta pembeli. Pemiliknya diberi tahu lewat WhatsApp.'}
        </p>
        <div className="mt-4">
          <TextAreaField
            label="Alasan (wajib, akan dikirim ke pemilik dan tercatat di audit)"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            maxLength={300}
            hint="Minimal 3 huruf."
          />
        </div>
        <FormError message={formError} />
        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" disabled={saving} onClick={onCancel}>Batal</Button>
          <Button type="button" variant={nextStatus === 'nonaktif' ? 'destructive' : 'default'} loading={saving} disabled={!valid} onClick={submit}>
            Ya, {nextStatus === 'nonaktif' ? 'nonaktifkan' : 'aktifkan'}
          </Button>
        </div>
      </div>
    </div>
  );
}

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

        {tab === 'info' && (
          <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
            <section aria-labelledby="store-info-heading" className="rounded-2xl border bg-card p-5 shadow-card sm:p-6 lg:col-span-7">
              <h3 id="store-info-heading" className="border-b pb-3 text-base font-extrabold">Identitas &amp; Lokasi Lapak</h3>
              <dl className="mt-2 divide-y text-sm">
                <div className="flex items-center justify-between gap-3 py-3">
                  <dt className="text-muted-foreground">Link toko</dt>
                  <dd className="font-bold break-all">/{data.slug}</dd>
                </div>
                <div className="flex items-center justify-between gap-3 py-3">
                  <dt className="text-muted-foreground">Lokasi &amp; Patokan</dt>
                  <dd className="text-right font-semibold">{data.marketName ?? '-'}{data.stall ? ` (${data.stall})` : ''}</dd>
                </div>
                <div className="flex items-center justify-between gap-3 py-3">
                  <dt className="text-muted-foreground">Pesanan online</dt>
                  <dd>
                    <Badge tone={data.acceptsOnlineOrders ? 'success' : 'neutral'}>
                      {data.acceptsOnlineOrders ? 'Menerima pesanan' : 'Nonaktif'}
                    </Badge>
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-3 py-3">
                  <dt className="text-muted-foreground">Terdaftar</dt>
                  <dd className="text-right font-semibold tabular-nums">{formatTime(data.createdAt)}</dd>
                </div>
              </dl>
            </section>

            <section aria-labelledby="store-owner-heading" className="space-y-4 rounded-2xl border bg-card p-5 shadow-card sm:p-6 lg:col-span-5">
              <div className="flex items-center gap-2 border-b pb-3">
                <UserIcon aria-hidden className="size-4 text-primary-strong" />
                <h3 id="store-owner-heading" className="text-base font-extrabold">Pemilik &amp; Paket Berlaku</h3>
              </div>
              <dl className="divide-y text-sm">
                <div className="flex items-center justify-between gap-3 py-2.5 first:pt-0">
                  <dt className="text-muted-foreground">Pemilik</dt>
                  <dd className="text-right font-semibold">
                    {data.owner ? (
                      <Link href={`/admin/pengguna/${data.owner.id}`} className="inline-flex min-h-12 items-center text-primary-strong underline-offset-4 hover:underline">
                        {data.owner.name} ({data.owner.phone})
                      </Link>
                    ) : '-'}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-3 py-2.5 last:pb-0">
                  <dt className="text-muted-foreground">Paket berlaku</dt>
                  <dd className="text-right font-semibold">{planLine(data, formatTime)}</dd>
                </div>
              </dl>
              <p className="rounded-xl bg-surface p-3.5 text-xs leading-relaxed text-muted-foreground">
                Data keuangan toko tidak ditampilkan di sini. Membuka halaman ini tercatat otomatis di catatan audit.
              </p>
            </section>
          </div>
        )}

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
