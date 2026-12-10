'use client';

import { formatRupiah } from '@bakulanku/shared';
import { Plus, Trash2 } from 'lucide-react';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { FormError } from '@/components/form-error';
import { Button } from '@/components/ui/button';
import { AmountField, RupiahField, SelectField } from '@/components/ui/form-controls';
import { Sheet } from '@/components/ui/sheet';
import { TextField } from '@/components/ui/text-field';
import { api, errorMessage, newIdempotencyKey } from '@/lib/api';
import { todayIsoDate } from '@/lib/merchant/cash';
import {
  buildPurchaseBody, emptyLine, hasErrors, totalOf, validatePurchase,
  type LineForm, type Product, type PurchaseErrors, type PurchaseForm,
} from '@/lib/merchant/purchase';
import { useHydrated } from '@/lib/use-hydrated';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  storeId: string;
  products: readonly Product[];
  suppliers: readonly { id: string; name: string }[];
  onSaved: () => void;
  /** The list of suppliers changed (one was added while saving). */
  onSuppliersChanged: () => void;
}

const blank = (): PurchaseForm => ({ supplierId: '', newSupplier: '', date: todayIsoDate(), note: '', lines: [emptyLine()] });

export function PurchaseSheet({ open, onOpenChange, storeId, products, suppliers, onSaved, onSuppliersChanged }: Props) {
  const hydrated = useHydrated();
  const formId = useId();
  const [form, setForm] = useState<PurchaseForm>(blank);
  const [errors, setErrors] = useState<PurchaseErrors>({ lines: {} });
  const [submitError, setSubmitError] = useState<unknown>(null);
  const [submitting, setSubmitting] = useState(false);
  const keyRef = useRef<string | null>(null);

  useEffect(() => {
    if (open) {
      keyRef.current = null;
      setForm(blank());
      setErrors({ lines: {} });
      setSubmitError(null);
    }
  }, [open]);

  const change = (next: PurchaseForm) => {
    keyRef.current = null;
    setForm(next);
    setSubmitError(null);
  };
  const setLine = (index: number, patch: Partial<LineForm>) =>
    change({ ...form, lines: form.lines.map((line, i) => (i === index ? { ...line, ...patch } : line)) });

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const checked = validatePurchase(form, products, todayIsoDate());
    setErrors(checked);
    if (hasErrors(checked)) return;
    setSubmitting(true);
    setSubmitError(null);
    const key = (keyRef.current ??= newIdempotencyKey());
    try {
      let supplierId = form.supplierId || null;
      if (!supplierId && form.newSupplier.trim()) {
        // A name that already exists is that supplier: a retry after a lost answer must not stop at "already there".
        const typed = form.newSupplier.trim().toLowerCase();
        supplierId = suppliers.find((s) => s.name.trim().toLowerCase() === typed)?.id ?? null;
        if (!supplierId) {
          supplierId = (await api.request('addSupplier', { params: { storeId }, body: { name: form.newSupplier.trim() } })).id;
          onSuppliersChanged();
        }
        const chosen = supplierId;
        setForm((prev) => ({ ...prev, supplierId: chosen, newSupplier: '' }));
      }
      await api.request('addPurchase', { params: { storeId }, body: buildPurchaseBody(form, supplierId), idempotencyKey: key });
      keyRef.current = null;
      onSaved();
      onOpenChange(false);
    } catch (error) {
      setSubmitError(error);
    } finally {
      setSubmitting(false);
    }
  }

  const total = totalOf(form);
  return (
    <Sheet
      open={open}
      onOpenChange={(next) => !submitting && onOpenChange(next)}
      title="Catat kulakan"
      description="Stok bertambah, harga modal dihitung otomatis, dan uang keluar tercatat di buku kas."
      footer={(
        <Button type="submit" form={formId} size="lg" className="w-full" loading={submitting} disabled={!hydrated}>
          Simpan kulakan{total > 0 ? ` · ${formatRupiah(total)}` : ''}
        </Button>
      )}
    >
      <form id={formId} noValidate onSubmit={submit} className="flex flex-col gap-4">
        {form.lines.map((line, index) => {
          const product = products.find((p) => p.id === line.productId);
          const error = errors.lines[index] ?? {};
          const unitOptions = (product?.units ?? []).filter((u) => u.isActive).map((u) => ({ value: u.isBase ? '' : u.id, label: u.name }));
          return (
            <fieldset key={index} className="flex flex-col gap-3 rounded-lg border bg-card p-3">
              <legend className="px-1 text-sm font-bold">Barang {index + 1}</legend>
              <SelectField
                label="Barang"
                value={line.productId}
                onChange={(value) => setLine(index, { productId: value, unitId: '' })}
                options={[{ value: '', label: 'Pilih barang…' }, ...products.map((p) => ({ value: p.id, label: p.name }))]}
              />
              {error.product ? <FormError message={error.product} /> : null}
              {product && unitOptions.length > 1 ? (
                <SelectField label="Dibeli per" value={line.unitId} onChange={(value) => setLine(index, { unitId: value })} options={unitOptions} />
              ) : null}
              <AmountField
                label="Jumlah dibeli"
                value={line.quantity}
                onChange={(value) => setLine(index, { quantity: value })}
                unit={unitOptions.find((o) => o.value === line.unitId)?.label ?? product?.unit ?? ''}
                fractions={product?.kind === 'timbang'}
                error={error.quantity}
              />
              <RupiahField
                label="Total harga beli"
                hint="Harga untuk seluruh jumlah di atas. Harga per satuan dihitung otomatis."
                value={line.totalCost}
                onChange={(value) => setLine(index, { totalCost: value })}
                error={error.cost}
              />
              {form.lines.length > 1 ? (
                <Button type="button" variant="ghost" onClick={() => change({ ...form, lines: form.lines.filter((_, i) => i !== index) })}>
                  <Trash2 aria-hidden />Hapus barang ini
                </Button>
              ) : null}
            </fieldset>
          );
        })}
        <Button type="button" variant="outline" onClick={() => change({ ...form, lines: [...form.lines, emptyLine()] })}>
          <Plus aria-hidden />Tambah barang
        </Button>
        {errors.form ? <FormError message={errors.form} /> : null}

        <SelectField
          label="Pemasok (boleh dikosongkan)"
          value={form.supplierId}
          onChange={(value) => change({ ...form, supplierId: value })}
          options={[{ value: '', label: 'Tanpa pemasok' }, ...suppliers.map((s) => ({ value: s.id, label: s.name }))]}
        />
        {!form.supplierId ? (
          <TextField label="Atau pemasok baru" optional placeholder="Contoh: Pak Haji" value={form.newSupplier}
            onChange={(event) => change({ ...form, newSupplier: event.target.value })} />
        ) : null}
        <TextField type="date" label="Tanggal" max={todayIsoDate()} value={form.date} error={errors.date}
          onChange={(event) => change({ ...form, date: event.target.value })} />
        <TextField label="Catatan" optional placeholder="Contoh: Belanja pasar subuh" value={form.note}
          onChange={(event) => change({ ...form, note: event.target.value })} />
        {submitError ? <FormError message={errorMessage(submitError)} /> : null}
      </form>
    </Sheet>
  );
}
