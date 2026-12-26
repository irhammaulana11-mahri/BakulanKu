'use client';

import { Package, QrCode } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { TextField } from '@/components/ui/text-field';
import type { FormErrors, ProductForm } from '@/lib/products/form';
import { photoUrl } from '@/lib/products/photo';
import type { Product } from '@/lib/products/list';
import { useSay } from '../merchant-store';
import { PhotoField, type PhotoDraft } from './photo-field';
import { UnitPicker, type SetProductForm } from './product-form-parts';

/** Name, barcode, photo and base unit. */
export function ProductInfoSection({ form, setForm, errors, product, editing, tobacco, storeId, photo, onPhotoChange, busy, onScanQr }: {
  form: ProductForm;
  setForm: SetProductForm;
  errors: FormErrors;
  product: Product | null;
  editing: boolean;
  tobacco: boolean;
  storeId: string;
  photo: PhotoDraft;
  onPhotoChange: (photo: PhotoDraft) => void;
  busy: boolean;
  onScanQr: () => void;
}) {
  const say = useSay();
  return (
    <section className="space-y-5 rounded-2xl border bg-card p-5 shadow-card">
      <div className="flex items-center gap-2 border-b pb-3">
        <Package aria-hidden className="size-4 text-primary-strong" />
        <h2 className="text-base font-extrabold sm:text-lg">{say('Informasi & Foto Barang')}</h2>
      </div>
      <TextField
        subtle
        label={say("Nama barang")}
        value={form.name}
        onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
        error={errors.name}
        placeholder="Misal: Sabun Lifebuoy 85 g"
      />
      <div className="flex flex-col gap-1.5">
        <div className="flex items-end gap-2">
          <div className="min-w-0 flex-1">
            <TextField
              subtle
              label="Kode Barcode / QR"
              optional
              value={form.barcode}
              onChange={(e) => setForm((f) => ({ ...f, barcode: e.target.value }))}
              error={errors.barcode}
              placeholder="Ketik atau pindai kode kemasan"
              maxLength={64}
            />
          </div>
          <Button
            type="button"
            variant="outline"
            onClick={() => onScanQr()}
            className="shrink-0 gap-1.5"
          >
            <QrCode aria-hidden className="size-4" />
            Scan QR
          </Button>
        </div>
      </div>
      <PhotoField
        currentUrl={product?.photoId ? photoUrl(storeId, product.id, product.photoId) : null}
        draft={photo}
        onChange={onPhotoChange}
        disabled={busy}
      />
      {editing ? (
        <p className="rounded-xl bg-surface p-3 text-sm">
          <span className="font-semibold">Dijual per {form.unit}.</span>{' '}
          <span className="text-muted-foreground">Satuan dasar tidak bisa diubah karena stok dihitung dengannya.</span>
        </p>
      ) : (
        <UnitPicker form={form} tobacco={tobacco} onUnit={(unit) => setForm((f) => ({ ...f, unit }))} error={errors.unit} />
      )}
    </section>
  );
}
