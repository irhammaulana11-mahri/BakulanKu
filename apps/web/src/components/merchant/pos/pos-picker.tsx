'use client';

import { formatRupiah } from '@bakulanku/shared';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { AmountField, ChoiceChips } from '@/components/ui/form-controls';
import { PreviewDrawer } from '@/components/ui/preview-drawer';
import { formatAmountInput, parseAmountInput } from '@/lib/quantity-input';
import { isWeighed, sellableUnits, unitPrice } from '@/lib/pos/sale';
import type { Product } from '@/lib/products/list';

/** For goods that need a choice before they go in the sale: which unit, or how much it weighs. */
export function PosPicker({ product, onAdd, onClose }: {
  product: Product | null;
  onAdd: (unitId: string, quantity: string) => void;
  onClose: () => void;
}) {
  // Remounted for every product, so the choice starts fresh.
  return (
    <PreviewDrawer open={product !== null} onOpenChange={(open) => !open && onClose()} title={product?.name ?? 'Barang'}>
      {product && <PickerBody key={product.id} product={product} onAdd={onAdd} />}
    </PreviewDrawer>
  );
}

function PickerBody({ product, onAdd }: { product: Product; onAdd: (unitId: string, quantity: string) => void }) {
  const units = sellableUnits(product);
  const [unitId, setUnitId] = useState(units[0]!.id);
  const unit = units.find((u) => u.id === unitId) ?? units[0]!;
  const weighed = isWeighed(product, unit);
  const [text, setText] = useState('1');
  const parsed = parseAmountInput(text, { fractions: weighed });
  const quantity = parsed.ok ? parsed.value : null;
  const valid = quantity !== null && /[1-9]/.test(quantity);
  const price = unitPrice(product, unit)!;

  return (
    <form
      noValidate
      className="flex flex-col gap-4 p-5"
      onSubmit={(event) => { event.preventDefault(); if (valid) onAdd(unit.id, quantity); }}
    >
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
      <Button type="submit" size="lg" disabled={!valid}>Tambah ke penjualan</Button>
    </form>
  );
}
