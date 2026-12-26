'use client';

import {
  formatQuantity,
  formatRupiah,
  sumRupiah,
  type Quantity,
} from '@bakulanku/shared';
import { ArrowLeft, Check, CircleCheck, MessageCircle, Minus, Plus, Store, Trash2 } from 'lucide-react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { FormError } from '@/components/form-error';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { PreviewDrawer } from '@/components/ui/preview-drawer';
import { TextAreaField } from '@/components/ui/text-area-field';
import { PhoneField, TextField } from '@/components/ui/text-field';
import { api, errorMessage, newIdempotencyKey, type ResponseOf } from '@/lib/api';
import type { CartSummary, HydratedCartLine } from '@/lib/buyer/cart';
import { buildOrderStatusHref } from '@/lib/buyer/order-status';
import {
  buildCreateOrderBody,
  EMPTY_FORM,
  formatUnitContent,
  PICKUP_CHOICES,
  previewDeliveryFee,
  validateCheckout,
  type CheckoutErrors,
  type CheckoutFormValues,
  type PublicStore,
} from '@/lib/buyer/catalog';
import { stepQuantity } from '@/lib/quantity-step';
import { wordsFor } from '@/lib/terms';
import { useHydrated } from '@/lib/use-hydrated';
import { cn } from '@/lib/utils';

const LocationPickerMap = dynamic(
  () => import('@/components/profile/location-picker-map').then((m) => m.LocationPickerMap),
  { ssr: false, loading: () => <div className="h-64 w-full rounded-xl border bg-surface sm:h-72" /> },
);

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

