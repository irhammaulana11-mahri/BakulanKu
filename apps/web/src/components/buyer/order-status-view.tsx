'use client';

import { useMemo, useState, type FormEvent } from 'react';
import { FormError } from '@/components/form-error';
import { LandingHeader } from '@/components/landing/landing-header';
import { SiteFooter } from '@/components/site-footer';
import { api, ApiError, errorMessage } from '@/lib/api';
import { CANCEL_REASON_PRESETS, canBuyerCancelOrder, groupOrderItems, validateCancelReason } from '@/lib/buyer/order-status';
import { useHydrated } from '@/lib/use-hydrated';
import { OrderCancelDrawer } from './order-cancel-drawer';
import { BuyerOrderProgress } from './order-progress';
import { OrderStatusHistory } from './order-status-history';
import { OrderStatusAside } from './order-status-aside';
import { OrderStatusHeader } from './order-status-header';
import { OrderStatusItems } from './order-status-items';
import { OrderStatusNav } from './order-status-nav';
import { OTHER_REASON } from './order-status-parts';
import { OrderStatusLoadFailure, OrderStatusLoading } from './order-status-states';
import { useBuyerOrder } from './use-buyer-order';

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
  const {
    orderToken, order, setOrder, loading, loadError, refreshing,
    answering, actionError, fetchOrder, handleAnswerSubstitute,
  } = useBuyerOrder(orderId, initialToken);

  const [cancelOpen, setCancelOpen] = useState(false);
  const [reasonChoice, setReasonChoice] = useState<string>(CANCEL_REASON_PRESETS[0]!);
  const [customReason, setCustomReason] = useState('');
  const [cancelError, setCancelError] = useState<string | undefined>(undefined);
  const [cancelApiError, setCancelApiError] = useState<unknown>(null);
  const [cancelling, setCancelling] = useState(false);

  const grouped = useMemo(() => (order ? groupOrderItems(order.items) : null), [order]);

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

  if (loading && !order) return <OrderStatusLoading embedded={embedded} />;

  if (loadError && !order) {
    return (
      <OrderStatusLoadFailure
        embedded={embedded}
        orderId={orderId}
        error={loadError}
        onRetry={() => void fetchOrder(undefined, false)}
      />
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
      <Container className={embedded ? 'flex flex-col gap-5' : 'mx-auto flex w-full max-w-[90rem] flex-1 flex-col gap-5 px-4 pt-6 pb-24 sm:px-6 lg:px-10 lg:pb-12'}>
      {!embedded && <OrderStatusNav />}

      <OrderStatusHeader order={order} isDelivery={isDelivery} Heading={Heading} busy={answering !== null} refreshing={refreshing} onRefresh={() => void fetchOrder(undefined, true)} />

        <BuyerOrderProgress order={order} isDelivery={isDelivery} />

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
          <OrderStatusAside
            order={order}
            orderToken={orderToken}
            isDelivery={isDelivery}
            pendingSubstitutions={grouped.pendingSubstitutions}
            shownTotal={shownTotal}
            cancellable={cancellable}
            onRequestCancel={() => {
              setCancelError(undefined);
              setCancelApiError(null);
              setCancelOpen(true);
            }}
            onOrderChange={(next) => setOrder(next)}
            onRefresh={() => void fetchOrder(undefined, true)}
          />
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
