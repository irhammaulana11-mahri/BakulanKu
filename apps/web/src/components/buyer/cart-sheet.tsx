'use client';

import {
  formatQuantity,
  formatRupiah,
  type Quantity,
} from '@bakulanku/shared';
import { ArrowLeft, CircleCheck, Minus, Plus, Store, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { FormError } from '@/components/form-error';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ChoiceChips, SwitchField } from '@/components/ui/form-controls';
import { RupiahAmount } from '@/components/ui/rupiah-amount';
import { Sheet } from '@/components/ui/sheet';
import { TextAreaField } from '@/components/ui/text-area-field';
import { PhoneField, TextField } from '@/components/ui/text-field';
import { api, errorMessage, newIdempotencyKey, type ResponseOf } from '@/lib/api';
import type { CartSummary, HydratedCartLine } from '@/lib/buyer/cart';
import { buildOrderStatusHref } from '@/lib/buyer/order-status';
import {
  buildCreateOrderBody,
  formatUnitContent,
  PICKUP_CHOICES,
  validateCheckout,
  type CheckoutErrors,
  type CheckoutFormValues,
  type PublicStore,
} from '@/lib/buyer/catalog';
import { stepQuantity } from '@/lib/quantity-step';
import { useHydrated } from '@/lib/use-hydrated';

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
}

const EMPTY_FORM: CheckoutFormValues = {
  buyerName: '',
  buyerPhone: '',
  pickupChoice: 'secepatnya',
  pickupTime: '',
  note: '',
};