const stepButtonClass =
  'inline-flex size-12 shrink-0 cursor-pointer items-center justify-center rounded-lg text-primary-strong transition-colors hover:bg-primary-soft focus-visible:outline-2 focus-visible:outline-ring';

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
        <div className="flex flex-col gap-4">
          {addTo && (
            <div className="rounded-xl border border-primary/25 bg-primary-soft/60 p-3.5 text-xs leading-relaxed text-foreground">
              <p className="font-extrabold text-primary-strong">Tambahan untuk pesanan {addTo.code}</p>
              <p className="mt-0.5 text-muted-foreground">
                {say('Barang di keranjang ini dikirim sebagai pesanan tambahan dengan nomor dan data pemesan yang sama.')}
              </p>
            </div>
          )}
          {lines.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              {say('Keranjang masih kosong. Pilih barang dari daftar toko dulu.')}
            </p>
          ) : (
            <>
              {summary.unavailableCount > 0 && (
                <div role="alert" className="rounded-xl bg-primary-soft p-3 text-xs font-semibold text-primary-strong">
                  {say(`Ada ${summary.unavailableCount} barang yang sedang habis atau tidak lagi dijual. Hapus dulu supaya bisa lanjut pesan.`)}
                </div>
              )}

              <ul className="divide-y rounded-2xl border bg-card">
                {lines.map((line) => {
                  const stepSize: Quantity = line.weighed ? '0.25' : '1';
                  const contentText = formatUnitContent(line.unitContent, line.baseUnitName);
                  return (
                    <li key={`${line.productId}:${line.unitId}`} className="p-4">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-extrabold leading-snug text-foreground">{line.productName}</p>
                          <p className="mt-0.5 text-xs text-muted-foreground">
                            {line.unitName}
                            {contentText ? ` · ${contentText}` : ''}
                            {line.appliedUnitPrice !== null && ` · ${formatRupiah(line.appliedUnitPrice)}`}
                          </p>
                          {line.wholesaleApplied && (
                            <Badge tone="success" className="mt-1.5">Harga grosir</Badge>
                          )}
                          {!line.available && (
                            <Badge tone="warning" className="mt-1.5">
                              {line.unavailableReason === 'habis' ? 'Sedang habis' : 'Tidak lagi dijual'}
                            </Badge>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            idempotencyKeyRef.current = null;
                            onRemove(line.productId, line.unitId);
                          }}
                          aria-label={`Hapus ${line.productName}`}
                          className="-mt-1 -mr-1 inline-flex size-12 shrink-0 cursor-pointer items-center justify-center rounded-xl text-muted-foreground transition-colors hover:bg-surface hover:text-destructive focus-visible:outline-2 focus-visible:outline-ring"
                        >
                          <Trash2 aria-hidden className="size-4" />
                        </button>
                      </div>

                      {line.available && (
                        <>
                          <div className="mt-3 flex items-center justify-between gap-2">
                            <div className="inline-flex items-center rounded-xl border border-border bg-surface/60 p-0.5">
                              <button
                                type="button"
                                className={stepButtonClass}
                                aria-label={`Kurangi ${line.productName}`}
                                onClick={() => {
                                  idempotencyKeyRef.current = null;
                                  onSetQuantity(
                                    line.productId,
                                    line.unitId,
                                    stepQuantity(line.quantity, 'down', { step: stepSize, min: '0', max: '9999' }),
                                  );
                                }}
                              >
                                <Minus aria-hidden className="size-4" />
                              </button>
                              <span className="min-w-14 px-2 text-center text-sm font-extrabold tabular-nums">
                                {formatQuantity(line.quantity, line.unitName)}
                              </span>
                              <button
                                type="button"
                                className={stepButtonClass}
                                aria-label={`Tambah ${line.productName}`}
                                onClick={() => {
                                  idempotencyKeyRef.current = null;
                                  onSetQuantity(
                                    line.productId,
                                    line.unitId,
                                    stepQuantity(line.quantity, 'up', { step: stepSize, min: '0', max: '9999' }),
                                  );
                                }}
                              >
                                <Plus aria-hidden className="size-4" />
                              </button>
                            </div>
                            <span className="text-sm font-extrabold tabular-nums text-foreground">
                              {formatRupiah(line.subtotal)}
                            </span>
                          </div>

                          <label className="mt-3 flex cursor-pointer items-center justify-between gap-3 border-t pt-2.5 text-xs">
                            <span className="text-muted-foreground">
                              <strong className="block font-semibold text-foreground">Boleh diganti merek lain</strong>
                              Jika habis, pedagang boleh tawarkan pengganti.
                            </span>
                            <span className="relative inline-flex size-12 shrink-0 items-center justify-center">
                              <input
                                type="checkbox"
                                checked={line.allowSubstitute}
                                onChange={(event) => {
                                  idempotencyKeyRef.current = null;
                                  onToggleSubstitute(line.productId, line.unitId, event.target.checked);
                                }}
                                className="peer absolute inset-0 size-full cursor-pointer opacity-0"
                              />
                              <span
                                aria-hidden
                                className={cn(
                                  'inline-flex size-5 items-center justify-center rounded border transition-colors peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ring',
                                  line.allowSubstitute
                                    ? 'border-primary bg-primary text-primary-foreground'
                                    : 'border-muted-foreground bg-card',
                                )}
                              >
                                {line.allowSubstitute && <Check className="size-3.5" />}
                              </span>
                            </span>
                          </label>
                        </>
                      )}
                    </li>
                  );
                })}
              </ul>

              <div className="flex items-start gap-3 rounded-xl bg-surface/70 p-3.5 text-xs leading-relaxed text-muted-foreground">
                <Store aria-hidden className="mt-0.5 size-4 shrink-0 text-primary-strong" />
                <div>
                  <p className="font-bold text-foreground">
                    {addTo
                      ? 'Dikirim langsung sebagai pesanan tambahan'
                      : store.acceptsPrepay
                        ? 'Ambil di lapak, bayar saat ambil atau di muka'
                        : 'Ambil di lapak, bayar saat ambil'}
                  </p>
                  <p className="mt-0.5">
                    {addTo
                      ? 'Tidak perlu mengisi nama atau nomor WhatsApp lagi. Pesanan tambahan mendapat kode sendiri.'
                      : summary.hasWeighedItems
                        ? 'Harga akhir menyesuaikan berat timbangan dan konfirmasi pedagang. Cara bayar dipilih di langkah berikutnya.'
                        : 'Harga tetap, menunggu konfirmasi stok dari pedagang. Cara bayar dipilih di langkah berikutnya.'}
                  </p>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {step === 'checkout' && (
        <form id="buyer-checkout-form" noValidate onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div className="flex items-center justify-between gap-2 rounded-xl border bg-surface/60 px-4 py-3 text-sm">
            <span className="font-semibold text-muted-foreground">
              {say(`${summary.lineCount} barang`)} · {effectivePaymentMethod === 'qris' ? 'Bayar di muka' : 'Bayar saat ambil'}
            </span>
            <span className="text-base font-extrabold tabular-nums text-primary-strong">
              {formatRupiah(checkoutTotal)}
            </span>
          </div>

          {errors.cart && (
            <p role="alert" className="rounded-xl bg-primary-soft p-3 text-xs font-semibold text-primary-strong">
              {errors.cart}
            </p>
          )}

          <TextField
            subtle
            label="Nama Anda"
            autoComplete="name"
            placeholder="Contoh: Bu Rina"
            value={form.buyerName}
            onChange={(event) => updateForm('buyerName', event.target.value)}
            error={errors.buyerName}
          />

          <PhoneField
            subtle
            hint="Untuk kirim status pesanan dan kode ambil"
            value={form.buyerPhone}
            onChange={(event) => updateForm('buyerPhone', event.target.value)}
            error={errors.buyerPhone}
          />

          <fieldset className="flex flex-col gap-2">
            <legend className="text-sm font-bold text-foreground">Kapan mau diambil?</legend>
            <div className="grid grid-cols-2 gap-2.5">
              {PICKUP_CHOICES.map(({ value, label }) => {
                const selected = form.pickupChoice === value;
                return (
                  <label
                    key={value}
                    className={cn(
                      'relative flex min-h-13 cursor-pointer items-center justify-center rounded-xl border px-3 py-2 text-sm transition-colors',
                      'has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring',
                      selected
                        ? 'border-primary bg-primary-soft/80 font-bold text-primary-strong'
                        : 'border-border bg-surface/60 font-semibold text-foreground hover:bg-surface',
                    )}
                  >
                    <span>{label}</span>
                    <input
                      type="radio"
                      name="pickup-choice"
                      value={value}
                      checked={selected}
                      onChange={() => updateForm('pickupChoice', value)}
                      className="absolute inset-0 cursor-pointer appearance-none rounded-xl opacity-0"
                    />
                  </label>
                );
              })}
            </div>
            {form.pickupChoice !== 'jam' && errors.pickupTime && (
              <FormError message={errors.pickupTime} />
            )}
          </fieldset>

          {form.pickupChoice === 'jam' && (
            <TextField
              subtle
              type="time"
              label="Jam ambil hari ini"
              value={form.pickupTime}
              onChange={(event) => updateForm('pickupTime', event.target.value)}
              error={errors.pickupTime}
            />
          )}

          {store.delivery.enabled && (
            <fieldset className="space-y-2">
              <legend className="text-sm font-semibold">Cara terima pesanan</legend>
              {(
                [
                  ['ambil_sendiri', 'Ambil di lapak', 'Datang langsung ke lapak.'],
                  [
                    'kirim',
                    'Kirim ke lokasi',
                    `${store.delivery.radiusKm ? `Diantar kurir toko (maks. ${store.delivery.radiusKm} km).` : 'Diantar kurir toko.'}${
                      store.acceptsPrepay ? '' : ' Toko ini belum menerima bayar di muka, jadi pesanan kirim belum bisa dibuat. Silakan ambil di lapak.'
                    }`,
                  ],
                ] as const
              ).map(([value, label, hint]) => (
                <label
                  key={value}
                  className="relative flex min-h-14 cursor-pointer items-start gap-3 rounded-xl border p-3 has-[:checked]:border-primary has-[:checked]:bg-primary-soft"
                >
                  <input
                    type="radio"
                    name="deliveryMethod"
                    className="absolute inset-0 size-full cursor-pointer opacity-0"
                    checked={form.delivery.method === value}
                    onChange={() => updateForm('delivery', { ...form.delivery, method: value })}
                  />
                  <span className="text-sm">
                    <strong className="block">{label}</strong>
                    <span className="text-muted-foreground">{hint}</span>
                  </span>
                </label>
              ))}
            </fieldset>
          )}

          {isDelivery && (
            <div className="space-y-3 rounded-2xl border bg-surface/50 p-3.5">
              <p className="text-xs leading-relaxed text-muted-foreground">
                {store.acceptsPrepay
                  ? 'Pembeli baru untuk pesanan kirim wajib bayar di muka.'
                  : 'Toko ini belum menerima bayar di muka, jadi pesanan kirim hanya bisa dibuat oleh pelanggan yang sudah beberapa kali selesai belanja di sini. Bila belum, silakan ambil di lapak.'}
              </p>
              <div className="space-y-1.5">
                <p className="text-sm font-semibold text-foreground">Tandai lokasi kirim di peta</p>
                <div className="overflow-hidden rounded-xl border">
                  <LocationPickerMap
                    latitude={form.delivery.latitude}
                    longitude={form.delivery.longitude}
                    onChange={(lat, lng) =>
                      updateForm('delivery', { ...form.delivery, latitude: lat, longitude: lng })
                    }
                  />
                </div>
              </div>
              <p
                className={cn(
                  'text-xs font-semibold',
                  outOfRange ? 'text-destructive' : 'text-primary-strong',
                )}
              >
                {!deliveryPreview.ok
                  ? deliveryPreview.reason === 'di_luar_jangkauan'
                    ? 'Di luar jangkauan pengiriman toko ini'
                    : 'Tandai titik kirim di peta untuk melihat ongkir.'
                  : deliveryPreview.fee === 0
                    ? 'Ongkir gratis'
                    : `Ongkir ${formatRupiah(deliveryPreview.fee)}`}
              </p>
              <TextField
                subtle
                label="Alamat atau patokan kirim"
                placeholder="Contoh: Jl. Mawar no. 12, depan mushola"
                value={form.delivery.address}
                onChange={(event) =>
                  updateForm('delivery', { ...form.delivery, address: event.target.value })
                }
                error={errors.deliveryAddress}
              />
              {errors.delivery && <FormError message={errors.delivery} />}
            </div>
          )}

          <fieldset className="space-y-2">
            <legend className="text-sm font-semibold">Cara bayar</legend>
            {paymentChoices.map(([value, title, hint]) => (
              <label key={value} className="relative flex min-h-14 cursor-pointer items-start gap-3 rounded-xl border p-3 has-[:checked]:border-primary has-[:checked]:bg-primary-soft">
                <input
                  type="radio" name="paymentMethod" className="absolute inset-0 size-full cursor-pointer opacity-0" checked={effectivePaymentMethod === value}
                  onChange={() => updateForm('paymentMethod', value)}
                />
                <span className="text-sm"><strong className="block">{title}</strong><span className="text-muted-foreground">{hint}</span></span>
              </label>
            ))}
          </fieldset>

          <TextAreaField
            label="Catatan untuk pedagang"
            hint="Boleh dikosongkan. Contoh: cabai yang pedas, bungkus pisah."
            value={form.note}
            onChange={(event) => updateForm('note', event.target.value)}
            error={errors.note}
          />

          <FormError message={submitError ? errorMessage(submitError) : undefined} />
        </form>
      )}

      {step === 'done' && createdOrder && (
        <div className="space-y-4">
          <div className="flex items-start gap-3 rounded-2xl border border-success/25 bg-success-soft/70 p-4">
            <CircleCheck aria-hidden className="mt-0.5 size-5 shrink-0 text-success-strong" />
            <div>
              <p className="text-sm font-extrabold text-success-strong">
                Pesanan {createdOrder.order.code} berhasil dikirim
              </p>
              <p className="mt-0.5 text-xs leading-relaxed text-foreground/85">
                {!createdOrder.order.phoneConfirmed
                  ? 'Satu langkah lagi sebelum pesanan diproses pedagang.'
                  : createdOrder.order.status === 'menunggu_bayar'
                  ? 'Pesanan diterima. Bayar lewat QRIS atau transfer ke pedagang, lalu kirim bukti bayar di halaman pesanan (link dikirim ke WhatsApp Anda).'
                  : createdOrder.order.status === 'bayar_saat_ambil'
                    ? say('Pesanan langsung diterima. Pedagang akan segera menyiapkan barang Anda.')
                    : createdOrder.order.paymentMethod === 'qris'
                      ? 'Pesanan masuk ke pedagang untuk dicek harga akhirnya. Setelah itu Anda bayar dan kirim bukti bayar di halaman pesanan.'
                      : 'Pesanan masuk ke pedagang untuk dicek ketersediaan dan harga akhirnya.'}
              </p>
            </div>
          </div>

          {!createdOrder.order.phoneConfirmed && (
            <div className="flex items-start gap-3 rounded-2xl border border-primary/35 bg-primary-soft/60 p-4">
              <MessageCircle aria-hidden className="mt-0.5 size-5 shrink-0 text-primary-strong" />
              <div className="text-xs leading-relaxed text-foreground">
                <p className="text-sm font-extrabold text-primary-strong">Satu langkah lagi: konfirmasi nomor Anda</p>
                <p className="mt-1">
                  Buka WhatsApp Anda, lalu buka link pesanan dan tekan <strong>&quot;Ya, ini pesanan saya&quot;</strong>. Tanpa itu pesanan batal sendiri dalam 60 menit.
                </p>
              </div>
            </div>
          )}

          <dl className="divide-y rounded-2xl border bg-card px-4">
            <div className="flex items-center justify-between gap-3 py-3">
              <dt className="text-sm text-muted-foreground">Kode pesanan</dt>
              <dd className="text-sm font-extrabold tabular-nums">{createdOrder.order.code}</dd>
            </div>
            <div className="flex items-center justify-between gap-3 py-3">
              <dt className="text-sm text-muted-foreground">Toko</dt>
              <dd className="text-sm font-bold">{store.name}</dd>
            </div>
            <div className="flex items-center justify-between gap-3 py-3">
              <dt className="text-sm text-muted-foreground">Pembayaran</dt>
              <dd className="text-sm font-semibold">
                {createdOrder.order.paymentMethod === 'qris' ? 'Bayar di muka (QRIS atau transfer)' : 'Bayar saat ambil (Tunai / QRIS)'}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-3 py-3">
              <dt className="text-sm font-semibold text-foreground">
                {createdOrder.order.finalTotal !== null ? 'Total final' : 'Perkiraan total'}
              </dt>
              <dd className="text-lg font-extrabold tabular-nums text-primary-strong">
                {formatRupiah(createdOrder.order.finalTotal ?? createdOrder.order.estimatedTotal)}
              </dd>
            </div>
          </dl>

          <p className="rounded-xl bg-surface/70 px-3.5 py-2.5 text-xs leading-relaxed text-muted-foreground">
            Kabar selanjutnya dan kode ambil akan dikirim ke nomor WhatsApp yang Anda daftarkan.
          </p>
        </div>
      )}
    </PreviewDrawer>
  );
}
