'use client';

import {
  ORDER_STATUS_LABELS,
  formatQuantity,
  formatRupiah,
  type OrderStatus,
} from '@bakulanku/shared';
import {
  ArrowLeft,
  Check,
  Clock,
  KeyRound,
  MapPin,
  Plus,
  RefreshCw,
  Search,
  ShoppingBag,
  Star,
  Store,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { ErrorBlock } from '@/components/error-block';
import { FormError } from '@/components/form-error';
import { LandingHeader } from '@/components/landing/landing-header';
import { SiteFooter } from '@/components/site-footer';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { PreviewDrawer } from '@/components/ui/preview-drawer';
import { QrCode } from '@/components/qr-code';
import { ConfirmPhone } from './confirm-phone';
import { PrepayPanel } from './prepay-panel';
import { StatusBlock } from '@/components/ui/status-block';
import { TextAreaField } from '@/components/ui/text-area-field';
import { TextField } from '@/components/ui/text-field';
import { cn } from '@/lib/utils';
import { api, ApiError, errorMessage } from '@/lib/api';
import {
  CANCEL_REASON_PRESETS,
  canBuyerCancelOrder,
  displayedItemQuantity,
  formatOrderDateTime,
  groupOrderItems,
  parseOrderTokenFromHash,
  validateCancelReason,
  type BuyerOrder,
} from '@/lib/buyer/order-status';
import { useHydrated } from '@/lib/use-hydrated';

const OTHER_REASON = '__lainnya__';

/** Shown once the order is "selesai": one rating per order, editable any time after. */
function OrderReviewCard({ order, orderToken, onSaved }: {
  order: BuyerOrder; orderToken: string | undefined; onSaved: (next: BuyerOrder) => void;
}) {
  const [rating, setRating] = useState(order.review?.rating ?? 0);
  const [hovered, setHovered] = useState(0);
  const [comment, setComment] = useState(order.review?.comment ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [saved, setSaved] = useState(false);

  async function submit() {
    if (rating < 1) return;
    setSaving(true);
    setError(null);
    try {
      const updated = await api.request('submitOrderReview', {
        params: { orderId: order.id },
        body: { rating, comment: comment.trim() || null },
        ...(orderToken ? { orderToken } : {}),
      });
      onSaved(updated);
      setSaved(true);
    } catch (err) {
      setError(err);
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="space-y-3 rounded-2xl border bg-card p-5 shadow-card">
      <h2 className="border-b pb-3 text-base font-extrabold">
        {order.review ? 'Rating Anda untuk toko ini' : 'Beri rating untuk toko ini'}
      </h2>
      <div role="radiogroup" aria-label="Rating" className="flex items-center gap-1">
        {[1, 2, 3, 4, 5].map((value) => {
          const filled = (hovered || rating) >= value;
          return (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={rating === value}
              aria-label={`${value} bintang`}
              onMouseEnter={() => setHovered(value)}
              onMouseLeave={() => setHovered(0)}
              onClick={() => { setRating(value); setSaved(false); }}
              className="flex size-12 items-center justify-center rounded-lg hover:bg-surface"
            >
              <Star aria-hidden className={cn('size-7', filled ? 'fill-primary text-primary' : 'text-muted-foreground')} />
            </button>
          );
        })}
      </div>
      <TextAreaField
        label="Komentar (opsional)"
        placeholder="Ceritakan pengalaman belanja Anda di toko ini"
        value={comment}
        onChange={(event) => { setComment(event.target.value); setSaved(false); }}
        maxLength={500}
      />
      {error ? <FormError message={errorMessage(error)} /> : null}
      {saved && !error && <p className="text-sm font-semibold text-success-strong">Rating tersimpan. Terima kasih!</p>}
      <Button type="button" loading={saving} disabled={rating < 1} onClick={() => void submit()} className="w-full">
        {order.review ? 'Simpan perubahan' : 'Kirim rating'}
      </Button>
    </section>
  );
}

function statusTone(status: OrderStatus): 'neutral' | 'warning' | 'success' {
  if (status === 'siap_diambil' || status === 'selesai') return 'success';
  if (status === 'konfirmasi_harga' || status === 'dibatalkan' || status === 'menunggu_bayar') return 'warning';
  return 'neutral';
}

function statusLabel(status: OrderStatus, isDelivery: boolean): string {
  if (isDelivery && status === 'siap_diambil') return 'Siap dikirim';
  return ORDER_STATUS_LABELS[status];
}

export function OrderStatusView({
  orderId,
  initialToken,
  embedded = false,
}: {
  orderId: string;
  initialToken?: string;
  embedded?: boolean;
}) {
  const hydrated = useHydrated();
  const [tokenReady, setTokenReady] = useState(Boolean(initialToken));
  const [orderToken, setOrderToken] = useState<string | undefined>(initialToken);

  const [order, setOrder] = useState<BuyerOrder | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [refreshing, setRefreshing] = useState(false);

  const [answering, setAnswering] = useState<{ id: string; approve: boolean } | null>(null);
  const [actionError, setActionError] = useState<{ itemId: string; error: unknown } | null>(null);

  const [cancelOpen, setCancelOpen] = useState(false);
  const [reasonChoice, setReasonChoice] = useState<string>(CANCEL_REASON_PRESETS[0]!);
  const [customReason, setCustomReason] = useState('');
  const [cancelError, setCancelError] = useState<string | undefined>(undefined);
  const [cancelApiError, setCancelApiError] = useState<unknown>(null);
  const [cancelling, setCancelling] = useState(false);

  // Read the secret token only on the client from the URL fragment (#t=...), unless provided directly.
  useEffect(() => {
    if (initialToken) {
      setOrderToken(initialToken);
      setTokenReady(true);
      return;
    }
    setOrderToken(parseOrderTokenFromHash(window.location.hash));
    setTokenReady(true);
  }, [initialToken]);

  const fetchOrder = useCallback(async (signal?: AbortSignal, isManualRefresh = false) => {
    if (isManualRefresh) {
      setRefreshing(true);
      setActionError(null);
    } else {
      setLoading(true);
    }
    setLoadError(null);

    try {
      const data = await api.request('getOrder', {
        params: { orderId },
        ...(orderToken ? { orderToken } : {}),
        signal,
      });
      setOrder(data);
    } catch (error) {
      if (signal?.aborted) return;
      setLoadError(error);
    } finally {
      if (!signal?.aborted) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [orderId, orderToken]);

  useEffect(() => {
    if (!tokenReady) return;
    const controller = new AbortController();
    void fetchOrder(controller.signal, false);
    return () => controller.abort();
  }, [tokenReady, fetchOrder]);

  const grouped = useMemo(() => (order ? groupOrderItems(order.items) : null), [order]);

  async function handleAnswerSubstitute(substituteItemId: string, approve: boolean) {
    setAnswering({ id: substituteItemId, approve });
    setActionError(null);
    try {
      const updated = await api.request('answerSubstitutions', {
        params: { orderId },
        body: { answers: [{ itemId: substituteItemId, approve }] },
        ...(orderToken ? { orderToken } : {}),
      });
      setOrder(updated);
    } catch (error) {
      setActionError({ itemId: substituteItemId, error });
      if (error instanceof ApiError && error.status === 409) {
        void fetchOrder(undefined, true);
      }
    } finally {
      setAnswering(null);
    }
  }

  async function handleCancelSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const reason = reasonChoice === OTHER_REASON ? customReason : reasonChoice;
    const validation = validateCancelReason(reason);
    if (validation) {
      setCancelError(validation);
      return;
    }

    setCancelError(undefined);
    setCancelApiError(null);
    setCancelling(true);
    try {
      const updated = await api.request('cancelOrder', {
        params: { orderId },
        body: { reason: reason.trim() },
        ...(orderToken ? { orderToken } : {}),
      });
      setOrder(updated);
      setCancelOpen(false);
    } catch (error) {
      setCancelApiError(error);
      if (error instanceof ApiError && error.status === 409) {
        void fetchOrder(undefined, true);
      }
    } finally {
      setCancelling(false);
    }
  }

  if (loading && !order) {
    if (embedded) {
      return (
        <div className="py-2">
          <StatusBlock kind="loading" title="Memuat status pesanan..." />
        </div>
      );
    }
    return (
      <main className="mx-auto max-w-7xl px-4 pt-6 pb-24 sm:px-6 lg:px-10">
        <h1 className="sr-only">Status pesanan</h1>
        <StatusBlock kind="loading" title="Memuat status pesanan..." />
      </main>
    );
  }

  if (loadError && !order) {
    const needsLogin = loadError instanceof ApiError && loadError.status === 401;
    const notFound = loadError instanceof ApiError && loadError.status === 404;
    const loginHref = `/masuk?next=${encodeURIComponent(`/pesanan/${orderId}`)}`;
    const content = needsLogin || notFound ? (
      <StatusBlock
        kind={needsLogin ? 'error' : 'empty'}
        title={needsLogin ? 'Link pesanan diperlukan' : 'Pesanan tidak ditemukan'}
        description={
          needsLogin
            ? 'Buka lagi link pesanan dari WhatsApp. Kalau Anda memesan saat sudah masuk, masuk kembali dengan nomor WhatsApp.'
            : loadError.message
        }
        action={(
          <Button asChild variant="outline">
            <Link href={needsLogin ? loginHref : '/'}>
              {needsLogin ? 'Masuk dengan nomor WhatsApp' : 'Kembali ke beranda'}
            </Link>
          </Button>
        )}
      />
    ) : (
      <ErrorBlock error={loadError} onRetry={() => void fetchOrder(undefined, false)} />
    );

    if (embedded) {
      return <div className="flex flex-col gap-4">{content}</div>;
    }
    return (
      <main className="mx-auto flex max-w-7xl flex-col gap-4 px-4 pt-6 pb-24 sm:px-6 lg:px-10">
        <h1 className="sr-only">Status pesanan</h1>
        {content}
      </main>
    );
  }

  if (!order || !grouped) return null;

  const cancellable = canBuyerCancelOrder(order.status);
  const isDelivery = order.delivery.method === 'kirim';
  // A cancelled order owes nothing: show what was ordered, never a leftover final total (e.g. only the delivery fee).
  const shownTotal = order.status === 'dibatalkan' ? order.estimatedTotal : order.finalTotal ?? order.estimatedTotal;
  const Container = embedded ? 'div' : 'main';
  const Heading = embedded ? 'h2' : 'h1';

  const body = (
    <>
      <Container className={embedded ? 'flex flex-col gap-5' : 'mx-auto flex w-full max-w-7xl flex-1 flex-col gap-5 px-4 pt-6 pb-24 sm:px-6 lg:px-10 lg:pb-12'}>
      {!embedded && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Link
            href="/pesanan"
            className="inline-flex min-h-12 items-center gap-1.5 rounded-xl px-2.5 text-sm font-bold text-muted-foreground transition-colors hover:bg-card hover:text-foreground"
          >
            <ArrowLeft aria-hidden className="size-4" />
            <span>Pesanan saya</span>
          </Link>
          <Link
            href="/cari"
            className="inline-flex min-h-12 items-center gap-1.5 rounded-xl border border-border bg-card px-3.5 text-xs font-bold text-foreground transition-colors hover:bg-surface sm:text-sm"
          >
            <Search aria-hidden className="size-3.5 text-primary-strong" />
            <span>Cari toko lain</span>
          </Link>
        </div>
      )}

      <header className="rounded-2xl border bg-card p-5 shadow-card sm:p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground sm:text-sm">
                <Store aria-hidden className="size-4 shrink-0 text-primary-strong" />
                <span>{order.storeName}</span>
              </p>
              <div className="mt-1 flex flex-wrap items-center gap-2.5">
                <Heading className="text-2xl font-extrabold tracking-tight">Pesanan {order.code}</Heading>
                <Badge tone={statusTone(order.status)}>{statusLabel(order.status, isDelivery)}</Badge>
              </div>
              <p className="mt-1 text-xs text-muted-foreground sm:text-sm">Pemesan: {order.buyerName}</p>
            </div>

            <Button
              type="button"
              variant="ghost"
              disabled={answering !== null}
              loading={refreshing}
              onClick={() => void fetchOrder(undefined, true)}
              className="gap-2 self-start border border-border bg-card text-sm text-foreground hover:bg-surface sm:self-auto"
            >
              {!refreshing && <RefreshCw aria-hidden className="size-4" />}
              Perbarui status
            </Button>
          </div>
        </header>

        {loadError ? <FormError message={errorMessage(loadError)} /> : null}

        {grouped.pendingSubstitutions > 0 && order.status === 'konfirmasi_harga' && (
          <div role="status" className="rounded-2xl border border-primary/25 bg-primary-soft px-4 py-3.5 text-sm font-semibold text-primary-strong">
            Ada {grouped.pendingSubstitutions} barang pengganti yang ditawarkan pedagang. Pilih setuju atau tolak di bawah.
          </div>
        )}

        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
          {/* Left: Items & Order History */}
          <div className="space-y-6 lg:col-span-7">
            <section aria-labelledby="items-heading" className="overflow-hidden rounded-2xl border bg-card shadow-card">
              <div className="flex items-center justify-between gap-2 border-b bg-card px-5 py-4">
                <h2 id="items-heading" className="text-base font-extrabold">Rincian barang</h2>
                <span className="text-xs font-semibold text-muted-foreground">{grouped.lines.length} item</span>
              </div>

              <ul className="divide-y">
                {grouped.lines.map(({ item, substitute }) => {
                  const qtyText = formatQuantity(displayedItemQuantity(item), item.unit);
                  const subtotal = item.finalSubtotal ?? item.estimatedSubtotal;
                  const isPendingSub = substitute?.approval === 'menunggu' && order.status === 'konfirmasi_harga';
                  const subError = substitute && actionError?.itemId === substitute.id ? actionError.error : null;

                  return (
                    <li key={item.id} className="p-4 sm:px-5">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <p className="font-bold leading-snug text-foreground">{item.productName}</p>
                          <p className="mt-0.5 text-xs text-muted-foreground">
                            {qtyText} · {formatRupiah(item.unitPrice)} / {item.unit}
                          </p>
                        </div>
                        <div className="flex shrink-0 flex-col items-end gap-1">
                          {item.status === 'habis' ? (
                            <Badge tone="warning">Habis</Badge>
                          ) : item.status === 'diganti' ? (
                            <Badge tone="warning">Diganti</Badge>
                          ) : (
                            <span className="text-sm font-extrabold tabular-nums sm:text-base">{formatRupiah(subtotal)}</span>
                          )}
                        </div>
                      </div>

                      {substitute && (
                        <div className="mt-3 rounded-xl border bg-surface/70 p-3.5">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <p className="text-[11px] font-bold uppercase tracking-wider text-primary-strong">
                                Tawaran pengganti
                              </p>
                              <p className="mt-0.5 text-sm font-bold">{substitute.productName}</p>
                              <p className="text-xs text-muted-foreground">
                                {formatQuantity(displayedItemQuantity(substitute), substitute.unit)} ·{' '}
                                {formatRupiah(substitute.unitPrice)} / {substitute.unit}
                              </p>
                            </div>
                            <span className="text-sm font-extrabold tabular-nums">
                              {substitute.approval === 'ditolak'
                                ? formatRupiah(0)
                                : formatRupiah(substitute.finalSubtotal ?? substitute.estimatedSubtotal)}
                            </span>
                          </div>

                          {substitute.approval === 'disetujui' && (
                            <Badge tone="success" className="mt-2">Pengganti disetujui</Badge>
                          )}
                          {substitute.approval === 'ditolak' && (
                            <Badge tone="neutral" className="mt-2">Pengganti ditolak</Badge>
                          )}

                          {subError ? <div className="mt-2"><FormError message={errorMessage(subError)} /></div> : null}

                          {isPendingSub && (
                            <div className="mt-3 flex flex-col gap-2">
                              <div className="grid grid-cols-2 gap-2.5">
                                <Button
                                  type="button"
                                  variant="ghost"
                                  className="border border-border bg-card text-sm text-foreground hover:bg-surface"
                                  disabled={!hydrated || answering !== null || refreshing}
                                  loading={answering?.id === substitute.id && !answering.approve}
                                  onClick={() => void handleAnswerSubstitute(substitute.id, false)}
                                >
                                  <X aria-hidden className="size-4" />
                                  Tolak
                                </Button>
                                <Button
                                  type="button"
                                  variant="success"
                                  className="text-sm"
                                  disabled={!hydrated || answering !== null || refreshing}
                                  loading={answering?.id === substitute.id && answering.approve}
                                  onClick={() => void handleAnswerSubstitute(substitute.id, true)}
                                >
                                  <Check aria-hidden className="size-4" />
                                  Setuju ganti
                                </Button>
                              </div>
                              <p className="text-xs text-muted-foreground">
                                Menolak pengganti berarti barang ini tidak jadi dibeli.
                              </p>
                            </div>
                          )}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>

            <section aria-labelledby="history-heading" className="rounded-2xl border bg-card p-5 shadow-card">
              <h2 id="history-heading" className="mb-4 border-b pb-3 text-base font-extrabold">Riwayat pesanan</h2>
              <ol aria-label="Riwayat pesanan" className="flex flex-col">
                {order.history.map((entry, index) => {
                  const isLatest = index === order.history.length - 1;
                  return (
                    <li key={`${entry.status}-${entry.at}-${index}`} className="relative flex items-start gap-3 pb-4 last:pb-0">
                      {!isLatest && (
                        <span aria-hidden className="absolute top-4 bottom-0 left-1.5 w-0.5 bg-border" />
                      )}
                      <span
                        aria-hidden
                        className={
                          isLatest
                            ? 'relative mt-1.5 size-3.5 shrink-0 rounded-full bg-primary ring-4 ring-primary-soft'
                            : 'relative mt-1.5 size-3.5 shrink-0 rounded-full bg-muted-foreground/50'
                        }
                      />
                      <div className="min-w-0 flex-1">
                        <p className={isLatest ? 'text-sm font-bold text-foreground' : 'text-sm font-semibold text-muted-foreground'}>
                          {statusLabel(entry.status, isDelivery)}
                        </p>
                        <p className="text-xs text-muted-foreground">{formatOrderDateTime(entry.at)}</p>
                      </div>
                    </li>
                  );
                })}
              </ol>
            </section>
          </div>

          {/* Right: Pickup Code, Payment Summary, QRIS & Cancel */}
          <aside className="space-y-5 lg:col-span-5">
            {order.status === 'siap_diambil' && order.pickupCode && (
              <section className="rounded-2xl border border-success/40 bg-success-soft/50 p-5 text-center shadow-card">
                <div className="flex flex-col items-center gap-2">
                  <span className="inline-flex size-10 items-center justify-center rounded-xl bg-success text-success-foreground">
                    <KeyRound aria-hidden className="size-5" />
                  </span>
                  <p className="text-xs font-bold uppercase tracking-wider text-success-strong">
                    {isDelivery ? 'Kode terima pesanan' : 'Kode ambil pesanan'}
                  </p>
                  <p className="text-4xl font-extrabold tracking-widest tabular-nums text-foreground">
                    {order.pickupCode}
                  </p>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    {isDelivery
                      ? 'Sebutkan kode ini ke kurir saat pesanan tiba.'
                      : 'Sebutkan kode ini ke pedagang saat mengambil pesanan di lapak.'}
                  </p>
                </div>
              </section>
            )}

            {(order.parent || order.addOns.length > 0 || order.canAddOn) && (
              <section aria-label="Tambahan pesanan" className="space-y-3.5 rounded-2xl border bg-card p-5 shadow-card">
                <div className="flex items-center gap-2 border-b pb-3">
                  <ShoppingBag aria-hidden className="size-4 text-primary-strong" />
                  <h2 className="text-base font-extrabold">Tambahan pesanan</h2>
                </div>

                {order.parent && (
                  <p className="rounded-xl bg-surface/80 p-3 text-sm leading-relaxed text-foreground">
                    Ini tambahan untuk pesanan <strong className="font-extrabold">{order.parent.code}</strong>. Ambil bersama pesanan itu.
                  </p>
                )}

                {order.addOns.length > 0 && (
                  <ul className="divide-y rounded-xl border bg-surface/50 px-3.5">
                    {order.addOns.map((a) => (
                      <li key={a.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                        <div className="min-w-0">
                          <p className="font-bold text-foreground">Tambahan {a.code}</p>
                          <Badge tone={statusTone(a.status)} className="mt-1">
                            {ORDER_STATUS_LABELS[a.status]}
                          </Badge>
                        </div>
                        <span className="shrink-0 font-extrabold tabular-nums text-foreground">
                          {formatRupiah(a.total)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}

                {order.canAddOn && (() => {
                  const lockedByPaymentProof = order.proofs.some((p) => p.status === 'menunggu' || p.status === 'diterima');
                  return (
                    <div className="space-y-2">
                      {lockedByPaymentProof ? (
                        <Button type="button" variant="outline" disabled className="w-full gap-2">
                          <Plus aria-hidden className="size-4" />
                          Tambah barang
                        </Button>
                      ) : (
                        <Button asChild variant="outline" className="w-full gap-2">
                          <a href={`/${order.storeSlug}?tambah=${order.id}&kode=${order.code}#t=${orderToken ?? ''}`}>
                            <Plus aria-hidden className="size-4" />
                            Tambah barang
                          </a>
                        </Button>
                      )}
                      <p className="text-center text-xs text-muted-foreground">
                        {lockedByPaymentProof
                          ? 'Tambahan pesanan tidak tersedia setelah bukti pembayaran dikirim.'
                          : 'Lupa barang lain? Tambahkan ke pesanan ini tanpa isi data ulang.'}
                      </p>
                    </div>
                  );
                })()}
              </section>
            )}
            {!order.phoneConfirmed && order.status === 'baru' && (
              <ConfirmPhone orderId={order.id} orderToken={orderToken} onDone={(next) => setOrder(next)} />
            )}
            {order.status === 'menunggu_bayar' && order.paymentMethod === 'qris' && (
              <PrepayPanel order={order} orderToken={orderToken} onUploaded={() => void fetchOrder(undefined, true)} />
            )}

            {isDelivery && (
              <section aria-label="Informasi pengiriman" className="space-y-3 rounded-2xl border bg-card p-5 shadow-card">
                <div className="flex items-center gap-2 border-b pb-3">
                  <MapPin aria-hidden className="size-4 text-primary-strong" />
                  <h2 className="text-base font-extrabold">Pengiriman ke lokasi</h2>
                </div>
                <dl className="divide-y text-sm">
                  <div className="py-2.5 first:pt-0">
                    <dt className="text-xs font-semibold text-muted-foreground">Alamat kirim</dt>
                    <dd className="mt-0.5 text-sm text-foreground">{order.delivery.address || '-'}</dd>
                  </div>
                  {order.delivery.distanceKm !== null && (
                    <div className="flex items-center justify-between gap-3 py-2.5">
                      <dt className="text-muted-foreground">Jarak</dt>
                      <dd className="font-semibold tabular-nums">{order.delivery.distanceKm} km</dd>
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-3 py-2.5 last:pb-0">
                    <dt className="text-muted-foreground">Ongkir</dt>
                    <dd className="font-semibold tabular-nums">
                      {order.delivery.fee === 0 ? 'Gratis' : formatRupiah(order.delivery.fee)}
                    </dd>
                  </div>
                </dl>
              </section>
            )}

            <section className="space-y-3 rounded-2xl border bg-card p-5 shadow-card">
              <div className="flex items-center justify-between gap-2 border-b pb-3">
                <h2 className="text-base font-extrabold">Ringkasan Pembayaran</h2>
                <Badge tone="neutral">
                  {order.paymentMethod === 'qris'
                    ? 'Bayar di muka'
                    : isDelivery
                      ? 'Bayar saat sampai'
                      : 'Bayar saat ambil'}
                </Badge>
              </div>

              <dl className="divide-y text-sm">
                <div className="flex items-center justify-between gap-3 py-2.5 first:pt-0">
                  <dt className="text-muted-foreground">
                    {order.status === 'dibatalkan'
                      ? 'Total pesanan (dibatalkan)'
                      : order.finalTotal === null
                      ? 'Perkiraan total'
                      : grouped.pendingSubstitutions > 0 && order.status === 'konfirmasi_harga'
                        ? 'Total bila setuju ganti'
                        : 'Total final'}
                  </dt>
                  <dd className="text-xl font-extrabold tabular-nums text-primary-strong">
                    {formatRupiah(shownTotal)}
                  </dd>
                </div>
                {isDelivery && (
                  <div className="flex items-center justify-between gap-3 py-2.5">
                    <dt className="text-muted-foreground">Ongkir</dt>
                    <dd className="font-semibold tabular-nums">
                      {order.delivery.fee === 0 ? 'Gratis' : formatRupiah(order.delivery.fee)}
                    </dd>
                  </div>
                )}
                <div className="flex items-center justify-between gap-3 py-2.5">
                  <dt className="inline-flex items-center gap-1.5 text-muted-foreground">
                    <Clock aria-hidden className="size-4 shrink-0" />
                    {isDelivery ? 'Kirim' : 'Ambil'}
                  </dt>
                  <dd className="text-right font-semibold">
                    {order.pickupAt ? formatOrderDateTime(order.pickupAt) : 'Secepatnya'}
                  </dd>
                </div>
                {order.note && (
                  <div className="py-2.5 last:pb-0">
                    <dt className="text-xs font-semibold text-muted-foreground">Catatan Anda</dt>
                    <dd className="mt-0.5 text-sm text-foreground">{order.note}</dd>
                  </div>
                )}
              </dl>
            </section>

            {order.qris && (
              <section className="space-y-3 rounded-2xl border bg-card p-5 shadow-card">
                <h2 className="border-b pb-3 text-base font-extrabold">QRIS Toko</h2>
                <div className="flex flex-col items-center gap-2 pt-1">
                  <div className="rounded-xl border border-border bg-white p-3">
                    <QrCode value={order.qris.payload} label={`QRIS ${order.qris.merchantName}`} />
                  </div>
                  <p className="text-sm font-bold">{order.qris.merchantName}</p>
                </div>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Pindai dengan aplikasi bank atau e-wallet, lalu ketik nominal {formatRupiah(shownTotal)}. Ini QRIS milik pedagang, uang masuk langsung ke pedagang dan {order.status === 'menunggu_bayar' ? 'dicek pedagang setelah Anda mengirim bukti bayar' : isDelivery ? 'dikonfirmasi saat pesanan tiba' : 'dikonfirmasi saat ambil pesanan'}.
                </p>
              </section>
            )}

            {order.status === 'selesai' && (
              <OrderReviewCard order={order} orderToken={orderToken} onSaved={(next) => setOrder(next)} />
            )}

            {(order.status === 'selesai' || order.status === 'dibatalkan') && (
              <section className="space-y-3 rounded-2xl border bg-card p-5 shadow-card">
                <h2 className="text-base font-extrabold">Mau belanja lagi?</h2>
                <p className="text-xs leading-relaxed text-muted-foreground sm:text-sm">
                  Pesan kembali dari {order.storeName} atau jelajahi lapak pasar lainnya di BakulanKu.
                </p>
                <div className="grid grid-cols-1 gap-2.5 pt-1 sm:grid-cols-2 lg:grid-cols-1">
                  <Button asChild className="w-full gap-2">
                    <Link href={`/${order.storeSlug}`}>
                      <Store aria-hidden className="size-4" />
                      Belanja lagi di {order.storeName}
                    </Link>
                  </Button>
                  <Button asChild variant="outline" className="w-full gap-2 border border-border bg-card text-foreground hover:bg-surface">
                    <Link href="/cari">
                      <Search aria-hidden className="size-4 text-primary-strong" />
                      Cari toko lain
                    </Link>
                  </Button>
                </div>
              </section>
            )}

            {cancellable && (
              <Button
                type="button"
                variant="ghost"
                className="w-full border border-border bg-card text-destructive hover:bg-surface"
                onClick={() => {
                  setCancelError(undefined);
                  setCancelApiError(null);
                  setCancelOpen(true);
                }}
              >
                Batalkan pesanan
              </Button>
            )}
          </aside>
        </div>
      </Container>

      <PreviewDrawer
        open={cancelOpen}
        onOpenChange={(next) => !cancelling && setCancelOpen(next)}
        title="Batalkan pesanan?"
        subtitle="Pesanan yang sudah dibatalkan tidak bisa dikembalikan."
        footer={(
          <div className="grid w-full grid-cols-2 gap-2.5">
            <Button
              type="button"
              variant="ghost"
              disabled={cancelling}
              onClick={() => setCancelOpen(false)}
              className="border border-border bg-card text-foreground hover:bg-surface"
            >
              Kembali
            </Button>
            <Button
              type="submit"
              form="buyer-cancel-form"
              variant="destructive"
              loading={cancelling}
              disabled={!hydrated}
            >
              Ya, batalkan
            </Button>
          </div>
        )}
      >
        <form id="buyer-cancel-form" noValidate onSubmit={handleCancelSubmit} className="flex flex-col gap-4">
          <fieldset className="flex flex-col gap-2">
            <legend className="text-sm font-bold text-foreground">Pilih alasan</legend>
            <div className="grid grid-cols-1 gap-2">
              {[
                ...CANCEL_REASON_PRESETS.map((label) => ({ value: label, label })),
                { value: OTHER_REASON, label: 'Alasan lain' },
              ].map(({ value, label }) => {
                const selected = reasonChoice === value;
                return (
                  <label
                    key={value}
                    className={cn(
                      'relative flex min-h-13 cursor-pointer items-center rounded-xl border px-3.5 py-2.5 text-sm transition-colors',
                      'has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring',
                      selected
                        ? 'border-primary bg-primary-soft/80 font-bold text-primary-strong'
                        : 'border-border bg-surface/60 font-semibold text-foreground hover:bg-surface',
                    )}
                  >
                    <span>{label}</span>
                    <input
                      type="radio"
                      name="cancel-reason"
                      value={value}
                      checked={selected}
                      onChange={() => {
                        setReasonChoice(value);
                        setCancelError(undefined);
                      }}
                      className="absolute inset-0 cursor-pointer appearance-none rounded-xl opacity-0"
                    />
                  </label>
                );
              })}
            </div>
            {reasonChoice !== OTHER_REASON && cancelError && <FormError message={cancelError} />}
          </fieldset>

          {reasonChoice === OTHER_REASON && (
            <TextField
              subtle
              label="Tulis alasan pembatalan"
              placeholder="Contoh: Mau ganti belanja besok"
              value={customReason}
              onChange={(event) => {
                setCustomReason(event.target.value);
                setCancelError(undefined);
              }}
              error={cancelError}
            />
          )}

          {cancelApiError ? <FormError message={errorMessage(cancelApiError)} /> : null}
        </form>
      </PreviewDrawer>
    </>
  );

  if (embedded) return body;

  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <LandingHeader activePath="/pesanan" />
      {body}
      <SiteFooter />
    </div>
  );
}
