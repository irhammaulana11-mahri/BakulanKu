'use client';

import { formatRupiah } from '@bakulanku/shared';
import dynamic from 'next/dynamic';
import type { FormEvent } from 'react';
import { FormError } from '@/components/form-error';
import { TextAreaField } from '@/components/ui/text-area-field';
import { PhoneField, TextField } from '@/components/ui/text-field';
import { errorMessage } from '@/lib/api';
import {
  PICKUP_CHOICES,
  previewDeliveryFee,
  type CheckoutErrors,
  type CheckoutFormValues,
  type PublicStore,
} from '@/lib/buyer/catalog';
import type { wordsFor } from '@/lib/terms';
import { cn } from '@/lib/utils';

const LocationPickerMap = dynamic(
  () => import('@/components/profile/location-picker-map').then((m) => m.LocationPickerMap),
  { ssr: false, loading: () => <div className="h-64 w-full rounded-xl border bg-surface sm:h-72" /> },
);

export type UpdateForm = <K extends keyof CheckoutFormValues>(key: K, value: CheckoutFormValues[K]) => void;

/** The second step: who orders, when to pick up or deliver, how to pay, and a note. */
export function CartSheetCheckoutForm({
  store, form, errors, lineCount, effectivePaymentMethod, checkoutTotal, isDelivery, outOfRange, deliveryPreview, paymentChoices,
  submitError, say, updateForm, onSubmit,
}: {
  store: PublicStore;
  form: CheckoutFormValues;
  errors: CheckoutErrors;
  lineCount: number;
  effectivePaymentMethod: CheckoutFormValues['paymentMethod'];
  checkoutTotal: number;
  isDelivery: boolean;
  outOfRange: boolean;
  deliveryPreview: ReturnType<typeof previewDeliveryFee>;
  paymentChoices: readonly (readonly [CheckoutFormValues['paymentMethod'], string, string])[];
  submitError: unknown;
  say: ReturnType<typeof wordsFor>;
  updateForm: UpdateForm;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  return (
    <form id="buyer-checkout-form" noValidate onSubmit={onSubmit} className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2 rounded-xl border bg-surface/60 px-4 py-3 text-sm">
        <span className="font-semibold text-muted-foreground">
          {say(`${lineCount} barang`)} · {effectivePaymentMethod === 'qris' ? 'Bayar di muka' : 'Bayar saat ambil'}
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
  );
}
