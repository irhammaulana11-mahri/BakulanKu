import { formatRupiah } from '@bakulanku/shared';
import { Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { AmountField, RupiahField } from '@/components/ui/form-controls';
import { SearchDropdown } from '@/components/ui/search-dropdown';
import { purchasable, type LineForm, type PurchaseErrors } from '@/lib/merchant/purchase';
import { parseAmountInput } from '@/lib/quantity-input';

/** One item of the purchase: product, unit, quantity and total cost, with the cost per unit worked out. */
export function PurchaseLineFields({ index, line, error, canRemove, products, productOptions, onPatch, onRemove }: {
  index: number; line: LineForm; error: PurchaseErrors['lines'][number] | Record<string, never>; canRemove: boolean;
  products: ReturnType<typeof purchasable>; productOptions: { value: string; label: string; hint?: string }[];
  onPatch: (index: number, patch: Partial<LineForm>) => void; onRemove: (index: number) => void;
}) {
  const product = products.find((p) => p.id === line.productId);
  const unitOptions = (product?.units ?? [])
    .filter((u) => u.isActive)
    .map((u) => ({ value: u.isBase ? '' : u.id, label: u.name }));
  const unitLabel = unitOptions.find((o) => o.value === line.unitId)?.label ?? product?.unit ?? '';
  const parsedQty = parseAmountInput(line.quantity, { fractions: product?.kind === 'timbang' });
  const numericQty = parsedQty.ok && parsedQty.value ? Number(parsedQty.value) : 0;
  const unitCostEstimate = numericQty > 0 && line.totalCost && line.totalCost > 0
    ? Math.round(line.totalCost / numericQty)
    : null;

  return (
    <fieldset key={index} className="space-y-4 rounded-2xl border bg-card p-5 shadow-card">
      <div className="flex items-center justify-between gap-2 border-b pb-3">
        <legend className="text-xs font-extrabold uppercase tracking-wider text-muted-foreground">
          Barang {index + 1}
        </legend>
        {canRemove ? (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={`Hapus barang ${index + 1}`}
            title="Hapus barang ini"
            onClick={() => onRemove(index)}
            className="size-9 text-muted-foreground hover:text-destructive"
          >
            <Trash2 aria-hidden className="size-4" />
          </Button>
        ) : null}
      </div>

      <SearchDropdown
        label="Barang"
        value={line.productId}
        onChange={(value) => onPatch(index, { productId: value, unitId: '' })}
        options={productOptions}
        placeholder="Pilih barang yang dibeli…"
        searchPlaceholder="Cari nama barang…"
        error={error.product}
      />

      <div className={product && unitOptions.length > 1 ? 'grid grid-cols-1 gap-4 sm:grid-cols-2' : ''}>
        {product && unitOptions.length > 1 ? (
          <SearchDropdown
            label="Dibeli per"
            value={line.unitId}
            onChange={(value) => onPatch(index, { unitId: value })}
            options={unitOptions}
            placeholder="Pilih satuan…"
            searchPlaceholder="Cari satuan…"
          />
        ) : null}

        <AmountField
          label="Jumlah dibeli"
          value={line.quantity}
          onChange={(value) => onPatch(index, { quantity: value })}
          unit={unitLabel}
          fractions={product?.kind === 'timbang'}
          error={error.quantity}
        />
      </div>

      <RupiahField
        label="Total harga beli"
        hint="Harga untuk seluruh jumlah di atas. Harga modal per satuan dihitung otomatis."
        value={line.totalCost}
        onChange={(value) => onPatch(index, { totalCost: value })}
        error={error.cost}
      />

      {unitCostEstimate !== null && unitLabel ? (
        <div className="flex items-center justify-between rounded-xl bg-surface px-3.5 py-2.5 text-xs">
          <span className="font-semibold text-muted-foreground">Perkiraan modal per {unitLabel}</span>
          <span className="font-extrabold tabular-nums text-foreground">
            {formatRupiah(unitCostEstimate)} / {unitLabel}
          </span>
        </div>
      ) : null}
    </fieldset>
  );
}
