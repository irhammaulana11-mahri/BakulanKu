'use client';

import { sumRupiah, formatRupiah, type Quantity } from '@bakulanku/shared';
import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { FormError } from '@/components/form-error';
import { Button } from '@/components/ui/button';
import { PreviewDrawer } from '@/components/ui/preview-drawer';
import { api, errorMessage, newIdempotencyKey, type ResponseOf } from '@/lib/api';
import type { CartSummary, HydratedCartLine } from '@/lib/buyer/cart';
import { buildOrderStatusHref } from '@/lib/buyer/order-status';
import {
  buildCreateOrderBody,
  EMPTY_FORM,
  previewDeliveryFee,
  validateCheckout,
  type CheckoutErrors,
  type CheckoutFormValues,
  type PublicStore,
} from '@/lib/buyer/catalog';
import { wordsFor } from '@/lib/terms';
import { useHydrated } from '@/lib/use-hydrated';
import { CartSheetCartStep } from './cart-sheet-cart-step';
import { CartSheetCheckoutForm } from './cart-sheet-checkout-form';
import { CartSheetDoneStep } from './cart-sheet-done-step';

type SheetStep = 'cart' | 'checkout' | 'done';

interface CartSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  store: PublicStore;
  lines: readonly HydratedCartLine[];
  summary: CartSummary;
  onSetQuantity: (productId: string, unitId: string, quantity: Quantity) => void;
  onRemove: (productId: string, unitId: string) => void;
  onToggleSubstitute: (productId: string, unitId: string, allow: boolean) => void;
  onOrderCreated: () => void;
  /** Goods for an order the buyer already placed: the cart is sent as an add-on, no form to fill. */
  addTo?: { orderId: string; token: string; code: string } | null;
}

