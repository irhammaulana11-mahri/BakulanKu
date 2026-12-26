'use client';

import { canTransition } from '@bakulanku/shared';
import { Phone, RefreshCw, MessageCircle } from 'lucide-react';
import { useState } from 'react';
import { ErrorBlock } from '@/components/error-block';
import { FormError } from '@/components/form-error';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { NoticeBadge } from '@/components/ui/notice-badge';
import { StatusBlock } from '@/components/ui/status-block';
import { api, ApiError, errorMessage } from '@/lib/api';
import {
  buildReceiptWhatsAppText,
  buildWhatsAppReceiptUrl,
  loadPrinterSettings,
  type ReceiptStoreMeta,
} from '@/lib/merchant/printer';
import { isStep, runAction } from '@/lib/orders/actions';
import { nextAction, orderChip, sourceLabel, type Order } from '@/lib/orders/board';
import { fetchAllProducts } from '@/lib/products/fetch';
import { useLoad } from '@/lib/use-load';
import { useMerchantStore, useSay } from '../merchant-store';
import { PageHeader } from '../page-header';
import { CancelSheet } from './cancel-sheet';
import { ConfirmForm } from './confirm-form';
import { OrderLines } from './order-lines';
import { OrderMobileActionBar } from './order-mobile-action-bar';
import { OrderPaymentCard } from './order-payment-card';
import { OrderHistoryCard, OrderProgressStepper, pickupText } from './order-progress';
import { OrderReceiptDrawer } from './order-receipt-drawer';
import { AddOnOrdersCard, BuyerInfoCard, MessageFailedCard, WaitingBuyerCard } from './order-side-cards';
import { PaymentProofPanel } from './payment-proof-panel';

const BACK = '/pedagang/pesanan';

