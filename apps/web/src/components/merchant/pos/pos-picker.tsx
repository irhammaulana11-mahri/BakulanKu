'use client';

import { formatRupiah } from '@bakulanku/shared';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { AmountField, ChoiceChips } from '@/components/ui/form-controls';
import { PreviewDrawer } from '@/components/ui/preview-drawer';
import { formatAmountInput, parseAmountInput } from '@/lib/quantity-input';
import { isWeighed, priceSale, sellableUnits, unitPrice } from '@/lib/pos/sale';
import type { Product } from '@/lib/products/list';
import { useSay } from '@/components/merchant/merchant-store';

/** For goods that need a choice before they go in the sale: which unit, or how much it weighs. */
export function PosPicker({ product, inCartLabel, onAdd, onClose }: {
  product: Product | null;
  inCartLabel?: string;
  onAdd: (unitId: string, quantity: string) => void;
  onClose: () => void;
}) {
  const say = useSay();
  const [canSubmit, setCanSubmit] = useState(false);

  return (
    <PreviewDrawer
      open={product !== null}
      onOpenChange={(open) => !open && onClose()}
      title={product?.name ?? say('Barang')}
      subtitle="Pilih satuan atau jumlah yang dibeli"
      footer={(
        <Button type="submit" form="pos-picker-form" size="lg" className="w-full" disabled={!canSubmit}>
          Tambah ke penjualan
        </Button>
      )}
    >
      {product && (
        <PickerBody
          key={product.id}
          product={product}
          inCartLabel={inCartLabel}
          onAdd={onAdd}
          onValidChange={setCanSubmit}
        />
      )}
    </PreviewDrawer>
  );
}

function PickerBody({ product, inCartLabel, onAdd, onValidChange }: {
  product: Product;
  inCartLabel?: string;
  onAdd: (unitId: string, quantity: string) => void;
  onValidChange: (valid: boolean) => void;
}) {
  const units = sellableUnits(product);
  const [unitId, setUnitId] = useState(units[0]!.id);
  const unit = units.find((u) => u.id === unitId) ?? units[0]!;
  const weighed = isWeighed(product, unit);
  const [text, setText] = useState('1');
  const parsed = parseAmountInput(text, { fractions: weighed });
  const quantity = parsed.ok ? parsed.value : null;
  const valid = quantity !== null && /[1-9]/.test(quantity);
  const price = unitPrice(product, unit)!;
  const previewTotal = valid ? priceSale([{ productId: product.id, unitId: unit.id, quantity }], [product]).total : 0;

  useEffect(() => {
    onValidChange(valid);
  }, [valid, onValidChange]);

  return (
    <form
      id="pos-picker-form"
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => { event.preventDefault(); if (valid) onAdd(unit.id, quantity); }}
    >
      {inCartLabel && (
        <p className="rounded-xl border border-primary/25 bg-primary-soft/60 px-3.5 py-2.5 text-xs font-semibold text-primary-strong">
          Sudah ada di keranjang: {inCartLabel}. Jumlah baru akan ditambahkan.
        </p>
      )}
      {units.length > 1 && (
        <ChoiceChips
          legend="Dijual per"
          name="satuan-kasir"
          options={units.map((u) => ({ value: u.id, label: `${u.name}${u.isBase ? '' : ` (isi ${u.content})`} · ${formatRupiah(unitPrice(product, u)!)}` }))}
          value={unit.id}
          onChange={(value) => { setUnitId(value); setText(formatAmountInput('1')); }}
        />
      )}
      <AmountField
        label={weighed ? `Berat (${unit.name})` : `Jumlah (${unit.name})`}
        value={text}
        onChange={setText}
        unit={unit.name}
        fractions={weighed}
        step={weighed ? '0.1' : '1'}
        hint={`${formatRupiah(price)} per ${unit.name}`}
        error={parsed.ok ? (quantity !== null && !valid ? 'Jumlah harus lebih dari nol' : undefined) : parsed.error}
      />
      {valid && (
        <div className="flex items-center justify-between rounded-xl border border-border/70 bg-surface/60 px-4 py-3 text-sm">
          <span className="text-muted-foreground">Subtotal</span>
          <span className="text-base font-extrabold tabular-nums text-foreground">{formatRupiah(previewTotal)}</span>
        </div>
      )}
    </form>
  );
}
