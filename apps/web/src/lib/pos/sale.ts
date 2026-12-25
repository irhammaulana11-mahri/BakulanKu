import { parseQuantity, priceLine, sumRupiah, type apiSchema, type Quantity } from '@bakulanku/shared';
import type { z } from 'zod';
import type { Product } from '@/lib/products/list';

type Unit = Product['units'][number];
export type PaymentChannel = z.infer<typeof apiSchema.posSaleBody>['paymentChannel'];

/** One line of the sale in progress. Prices are not kept here: they are worked out from the product each time. */
export interface SaleLine {
  productId: string;
  unitId: string;
  quantity: Quantity;
}

export interface PricedLine {
  line: SaleLine;
  product: Product;
  unit: Unit;
  unitPrice: number;
  subtotal: number;
  /** The wholesale price applies at this quantity. */
  wholesale: boolean;
}

export const PAYMENT_LABELS: Record<PaymentChannel, string> = { tunai: 'Tunai', qris_di_lapak: 'QRIS', bon: 'Bon' };

/** What the unit costs per piece of it: the base unit follows the product's (daily) price, the others have their own. */
export const unitPrice = (product: Product, unit: Unit): number | null => (unit.isBase ? product.price : unit.price);

export const isWeighed = (product: Product, unit: Unit) => unit.isBase && product.kind === 'timbang';

/** Units that can be sold now: switched on and priced. */
export const sellableUnits = (product: Product): Unit[] =>
  product.units.filter((unit) => unit.isActive && unitPrice(product, unit) !== null);

/** Why a product cannot be put in the sale, or null when it can. The server decides in the end. */
export function unsellableReason(product: Product): string | null {
  if (!product.isActive) return 'Nonaktif';
  if (sellableUnits(product).length === 0) return 'Belum ada harga';
  if (!product.tracksStock && !product.inStock) return 'Kosong';
  // Stock is only known to people who may see it; for the others the server refuses what is not there.
  if (product.tracksStock && product.stock !== null && parseQuantity(product.stock.replace('-', '')) === 0n) return 'Stok habis';
  if (product.tracksStock && product.stock !== null && product.stock.startsWith('-')) return 'Stok habis';
  return null;
}

/** Adds to a line of the same product and unit, or starts one. */
export function addToSale(lines: readonly SaleLine[], product: Product, unit: Unit, quantity: Quantity): SaleLine[] {
  const existing = lines.find((l) => l.productId === product.id && l.unitId === unit.id);
  if (!existing) return [...lines, { productId: product.id, unitId: unit.id, quantity }];
  const total = (parseQuantity(existing.quantity) + parseQuantity(quantity));
  return lines.map((l) => (l === existing ? { ...l, quantity: fromThousandths(total) } : l));
}

export function setLineQuantity(lines: readonly SaleLine[], productId: string, unitId: string, quantity: Quantity): SaleLine[] {
  if (parseQuantity(quantity) <= 0n) return removeLine(lines, productId, unitId);
  return lines.map((l) => (l.productId === productId && l.unitId === unitId ? { ...l, quantity } : l));
}

export const removeLine = (lines: readonly SaleLine[], productId: string, unitId: string): SaleLine[] =>
  lines.filter((l) => !(l.productId === productId && l.unitId === unitId));

/** Thousandths back to the shortest decimal ("1.5", "2"). */
export function fromThousandths(value: bigint): Quantity {
  const whole = value / 1000n;
  const fraction = (value % 1000n).toString().padStart(3, '0').replace(/0+$/, '');
  return fraction ? `${whole}.${fraction}` : `${whole}`;
}

/**
 * The lines with their price now. Only an estimate for the screen: the server prices the sale again and its answer is the receipt.
 * A line whose product disappeared or lost its price is dropped.
 */
export function priceSale(lines: readonly SaleLine[], products: readonly Product[]): { lines: PricedLine[]; total: number } {
  const priced: PricedLine[] = [];
  for (const line of lines) {
    const product = products.find((p) => p.id === line.productId);
    const unit = product?.units.find((u) => u.id === line.unitId);
    const price = product && unit ? unitPrice(product, unit) : null;
    if (!product || !unit || price === null) continue;
    const wholesale = unit.wholesale ?? undefined;
    const result = priceLine(line.quantity, { price, wholesale }, { weighed: isWeighed(product, unit) });
    priced.push({ line, product, unit, unitPrice: result.unitPrice, subtotal: result.total, wholesale: result.unitPrice !== price });
  }
  return { lines: priced, total: sumRupiah(priced.map((l) => l.subtotal)) };
}

export const hasTobacco = (priced: readonly PricedLine[]) => priced.some((l) => l.product.isTobacco);

export const buildSaleBody = (
  lines: readonly SaleLine[],
  paymentChannel: PaymentChannel,
  customerId?: string,
  itemPieceCount?: number | null,
) => ({
  items: lines.map(({ productId, unitId, quantity }) => ({ productId, unitId, quantity })),
  paymentChannel,
  ...(paymentChannel === 'bon' && customerId ? { customerId } : {}),
  ...(itemPieceCount != null ? { itemPieceCount } : {}),
});

/** Change to give back; null while the money given is less than the total. */
export function changeDue(total: number, received: number | null): number | null {
  if (received === null || received < total) return null;
  return received - total;
}

/** Notes for the cash drawer: the amounts a buyer usually hands over for this total, nearest first. */
export function quickAmounts(total: number): number[] {
  if (total <= 0) return [];
  const notes = [2_000, 5_000, 10_000, 20_000, 50_000, 100_000];
  const amounts = new Set<number>([total]);
  for (const note of notes) {
    const up = Math.ceil(total / note) * note;
    if (up >= total) amounts.add(up);
  }
  return [...amounts].sort((a, b) => a - b).slice(0, 4);
}

/** The product whose barcode is exactly what was scanned or typed, or null. Spaces around the code do not count. */
export function findByBarcode(products: readonly Product[], code: string): Product | null {
  const wanted = code.trim();
  if (wanted.length < 4) return null;
  return products.find((p) => p.barcode === wanted) ?? null;
}
