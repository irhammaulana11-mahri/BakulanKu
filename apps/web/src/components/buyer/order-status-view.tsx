'use client';

import { ArrowLeft, Check, CheckCircle2, Package, RefreshCw, Search, ShoppingBag, Store, XCircle } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { ErrorBlock } from '@/components/error-block';
import { FormError } from '@/components/form-error';
import { LandingHeader } from '@/components/landing/landing-header';
import { SiteFooter } from '@/components/site-footer';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { StatusBlock } from '@/components/ui/status-block';
import { api, ApiError, errorMessage } from '@/lib/api';
import {
  CANCEL_REASON_PRESETS,
  canBuyerCancelOrder,
  groupOrderItems,
  parseOrderTokenFromHash,
  validateCancelReason,
  type BuyerOrder,
} from '@/lib/buyer/order-status';
import { useHydrated } from '@/lib/use-hydrated';
import { ConfirmPhone } from './confirm-phone';
import { OrderCancelDrawer } from './order-cancel-drawer';
import { OrderReviewCard } from './order-review-card';
import { AddOnsCard, DeliveryCard, PaymentSummaryCard, PickupCodeCard, QrisCard, ShopAgainCard } from './order-status-cards';
import { OrderStatusHistory } from './order-status-history';
import { OrderStatusItems } from './order-status-items';
import { OTHER_REASON, statusLabel, statusTone } from './order-status-parts';
import { PrepayPanel } from './prepay-panel';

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

        {order.status === 'dibatalkan' ? (
          <section aria-label="Status pesanan dibatalkan" className="flex items-start gap-3 rounded-2xl border border-destructive/30 bg-surface px-5 py-4 shadow-card">
            <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-full bg-card text-destructive">
              <XCircle className="size-5" />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-extrabold text-foreground">Pesanan dibatalkan</p>
              <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">Pesanan dibatalkan dan tidak dilanjutkan.</p>
            </div>
          </section>
        ) : (
          (() => {
            const stageIndex = order.status === 'selesai'
              ? 3
              : order.status === 'siap_diambil'
                ? 2
                : order.status === 'disiapkan' || order.status === 'bayar_saat_ambil' || order.status === 'menunggu_bayar'
                  ? 1
                  : 0;
            const stages = [
              { label: 'Pesanan Masuk', icon: ShoppingBag },
              { label: 'Disiapkan', icon: Package },
              { label: isDelivery ? 'Siap Dikirim' : 'Siap Diambil', icon: Store },
              { label: 'Selesai', icon: CheckCircle2 },
            ];
            return (
              <section aria-label="Progres pesanan" className="rounded-2xl border bg-card px-5 py-4 shadow-card">
                <div className="relative">
                  <div aria-hidden className="absolute top-[17px] right-10 left-10 hidden h-0.5 bg-border sm:block">
                    <div className="h-full bg-success transition-[width] duration-300" style={{ width: `${(stageIndex / 3) * 100}%` }} />
                  </div>
                  <ol className="relative grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
                    {stages.map((stage, idx) => {
                      const done = idx < stageIndex || (idx === 3 && stageIndex === 3);
                      const current = idx === stageIndex && stageIndex < 3;
                      const Icon = stage.icon;
                      return (
                        <li key={stage.label} className="flex items-center gap-3 sm:flex-col sm:items-center sm:gap-1.5 sm:text-center">
                          <span
                            aria-hidden
                            className={
                              done
                                ? 'flex size-9 shrink-0 items-center justify-center rounded-full bg-success-soft text-success-strong ring-4 ring-card'
                                : current
                                  ? 'flex size-9 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground ring-4 ring-card'
                                  : 'flex size-9 shrink-0 items-center justify-center rounded-full border border-border bg-surface text-muted-foreground ring-4 ring-card'
                            }
                          >
                            {done ? <Check className="size-4" /> : <Icon className="size-4" />}
                          </span>
                          <div className="min-w-0">
                            <p className={done || current ? 'truncate text-xs font-extrabold text-foreground' : 'truncate text-xs font-semibold text-muted-foreground'}>
                              {stage.label}
                            </p>
                            <p className="text-[11px] text-muted-foreground">
                              {done ? 'Selesai' : current ? 'Tahap saat ini' : 'Menunggu'}
                            </p>
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                </div>
              </section>
            );
          })()
        )}

        {loadError ? <FormError message={errorMessage(loadError)} /> : null}

        {grouped.pendingSubstitutions > 0 && order.status === 'konfirmasi_harga' && (
          <div role="status" className="rounded-2xl border border-primary/25 bg-primary-soft px-4 py-3.5 text-sm font-semibold text-primary-strong">
            Ada {grouped.pendingSubstitutions} barang pengganti yang ditawarkan pedagang. Pilih setuju atau tolak di bawah.
          </div>
        )}

        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
          {/* Left: Items & Order History */}
          <div className="space-y-6 lg:col-span-7">
            <OrderStatusItems
              order={order}
              grouped={grouped}
              hydrated={hydrated}
              answering={answering}
              refreshing={refreshing}
              actionError={actionError}
              onAnswer={(id, approve) => void handleAnswerSubstitute(id, approve)}
            />

            <OrderStatusHistory order={order} isDelivery={isDelivery} />
          </div>

          {/* Right: Pickup Code, Payment Summary, QRIS & Cancel */}
          <aside className="space-y-5 lg:col-span-5">
            {order.status === 'siap_diambil' && order.pickupCode && (
              <PickupCodeCard code={order.pickupCode} isDelivery={isDelivery} />
            )}

            {(order.parent || order.addOns.length > 0 || order.canAddOn) && (
              <AddOnsCard order={order} orderToken={orderToken} />
            )}
            {!order.phoneConfirmed && order.status === 'baru' && (
              <ConfirmPhone orderId={order.id} orderToken={orderToken} onDone={(next) => setOrder(next)} />
            )}
            {order.status === 'menunggu_bayar' && order.paymentMethod === 'qris' && (
              <PrepayPanel order={order} orderToken={orderToken} onUploaded={() => void fetchOrder(undefined, true)} />
            )}

            {isDelivery && (
              <DeliveryCard order={order} />
            )}

            <PaymentSummaryCard order={order} isDelivery={isDelivery} pendingSubstitutions={grouped.pendingSubstitutions} shownTotal={shownTotal} />

            {order.qris && <QrisCard order={order} isDelivery={isDelivery} shownTotal={shownTotal} />}

            {order.status === 'selesai' && (
              <OrderReviewCard order={order} orderToken={orderToken} onSaved={(next) => setOrder(next)} />
            )}

            {(order.status === 'selesai' || order.status === 'dibatalkan') && (
              <ShopAgainCard order={order} />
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

      <OrderCancelDrawer
        open={cancelOpen}
        cancelling={cancelling}
        hydrated={hydrated}
        reasonChoice={reasonChoice}
        customReason={customReason}
        cancelError={cancelError}
        apiError={cancelApiError}
        onOpenChange={setCancelOpen}
        onChoice={(value) => {
          setReasonChoice(value);
          setCancelError(undefined);
        }}
        onCustom={(value) => {
          setCustomReason(value);
          setCancelError(undefined);
        }}
        onSubmit={handleCancelSubmit}
      />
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
