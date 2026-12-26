'use client';

import { formatRupiah } from '@bakulanku/shared';
import { useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { PreviewDrawer } from '@/components/ui/preview-drawer';
import { parsePieceCount } from '@/lib/laundry';
import { api, newIdempotencyKey } from '@/lib/api';
import { validateBillBuyerName, type PosBill } from '@/lib/pos/bill';
import { addToSale, isWeighed, priceSale, sellableUnits, unsellableReason, type PricedLine, type SaleLine } from '@/lib/pos/sale';
import type { Product } from '@/lib/products/list';
import { stepQuantity } from '@/lib/quantity-step';
import { useSay } from '@/components/merchant/merchant-store';
import { PosBillCatalogRow } from './pos-bill-catalog-row';
import { PosBillCatalogSearch } from './pos-bill-catalog-search';
import { PosBillNewFields } from './pos-bill-new-fields';
import { PosBillSubmitError } from './pos-bill-submit-error';

/** Drawer to open a new bill or add items to an existing bill right inside the Bill Terbuka tab. */
export function PosBillCatalogSheet({
  mode,
  onClose,
  storeId,
  products,
  onSaved,
  onReloadBills,
}: {
  mode: null | { kind: 'new-bill' } | { kind: 'add-to-bill'; bill: PosBill };
  onClose: () => void;
  storeId: string;
  products: readonly Product[];
  onSaved: (message: string, reopenBillId?: string) => void;
  onReloadBills: () => void;
}) {
  const say = useSay();
  const [search, setSearch] = useState('');
  const [lines, setLines] = useState<SaleLine[]>([]);
  const [selectedUnits, setSelectedUnits] = useState<Record<string, string>>({});
  const [buyerName, setBuyerName] = useState('');
  const [pieceCountText, setPieceCountText] = useState('');
  const [nameError, setNameError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [submitError, setSubmitError] = useState<unknown>(null);
  const idempKey = useRef<{ for: string; value: string } | null>(null);

  const priced = useMemo(() => priceSale(lines, products), [lines, products]);

  const filteredProducts = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return products.filter((p) => {
      if (unsellableReason(p) !== null) return false;
      if (!needle) return true;
      return p.name.toLowerCase().includes(needle);
    });
  }, [products, search]);

  function activeUnitFor(product: Product) {
    const units = sellableUnits(product);
    const chosen = selectedUnits[product.id];
    return units.find((u) => u.id === chosen) ?? units.find((u) => u.isBase) ?? units[0];
  }

  function stepLine(target: PricedLine, direction: 'up' | 'down') {
    const step = isWeighed(target.product, target.unit) ? '0.1' : '1';
    const next = stepQuantity(target.line.quantity, direction, { step, min: '0', max: '999999' });
    setLines(
      priced.lines
        .map((entry) => (entry === target ? { ...entry.line, quantity: next } : entry.line))
        .filter((entry) => Number(entry.quantity) > 0),
    );
  }

  function resetAndClose() {
    if (saving) return;
    setLines([]);
    setBuyerName('');
    setPieceCountText('');
    setNameError(null);
    setSubmitError(null);
    setSearch('');
    idempKey.current = null;
    onClose();
  }

  async function submit() {
    if (!mode || priced.lines.length === 0 || saving) return;
    setSubmitError(null);
    const items = priced.lines.map((l) => ({
      productId: l.line.productId,
      unitId: l.line.unitId,
      quantity: l.line.quantity,
    }));

    if (mode.kind === 'new-bill') {
      const err = validateBillBuyerName(buyerName);
      if (err) {
        setNameError(err);
        return;
      }
      setNameError(null);
      const trimmed = buyerName.trim();
      const itemPieceCount = parsePieceCount(pieceCountText) ?? undefined;
      const signature = JSON.stringify(['open', trimmed, itemPieceCount ?? null, items]);
      if (idempKey.current?.for !== signature) {
        idempKey.current = { for: signature, value: newIdempotencyKey() };
      }
      setSaving(true);
      try {
        const created = await api.request('openPosBill', {
          params: { storeId },
          body: { buyerName: trimmed, items, ...(itemPieceCount !== undefined ? { itemPieceCount } : {}) },
          idempotencyKey: idempKey.current.value,
        });
        setLines([]);
        setBuyerName('');
        setPieceCountText('');
        setSearch('');
        idempKey.current = null;
        onSaved(`Bill ${created.buyerName} (#${created.number}) dibuka.`);
      } catch (failure) {
        setSubmitError(failure);
      } finally {
        setSaving(false);
      }
      return;
    }

    const signature = JSON.stringify(['add', mode.bill.id, items]);
    if (idempKey.current?.for !== signature) {
      idempKey.current = { for: signature, value: newIdempotencyKey() };
    }
    setSaving(true);
    try {
      const updated = await api.request('addPosBillItems', {
        params: { storeId, orderId: mode.bill.id },
        body: { items },
        idempotencyKey: idempKey.current.value,
      });
      setLines([]);
      setSearch('');
      idempKey.current = null;
      onSaved(say(`Barang ditambahkan ke bill ${updated.buyerName}.`), updated.id);
    } catch (failure) {
      setSubmitError(failure);
    } finally {
      setSaving(false);
    }
  }

  return (
    <PreviewDrawer
      open={mode !== null}
      onOpenChange={(open) => {
        if (!open) resetAndClose();
      }}
      title={mode?.kind === 'new-bill' ? 'Buka bill baru' : mode ? say(`Tambah barang · ${mode.bill.buyerName} (#${mode.bill.number})`) : 'Bill'}
      subtitle={say("Pilih barang dan jumlahnya tanpa meninggalkan tab Bill Terbuka.")}
      footer={(
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center justify-between text-sm sm:gap-3">
            <span className="text-muted-foreground">{say(`${priced.lines.length} jenis barang`)}</span>
            <span className="text-base font-extrabold tabular-nums text-foreground">{formatRupiah(priced.total)}</span>
          </div>
          <div className="flex flex-col-reverse gap-2 sm:flex-row">
            <Button
              type="button"
              variant="outline"
              disabled={saving}
              onClick={resetAndClose}
              className="w-full border border-border bg-card text-foreground hover:bg-surface sm:w-auto"
            >
              Batal
            </Button>
            <Button
              type="button"
              loading={saving}
              disabled={saving || priced.lines.length === 0}
              onClick={() => void submit()}
              className="w-full sm:w-auto"
            >
              {mode?.kind === 'new-bill' ? 'Simpan bill' : 'Tambahkan ke bill'}
            </Button>
          </div>
        </div>
      )}
    >
      <div className="space-y-4">
        {mode?.kind === 'new-bill' && (
          <PosBillNewFields
            buyerName={buyerName}
            nameError={nameError}
            pieceCountText={pieceCountText}
            onBuyerName={(value) => {
              setBuyerName(value);
              if (nameError) setNameError(validateBillBuyerName(value));
            }}
            onPieceCountText={setPieceCountText}
          />
        )}

        <PosBillCatalogSearch value={search} onChange={setSearch} />

        {submitError !== null && (
          <PosBillSubmitError
            error={submitError}
            onReload={() => {
              idempKey.current = null;
              onReloadBills();
              setSubmitError(null);
            }}
          />
        )}

        <ul className="divide-y rounded-2xl border bg-card">
          {filteredProducts.length === 0 ? (
            <li className="p-6 text-center text-sm text-muted-foreground">{say('Barang tidak ditemukan.')}</li>
          ) : (
            filteredProducts.map((product) => {
              const units = sellableUnits(product);
              const activeUnit = activeUnitFor(product);
              if (!activeUnit) return null;
              const inLine = priced.lines.find((l) => l.line.productId === product.id && l.line.unitId === activeUnit.id);

              return (
                <PosBillCatalogRow
                  key={product.id}
                  product={product}
                  units={units}
                  activeUnit={activeUnit}
                  inLine={inLine}
                  onAdd={() => setLines((current) => addToSale(current, product, activeUnit, '1'))}
                  onStep={stepLine}
                  onPickUnit={(unitId) => setSelectedUnits((prev) => ({ ...prev, [product.id]: unitId }))}
                />
              );
            })
          )}
        </ul>
      </div>
    </PreviewDrawer>
  );
}