const stepButtonClass =
  'inline-flex size-12 shrink-0 items-center justify-center rounded-lg border-2 border-muted-foreground bg-card text-foreground hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';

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
}: CartSheetProps) {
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
      return next;
    });
    setSubmitError(null);
  }

  function handleClose(nextOpen: boolean) {
    if (!nextOpen && submitting) return;
    onOpenChange(nextOpen);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const checked = validateCheckout(form, lines);
    if (Object.keys(checked).length > 0) {
      setErrors(checked);
      return;
    }

    setErrors({});
    setSubmitError(null);
    setSubmitting(true);
    const idempotencyKey = (idempotencyKeyRef.current ??= newIdempotencyKey());
    try {
      const body = buildCreateOrderBody(form, lines);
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
  const description =
    step === 'cart'
      ? `${store.name} · Bayar saat ambil di lapak`
      : step === 'checkout'
        ? 'Tanpa perlu buat akun. Status pesanan dikirim ke WhatsApp Anda.'
        : undefined;

  const canCheckout = store.isAcceptingOrders && lines.length > 0 && summary.unavailableCount === 0;

  return (
    <Sheet
      open={open}
      onOpenChange={handleClose}
      title={title}
      description={description}
      footer={
        step === 'cart' ? (
          <>
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-semibold text-muted-foreground">
                {summary.hasWeighedItems ? 'Perkiraan total' : 'Total belanja'}
              </span>
              <RupiahAmount amount={summary.estimatedTotal} size="md" />
            </div>
            <Button
              type="button"
              size="lg"
              className="w-full"
              disabled={!canCheckout}
              onClick={() => {
                idempotencyKeyRef.current = null;
                setSubmitError(null);
                setErrors({});
                setStep('checkout');
              }}
            >
              Lanjut isi data pemesan
            </Button>
          </>
        ) : step === 'checkout' ? (
          <Button
            type="submit"
            form="buyer-checkout-form"
            size="lg"
            className="w-full"
            loading={submitting}
            disabled={!hydrated || !canCheckout}
          >
            Kirim pesanan
          </Button>
        ) : (
          <>
            {createdOrder && (
              <Button asChild size="lg" className="w-full">
                <Link href={buildOrderStatusHref(createdOrder.order.id, createdOrder.trackingToken)}>
                  Lihat status pesanan
                </Link>
              </Button>
            )}
            <Button type="button" variant="outline" size="lg" className="w-full" onClick={() => handleClose(false)}>
              Kembali ke toko
            </Button>
          </>
        )
      }
    >
      {step === 'cart' && (
        <div className="flex flex-col gap-4">
          {lines.length === 0 ? (
            <p className="py-6 text-center text-base text-muted-foreground">
              Keranjang masih kosong. Pilih barang dari daftar toko dulu.
            </p>
          ) : (
            <>
              {summary.unavailableCount > 0 && (
                <div role="alert" className="rounded-lg bg-primary-soft p-3 text-sm font-semibold text-primary-strong">
                  Ada {summary.unavailableCount} barang yang sedang habis atau tidak lagi dijual. Hapus dulu supaya bisa lanjut pesan.
                </div>
              )}

              <ul className="flex flex-col gap-3">
                {lines.map((line) => {
                  const stepSize: Quantity = line.weighed ? '0.25' : '1';
                  const contentText = formatUnitContent(line.unitContent, line.baseUnitName);
                  return (
                    <li key={`${line.productId}:${line.unitId}`} className="rounded-lg border bg-surface p-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <p className="font-bold leading-snug">{line.productName}</p>
                          <p className="text-sm text-muted-foreground">
                            {line.unitName}
                            {contentText ? ` · ${contentText}` : ''}
                            {line.appliedUnitPrice !== null && ` · ${formatRupiah(line.appliedUnitPrice)}`}
                          </p>
                          {line.wholesaleApplied && (
                            <Badge tone="success" className="mt-1">Harga grosir</Badge>
                          )}
                          {!line.available && (
                            <Badge tone="warning" className="mt-1">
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
                          className="-mt-1 -mr-1 inline-flex size-12 shrink-0 items-center justify-center rounded-lg text-primary-strong hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
                        >
                          <Trash2 aria-hidden className="size-5" />
                        </button>
                      </div>

                      {line.available && (
                        <>
                          <div className="mt-3 flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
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
                                <Minus aria-hidden className="size-5" />
                              </button>
                              <span className="min-w-16 text-center text-base font-extrabold tabular-nums">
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
                                <Plus aria-hidden className="size-5" />
                              </button>
                            </div>
                            <span className="text-base font-extrabold tabular-nums text-foreground">
                              {formatRupiah(line.subtotal)}
                            </span>
                          </div>

                          <SwitchField
                            className="mt-3"
                            label="Boleh diganti merek lain"
                            description="Jika habis, pedagang boleh tawarkan pengganti untuk Anda setujui."
                            checked={line.allowSubstitute}
                            onChange={(checked) => {
                              idempotencyKeyRef.current = null;
                              onToggleSubstitute(line.productId, line.unitId, checked);
                            }}
                          />
                        </>
                      )}
                    </li>
                  );
                })}
              </ul>

              <div className="flex items-start gap-3 rounded-lg border bg-card p-3">
                <Store aria-hidden className="mt-0.5 size-5 shrink-0 text-primary-strong" />
                <div className="text-sm">
                  <p className="font-bold text-foreground">Bayar saat ambil di lapak</p>
                  <p className="mt-0.5 text-muted-foreground">
                    {summary.hasWeighedItems
                      ? 'Harga akhir menyesuaikan berat timbangan dan konfirmasi pedagang. Bayar tunai atau QRIS di lapak.'
                      : 'Harga tetap, menunggu konfirmasi stok dari pedagang. Bayar tunai atau QRIS di lapak.'}
                  </p>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {step === 'checkout' && (
        <form id="buyer-checkout-form" noValidate onSubmit={handleSubmit} className="flex flex-col gap-4">
          <Button
            type="button"
            variant="ghost"
            className="self-start px-2"
            onClick={() => setStep('cart')}
          >
            <ArrowLeft aria-hidden />
            Kembali ke keranjang
          </Button>

          <div className="flex items-center justify-between gap-2 rounded-lg border bg-surface px-3 py-2.5 text-sm">
            <span className="font-semibold text-muted-foreground">
              {summary.lineCount} barang · Bayar saat ambil
            </span>
            <span className="text-base font-extrabold tabular-nums text-foreground">
              {formatRupiah(summary.estimatedTotal)}
            </span>
          </div>

          {errors.cart && (
            <p role="alert" className="rounded-lg bg-primary-soft p-3 text-sm font-semibold text-primary-strong">
              {errors.cart}
            </p>
          )}

          <TextField
            label="Nama Anda"
            autoComplete="name"
            placeholder="Contoh: Bu Rina"
            value={form.buyerName}
            onChange={(event) => updateForm('buyerName', event.target.value)}
            error={errors.buyerName}
          />

          <PhoneField
            hint="Untuk kirim status pesanan dan kode ambil"
            value={form.buyerPhone}
            onChange={(event) => updateForm('buyerPhone', event.target.value)}
            error={errors.buyerPhone}
          />

          <ChoiceChips
            legend="Kapan mau diambil?"
            name="pickup-choice"
            options={PICKUP_CHOICES}
            value={form.pickupChoice}
            onChange={(value) => updateForm('pickupChoice', value)}
            error={form.pickupChoice !== 'jam' ? errors.pickupTime : undefined}
          />

          {form.pickupChoice === 'jam' && (
            <TextField
              type="time"
              label="Jam ambil hari ini"
              value={form.pickupTime}
              onChange={(event) => updateForm('pickupTime', event.target.value)}
              error={errors.pickupTime}
            />
          )}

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
        <div className="flex flex-col items-center gap-3 py-4 text-center">
          <CircleCheck aria-hidden className="size-12 text-success" />
          <Badge tone="success" className="text-sm">#{createdOrder.order.number}</Badge>
          <p className="text-base text-muted-foreground">
            {createdOrder.order.status === 'bayar_saat_ambil'
              ? 'Pesanan langsung diterima. Pedagang akan menyiapkan barang Anda.'
              : 'Pesanan masuk ke pedagang untuk dicek ketersediaan dan harga akhirnya.'}
          </p>
          <div className="mt-1 w-full rounded-lg border bg-surface p-4">
            <RupiahAmount
              label={createdOrder.order.finalTotal !== null ? 'Total final' : 'Perkiraan total'}
              amount={createdOrder.order.finalTotal ?? createdOrder.order.estimatedTotal}
              size="lg"
            />
            <p className="mt-2 text-sm text-muted-foreground">
              Kabar selanjutnya dan kode ambil akan dikirim ke WhatsApp Anda.
            </p>
          </div>
        </div>
      )}
    </Sheet>
  );
}