export function CartSheet({
  open,
  onOpenChange,
  store,
  lines,
  summary,
  onSetQuantity,
  onRemove,
  onToggleSubstitute,
  onOrderCreated,
  addTo,
}: CartSheetProps) {
  const say = wordsFor(store.goodsCategory);
  const hydrated = useHydrated();
  const [step, setStep] = useState<SheetStep>('cart');
  const [form, setForm] = useState<CheckoutFormValues>(EMPTY_FORM);
  const [errors, setErrors] = useState<CheckoutErrors>({});
  const [submitError, setSubmitError] = useState<unknown>(null);
  const [submitting, setSubmitting] = useState(false);
  const [createdOrder, setCreatedOrder] = useState<ResponseOf<'createOrder'> | null>(null);

  // Kept stable across retries of the exact same checkout so weak signals never create duplicate orders.
  const idempotencyKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (!store.acceptsPrepay && form.paymentMethod === 'qris') {
      setForm((prev) => (prev.paymentMethod === 'qris' ? { ...prev, paymentMethod: 'bayar_saat_ambil' } : prev));
    }
  }, [store.acceptsPrepay, form.paymentMethod]);

  useEffect(() => {
    if (!open && step === 'done') {
      setStep('cart');
      setCreatedOrder(null);
      setSubmitError(null);
      setErrors({});
    }
  }, [open, step]);

  function updateForm<K extends keyof CheckoutFormValues>(key: K, value: CheckoutFormValues[K]) {
    idempotencyKeyRef.current = null;
    setForm((prev) => ({ ...prev, [key]: value }));
    setErrors((prev) => {
      const next = { ...prev };
      if (key === 'buyerName') delete next.buyerName;
      if (key === 'buyerPhone') delete next.buyerPhone;
      if (key === 'pickupChoice' || key === 'pickupTime') delete next.pickupTime;
      if (key === 'note') delete next.note;
      if (key === 'delivery') delete next.delivery;
      return next;
    });
    setSubmitError(null);
  }

  function handleClose(nextOpen: boolean) {
    if (!nextOpen && submitting) return;
    onOpenChange(nextOpen);
  }

  async function sendAddOn() {
    if (!addTo) return;
    setSubmitError(null);
    setSubmitting(true);
    try {
      const result = await api.request('addOnOrder', {
        params: { orderId: addTo.orderId }, orderToken: addTo.token,
        body: { items: buildCreateOrderBody({ ...EMPTY_FORM, buyerName: 'x', buyerPhone: '0' }, lines).items },
      });
      setCreatedOrder(result);
      setStep('done');
      onOrderCreated();
    } catch (error) {
      setSubmitError(error);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const submittedForm: CheckoutFormValues = {
      ...form,
      paymentMethod: store.acceptsPrepay ? form.paymentMethod : 'bayar_saat_ambil',
      delivery: store.delivery.enabled ? form.delivery : EMPTY_FORM.delivery,
    };
    const checked = validateCheckout(submittedForm, lines, store);
    if (Object.keys(checked).length > 0) {
      setErrors(checked);
      return;
    }

    setErrors({});
    setSubmitError(null);
    setSubmitting(true);
    const idempotencyKey = (idempotencyKeyRef.current ??= newIdempotencyKey());
    try {
      const body = buildCreateOrderBody(submittedForm, lines);
      const result = await api.request('createOrder', {
        params: { slug: store.slug },
        body,
        idempotencyKey,
      });
      idempotencyKeyRef.current = null;
      setCreatedOrder(result);
      setForm(EMPTY_FORM);
      setStep('done');
      onOrderCreated();
    } catch (error) {
      setSubmitError(error);
    } finally {
      setSubmitting(false);
    }
  }

  const title =
    step === 'cart' ? 'Keranjang belanja' : step === 'checkout' ? 'Data pemesan' : 'Pesanan terkirim';
  const subtitle =
    step === 'cart'
      ? addTo
        ? `Tambahan untuk pesanan ${addTo.code} · ${store.name}`
        : `${store.name} · Pengambilan di lapak`
      : step === 'checkout'
        ? 'Tanpa perlu buat akun. Status pesanan dikirim ke WhatsApp Anda.'
        : undefined;

  const canCheckout = store.isAcceptingOrders && lines.length > 0 && summary.unavailableCount === 0;
  const deliveryPoint =
    form.delivery.latitude !== null && form.delivery.longitude !== null
      ? { latitude: form.delivery.latitude, longitude: form.delivery.longitude }
      : null;
  const deliveryPreview = previewDeliveryFee(store, deliveryPoint);
  const isDelivery = store.delivery.enabled && form.delivery.method === 'kirim';
  const outOfRange = isDelivery && !deliveryPreview.ok && deliveryPreview.reason === 'di_luar_jangkauan';
  const checkoutTotal =
    isDelivery && deliveryPreview.ok
      ? sumRupiah([summary.estimatedTotal, deliveryPreview.fee])
      : summary.estimatedTotal;
  const effectivePaymentMethod: CheckoutFormValues['paymentMethod'] =
    store.acceptsPrepay ? form.paymentMethod : 'bayar_saat_ambil';
  const paymentChoices = store.acceptsPrepay
    ? ([
        ['bayar_saat_ambil', 'Bayar saat ambil', 'Tunai atau QRIS di lapak.'],
        ['qris', 'Bayar di muka', 'QRIS atau transfer ke pedagang, lalu kirim bukti bayar.'],
      ] as const)
    : ([
        ['bayar_saat_ambil', 'Bayar saat ambil', 'Tunai atau QRIS di lapak.'],
      ] as const);

  return (
    <PreviewDrawer
      open={open}
      onOpenChange={handleClose}
      title={title}
      subtitle={subtitle}
      footer={
        step === 'cart' ? (
          <div className="w-full space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-semibold text-muted-foreground">
                {summary.hasWeighedItems ? 'Perkiraan total' : 'Total belanja'}
              </span>
              <span className="text-lg font-extrabold tabular-nums text-primary-strong">
                {formatRupiah(summary.estimatedTotal)}
              </span>
            </div>
            {submitError ? <FormError message={errorMessage(submitError)} /> : null}
            <Button
              type="button"
              size="lg"
              className="w-full"
              loading={submitting}
              disabled={!canCheckout}
              onClick={() => {
                if (addTo) { void sendAddOn(); return; }
                idempotencyKeyRef.current = null;
                setSubmitError(null);
                setErrors({});
                setStep('checkout');
              }}
            >
              {addTo ? `Tambahkan ke pesanan ${addTo.code}` : 'Lanjut isi data pemesan'}
            </Button>
          </div>
        ) : step === 'checkout' ? (
          <div className="grid w-full grid-cols-2 gap-2.5">
            <Button
              type="button"
              variant="ghost"
              disabled={submitting}
              onClick={() => setStep('cart')}
              className="gap-1.5 border border-border bg-card text-foreground hover:bg-surface"
            >
              <ArrowLeft aria-hidden className="size-4" />
              Kembali
            </Button>
            <Button
              type="submit"
              form="buyer-checkout-form"
              loading={submitting}
              disabled={!hydrated || !canCheckout || outOfRange}
            >
              Kirim pesanan
            </Button>
          </div>
        ) : (
          <div className="grid w-full grid-cols-1 gap-2.5 sm:grid-cols-2">
            <Button
              type="button"
              variant="ghost"
              onClick={() => handleClose(false)}
              className="border border-border bg-card text-foreground hover:bg-surface"
            >
              Kembali ke toko
            </Button>
            {createdOrder && (
              <Button asChild>
                <Link href={buildOrderStatusHref(createdOrder.order.id, createdOrder.trackingToken)}>
                  Lihat status pesanan
                </Link>
              </Button>
            )}
          </div>
        )
      }
    >
      {step === 'cart' && (
        <CartSheetCartStep
          store={store}
          lines={lines}
          summary={summary}
          addTo={addTo}
          say={say}
          onSetQuantity={(productId, unitId, quantity) => {
            idempotencyKeyRef.current = null;
            onSetQuantity(productId, unitId, quantity);
          }}
          onRemove={(productId, unitId) => {
            idempotencyKeyRef.current = null;
            onRemove(productId, unitId);
          }}
          onToggleSubstitute={(productId, unitId, allow) => {
            idempotencyKeyRef.current = null;
            onToggleSubstitute(productId, unitId, allow);
          }}
        />
      )}

      {step === 'checkout' && (
        <CartSheetCheckoutForm
          store={store}
          form={form}
          errors={errors}
          lineCount={summary.lineCount}
          effectivePaymentMethod={effectivePaymentMethod}
          checkoutTotal={checkoutTotal}
          isDelivery={isDelivery}
          outOfRange={outOfRange}
          deliveryPreview={deliveryPreview}
          paymentChoices={paymentChoices}
          submitError={submitError}
          say={say}
          updateForm={updateForm}
          onSubmit={handleSubmit}
        />
      )}

      {step === 'done' && createdOrder && <CartSheetDoneStep createdOrder={createdOrder} store={store} say={say} />}
    </PreviewDrawer>
  );
}