export function OrderDetail({ orderId }: { orderId: string }) {
  const say = useSay();
  const { store } = useMerchantStore();
  const params = { storeId: store.storeId, orderId };
  const loaded = useLoad((signal) => api.request('getMerchantOrder', { params, signal }), orderId);
  const storeProfile = useLoad((signal) => api.request('getStore', { params: { slug: store.slug }, signal }), store.slug);
  const storeMeta: ReceiptStoreMeta = {
    slug: store.slug,
    marketName: storeProfile.data?.marketName,
    stall: storeProfile.data?.stall,
  };
  const order = loaded.data;
  const canConfirm = store.permissions.includes('pesanan.konfirmasi_harga');
  /** The merchant chose to change a packaged order that could be accepted as it is. */
  const [adjusting, setAdjusting] = useState(false);
  // Not before the buyer has confirmed the number: the server refuses it, and the notice explains why.
  const confirming = !!order && order.status === 'baru' && order.phoneConfirmed && canConfirm && (!order.canAcceptDirectly || adjusting);
  const products = useLoad((signal) => fetchAllProducts(store.storeId, signal), confirming ? store.storeId : null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [cancelling, setCancelling] = useState(false);
  const [receiptOpen, setReceiptOpen] = useState(false);
  const [printError, setPrintError] = useState('');

  async function send(work: () => Promise<Order>, done: (result: Order) => string) {
    setSending(true);
    setError('');
    setNotice('');
    try {
      const result = await work();
      loaded.setData(result);
      setAdjusting(false);
      setCancelling(false);
      setNotice(done(result));
    } catch (failure) {
      setError(errorMessage(failure));
      setCancelling(false);
      // Someone else moved the order, or stock changed: show how it stands now.
      if (failure instanceof ApiError && failure.status === 409) loaded.reload();
    }
    setSending(false);
  }

  if (!order) {
    return (
      <main className="w-full pb-24 lg:pb-4">
        <PageHeader title="Pesanan" backHref={BACK} />
        {loaded.error
          ? <ErrorBlock error={loaded.error} onRetry={loaded.reload} retrying={loaded.loading} />
          : <StatusBlock kind="loading" title="Memuat pesanan…" />}
      </main>
    );
  }

  const chip = orderChip(order);
  const action = nextAction(order, store.permissions);
  const step = action && isStep(action.kind) ? { kind: action.kind, label: action.label } : null;
  const canCancel = store.permissions.includes('pesanan.batalkan') && canTransition(order.status, 'dibatalkan', 'pedagang');
  const isRunning = order.status !== 'selesai' && order.status !== 'dibatalkan';
  const waitingBuyerConfirm = !order.phoneConfirmed && order.status === 'baru';
  const canBlockNumber = store.permissions.includes('toko.blokir_nomor')
    && isRunning
    && Boolean(order.buyerPhone && order.buyerPhone !== '-');
  const outcome = (result: Order) => {
    if (result.status === 'dibatalkan') return 'Pesanan dibatalkan. Pembeli sudah dikabari.';
    if (result.status === 'konfirmasi_harga') return 'Tawaran pengganti dikirim. Tunggu jawaban pembeli.';
    return 'Total sudah dikirim ke pembeli.';
  };
  const withdrawn = (result: Order) => {
    if (result.status === 'konfirmasi_harga') return 'Tawaran ditarik. Masih menunggu jawaban pembeli untuk yang lain.';
    if (result.status === 'dibatalkan') return outcome(result);
    return 'Tawaran ditarik. Total sudah dikirim ke pembeli.';
  };
  const receiptWhatsAppUrl = () => buildWhatsAppReceiptUrl(
    order.buyerPhone,
    buildReceiptWhatsAppText(order, store.name, loadPrinterSettings(store.storeId).footerNote, storeMeta),
  );
  const runStep = () => step && send(() => runAction(store.storeId, order, step.kind), () => '');

  return (
    <main className="w-full pb-40 lg:pb-6">
      <NoticeBadge message={notice} onDismiss={() => setNotice('')} />

      <PageHeader
        title={order.buyerName}
        titleExtra={order.buyerPhone && order.buyerPhone !== '-' ? (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-2.5 py-0.5 text-xs font-bold tabular-nums text-foreground sm:text-sm">
            <Phone aria-hidden className="size-3.5 text-primary-strong" />
            {order.buyerPhone}
          </span>
        ) : undefined}
        backHref={BACK}
        subtitle={(
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
            <span className="inline-flex items-center rounded-xl border border-primary/20 bg-primary-soft px-3 py-1 text-base font-extrabold tracking-wider tabular-nums text-primary-strong sm:text-lg">
              {order.code}
            </span>
            <span className="text-xs text-muted-foreground sm:text-sm">
              Pesanan #{order.number} · via {sourceLabel(order.source)} · {pickupText(order)}
            </span>
          </div>
        )}
        action={(
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="icon"
              loading={loaded.loading}
              aria-label="Segarkan pesanan"
              title="Segarkan"
              onClick={() => loaded.reload()}
              className="border border-border bg-card text-foreground hover:bg-surface"
            >
              {!loaded.loading && <RefreshCw aria-hidden className="size-4 text-primary-strong" />}
            </Button>
            {order.source !== 'kasir' && (
              <Button
                asChild
                variant="ghost"
                className="gap-2 border border-border bg-card px-3.5 text-foreground hover:bg-surface whitespace-nowrap"
              >
                <a
                  href={`https://wa.me/${order.buyerPhone.replace(/\D/g, '')}`}
                  target="_blank"
                  rel="noreferrer"
                  aria-label="Chat WhatsApp pembeli"
                >
                  <MessageCircle aria-hidden className="size-4 text-success-strong" />
                  <span>Chat WhatsApp</span>
                </a>
              </Button>
            )}
          </div>
        )}
      />

      <div className="space-y-4">
        <FormError message={error} />

        {confirming ? (
          products.data ? (
            <ConfirmForm
              key={order.id}
              order={order}
              products={products.data}
              sending={sending}
              onCancel={canCancel ? () => setCancelling(true) : undefined}
              onSend={(body) => send(() => api.request('confirmPrice', { params, body }), outcome)}
            />
          ) : products.error ? (
            <ErrorBlock error={products.error} onRetry={products.reload} retrying={products.loading} />
          ) : (
            <StatusBlock kind="loading" title="Memuat harga hari ini…" />
          )
        ) : (
          <div className="space-y-5">
            <OrderProgressStepper order={order} />

            <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
              {/* Left: Order Items & History */}
              <div className="space-y-5 lg:col-span-7">
                <section aria-label={say("Daftar barang pesanan")} className="overflow-hidden rounded-2xl border bg-card shadow-card">
                  <div className="flex items-center justify-between gap-2 border-b bg-card px-5 py-4">
                    <h2 className="text-base font-extrabold">{say('Rincian Barang')} ({order.items.length})</h2>
                    <Badge tone={chip.tone}>{chip.label}</Badge>
                  </div>
                  <OrderLines
                    order={order}
                    sending={sending}
                    onWithdraw={canConfirm && order.status === 'konfirmasi_harga'
                      ? (line) => send(() => api.request('withdrawSubstitute', { params: { ...params, itemId: line.id } }), withdrawn)
                      : null}
                  />
                </section>

                <OrderHistoryCard order={order} />
              </div>

              {/* Right: Buyer & Payment Summary Cards */}
              <aside aria-label="Ringkasan dan tindakan pesanan" className="space-y-4 lg:sticky lg:top-6 lg:col-span-5">

                {order.messageStatus === 'gagal' && store.permissions.includes('pesanan.proses') && (
                  <MessageFailedCard
                    sending={sending}
                    onResend={() => void send(() => api.request('resendOrderMessage', { params }), () => 'Pesan dikirim ulang ke pembeli.')}
                  />
                )}

                {waitingBuyerConfirm && (
                  <WaitingBuyerCard canBlockNumber={canBlockNumber} storeId={store.storeId} phone={order.buyerPhone} />
                )}

                {(order.parent || order.addOns.length > 0) && <AddOnOrdersCard order={order} />}
                {order.paymentMethod === 'qris' && order.status === 'menunggu_bayar' && (
                  <PaymentProofPanel
                    order={order} storeId={store.storeId} sending={sending} onSend={send}
                    canAnswer={store.permissions.includes('pesanan.proses')}
                  />
                )}

                <OrderPaymentCard
                  order={order}
                  action={action}
                  step={step}
                  canConfirm={canConfirm}
                  canCancel={canCancel}
                  sending={sending}
                  onRunStep={runStep}
                  onAdjust={() => setAdjusting(true)}
                  onCancel={() => setCancelling(true)}
                  onOpenReceipt={() => {
                    setPrintError('');
                    setReceiptOpen(true);
                  }}
                  receiptWhatsAppUrl={receiptWhatsAppUrl}
                />

                <BuyerInfoCard order={order} storeId={store.storeId} showBlockNumber={canBlockNumber && !waitingBuyerConfirm} />
              </aside>
            </div>
          </div>
        )}
      </div>

      <OrderReceiptDrawer
        open={receiptOpen}
        order={order}
        storeId={store.storeId}
        storeName={store.name}
        storeMeta={storeMeta}
        printError={printError}
        receiptWhatsAppUrl={receiptWhatsAppUrl}
        onOpenChange={setReceiptOpen}
        onNotice={setNotice}
        onPrintError={setPrintError}
      />

      <CancelSheet open={cancelling} buyerName={order.buyerName} sending={sending} onClose={() => setCancelling(false)}
        canNoShow={order.status !== 'baru' && order.status !== 'konfirmasi_harga'}
        onCancel={(reason, noShow) => send(() => api.request('cancelMerchantOrder', { params, body: { reason, noShow } }),
          () => 'Pesanan dibatalkan. Pembeli sudah dikabari.')} />
      {!confirming && (action?.kind === 'serahkan' || step) && (
        <OrderMobileActionBar order={order} action={action} step={step} sending={sending} onRunStep={runStep} />
      )}
    </main>
  );
}
