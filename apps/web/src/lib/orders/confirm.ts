/**
 * Price confirmation on the phone. The totals here are a preview that mirrors the server's pricing;
 * only amounts and choices are sent, and the server prices them again.
 */
import { priceLine, quantitySchema, sumRupiah, type apiSchema, type UnitPrice } from '@bakulanku/shared';
import type { z } from 'zod';
import type { Product } from '@/lib/products/list';
import { formatAmountInput, parseAmountInput } from '@/lib/quantity-input';
import type { Order, OrderLine } from './board';

/** `quantity` is as typed, e.g. "0,6". */
export type Choice =
  | { status: 'tersedia'; quantity: string }
  | { status: 'habis' }
  | { status: 'diganti'; productId: string; unitId: string; quantity: string };
export type Choices = Record<string, Choice>;
export type ConfirmBody = z.input<typeof apiSchema.confirmPriceBody>;

/** The lines the buyer asked for; substitute lines are the merchant's own offers. */
export const askedLines = (order: Order) => order.items.filter((i) => i.replacesItemId === null);

export function initialChoices(order: Order): Choices {
  return Object.fromEntries(askedLines(order).map((i) =>
    [i.id, { status: 'tersedia', quantity: formatAmountInput(i.requestedQuantity) }]));
}

/** Today's price of one sale unit, as the server will read it. */
function unitOffer(products: readonly Product[], productId: string | null, unitId: string | null) {
  const product = products.find((p) => p.id === productId);
  const unit = product?.units.find((u) => u.id === unitId);
  if (!product || !unit) return null;
  const daily = unit.isBase && product.kind !== 'kemasan';
  return {
    name: product.name, unit: unit.name, weighed: unit.isBase && product.kind === 'timbang',
    price: daily ? product.price : unit.price, wholesale: unit.wholesale ?? undefined,
  };
}

export interface LinePreview {
  /** Null while the typed amount cannot be sent. */
  total: number | null;
  amount: string | null;
  error?: string;
  /** What is being sold on this line: the ordered goods or the substitute. */
  unit: string;
  weighed: boolean;
  price: number;
}

export function linePreview(line: OrderLine, choice: Choice, products: readonly Product[]): LinePreview {
  if (choice.status === 'habis') {
    return { total: 0, amount: null, unit: line.unit, weighed: false, price: line.unitPrice };
  }
  const offer = choice.status === 'diganti'
    ? unitOffer(products, choice.productId, choice.unitId)
    : unitOffer(products, line.productId, line.unitId);
  // A unit that lost its price keeps the one the buyer ordered at.
  const priced: UnitPrice = offer?.price != null
    ? { price: offer.price, wholesale: offer.wholesale } : { price: line.unitPrice };
  const base = { unit: offer?.unit ?? line.unit, weighed: offer?.weighed ?? false, price: priced.price };

  const parsed = parseAmountInput(choice.quantity, { fractions: base.weighed });
  if (!parsed.ok) return { ...base, total: null, amount: null, error: parsed.error };
  if (parsed.value === null) return { ...base, total: null, amount: null, error: 'Isi jumlahnya' };
  if (!/[1-9]/.test(parsed.value)) return { ...base, total: null, amount: null, error: 'Jumlah harus lebih dari nol' };
  const tooBig = { ...base, total: null, amount: null, error: 'Angkanya terlalu besar' };
  // Stock holds more digits than an order line does.
  if (!quantitySchema.safeParse(parsed.value).success) return tooBig;
  try {
    const sold = priceLine(parsed.value, priced, { weighed: base.weighed });
    return { ...base, price: sold.unitPrice, amount: parsed.value, total: sold.total };
  } catch (error) {
    // The total no longer fits in whole rupiah.
    if (!(error instanceof RangeError)) throw error;
    return tooBig;
  }
}

export function totalPreview(lines: readonly OrderLine[], choices: Choices, products: readonly Product[]): number | null {
  const totals = lines.map((line) => linePreview(line, choices[line.id]!, products).total);
  return totals.every((total) => total !== null) ? sumRupiah(totals as number[]) : null;
}

export function confirmBody(lines: readonly OrderLine[], choices: Choices, products: readonly Product[]): ConfirmBody | null {
  const items: ConfirmBody['items'] = [];
  for (const line of lines) {
    const choice = choices[line.id]!;
    if (choice.status === 'habis') {
      items.push({ itemId: line.id, status: 'habis' });
      continue;
    }
    const { amount } = linePreview(line, choice, products);
    if (amount === null) return null;
    items.push(choice.status === 'tersedia'
      ? { itemId: line.id, status: 'tersedia', finalQuantity: amount }
      : { itemId: line.id, status: 'diganti', productId: choice.productId, unitId: choice.unitId, finalQuantity: amount });
  }
  return { items };
}

export interface SubstituteOption {
  productId: string;
  unitId: string;
  name: string;
  unit: string;
  price: number;
}

/** Goods that can be offered instead: priced, active, not tobacco (never sold online), not the same unit. */
export function substituteOptions(products: readonly Product[], line: OrderLine, q: string): SubstituteOption[] {
  const needle = q.trim().toLocaleLowerCase('id');
  return products
    .filter((p) => p.isActive && !p.isTobacco && p.name.toLocaleLowerCase('id').includes(needle))
    .flatMap((p) => p.units.filter((u) => u.isActive && u.id !== line.unitId).flatMap((u) => {
      const offer = unitOffer(products, p.id, u.id)!;
      return offer.price === null ? [] : [{ productId: p.id, unitId: u.id, name: p.name, unit: u.name, price: offer.price }];
    }));
}
