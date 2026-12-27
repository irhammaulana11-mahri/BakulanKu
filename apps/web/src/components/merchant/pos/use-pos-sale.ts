import { useEffect, useState, type Dispatch, type SetStateAction } from 'react';
import { findByBarcode, isWeighed, addToSale, sellableUnits, unsellableReason, type PricedLine, type SaleLine } from '@/lib/pos/sale';
import type { Product } from '@/lib/products/list';
import { stepQuantity } from '@/lib/quantity-step';

/** The sale being rung up: which unit each product sells in, adding by tap or barcode, stepping a line, and the "added" toast. */
export function usePosSale({ products, setLines, priced, say, setScanNote, setQ }: {
  products: Product[];
  setLines: Dispatch<SetStateAction<SaleLine[]>>;
  priced: { lines: PricedLine[] };
  say: (text: string) => string;
  setScanNote: (note: string | null) => void;
  setQ: (q: string) => void;
}) {
  const [selectedUnits, setSelectedUnits] = useState<Record<string, string>>({});
  const [added, setAdded] = useState<{ name: string; at: number } | null>(null);

  useEffect(() => {
    if (!added) return;
    const timer = setTimeout(() => setAdded(null), 2200);
    return () => clearTimeout(timer);
  }, [added]);

  function activeUnitFor(product: Product) {
    const units = sellableUnits(product);
    const chosenId = selectedUnits[product.id];
    return units.find((u) => u.id === chosenId) ?? units.find((u) => u.isBase) ?? units[0];
  }

  function add(product: Product, unitId: string, quantity: string) {
    const unit = product.units.find((u) => u.id === unitId)!;
    setLines((current) => addToSale(current, product, unit, quantity));
    setAdded({ name: product.name, at: Date.now() });
  }

  function tap(product: Product) {
    const unit = activeUnitFor(product);
    if (!unit) return;
    add(product, unit.id, '1');
  }

  /** A scanned or typed barcode: the goods go in the sale, or the person is told there are none with that code. */
  function scanned(code: string) {
    const product = findByBarcode(products, code);
    if (!product) { setScanNote(say(`Tidak ada barang dengan barcode ${code.trim()}.`)); return; }
    const reason = unsellableReason(product);
    if (reason) { setScanNote(`${product.name}: ${reason.toLocaleLowerCase('id')}.`); return; }
    setScanNote(null);
    setQ('');
    tap(product);
  }

  function stepLine(target: PricedLine, direction: 'up' | 'down') {
    const step = isWeighed(target.product, target.unit) ? '0.1' : '1';
    const next = stepQuantity(target.line.quantity, direction, { step, min: '0', max: '999999' });
    setLines(
      priced.lines
        .map((l) => (l === target ? { ...l.line, quantity: next } : l.line))
        .filter((l) => /[1-9]/.test(l.quantity)),
    );
    if (direction === 'up') {
      setAdded({ name: target.product.name, at: Date.now() });
    }
  }

  return { activeUnitFor, add, tap, scanned, stepLine, added, setAdded, setSelectedUnits };
}
