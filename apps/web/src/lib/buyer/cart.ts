import {
  isWeighedLine,
  parseQuantity,
  priceLine,
  quantitySchema,
  sumRupiah,
  type ProductKind,
  type Quantity,
  type Rupiah,
} from '@bakulanku/shared';
import { z } from 'zod';
import type { ResponseOf } from '@/lib/api';

export type PublicProduct = ResponseOf<'listStoreProducts'>['items'][number];
export type PublicUnit = PublicProduct['units'][number];

export const CART_STORAGE_PREFIX = 'bk:cart:';

/** Stored in localStorage per store slug. Never stores buyer PII or order tokens. */
export interface CartItem {
  productId: string;
  unitId: string;
  quantity: Quantity;
  allowSubstitute: boolean;
  fallbackName?: string;
  fallbackUnit?: string;
}

export interface HydratedCartLine {
  productId: string;
  unitId: string;
  productName: string;
  unitName: string;
  baseUnitName: string;
  unitContent: string;
  kind: ProductKind | null;
  weighed: boolean;
  quantity: Quantity;
  allowSubstitute: boolean;
  available: boolean;
  unavailableReason: 'habis' | 'tidak_tersedia' | null;
  normalUnitPrice: Rupiah | null;
  appliedUnitPrice: Rupiah | null;
  wholesale: { price: Rupiah; minQuantity: Quantity } | null;
  wholesaleApplied: boolean;
  subtotal: Rupiah;
}

export interface CartSummary {
  lineCount: number;
  estimatedTotal: Rupiah;
  hasWeighedItems: boolean;
  unavailableCount: number;
}

const storedItemSchema = z.object({
  productId: z.uuid(),
  unitId: z.uuid(),
  quantity: quantitySchema.refine((q) => parseQuantity(q) > 0n),
  allowSubstitute: z.boolean().default(false),
  fallbackName: z.string().max(100).optional(),
  fallbackUnit: z.string().max(30).optional(),
});

export function cartStorageKey(slug: string): string {
  return `${CART_STORAGE_PREFIX}${slug}`;
}

export function cartLineKey(productId: string, unitId: string): string {
  return `${productId}:${unitId}`;
}

export function upsertCartItem(
  items: readonly CartItem[],
  next: Omit<CartItem, 'allowSubstitute'> & { allowSubstitute?: boolean },
): CartItem[] {
  const quantity = quantitySchema.parse(next.quantity);
  if (parseQuantity(quantity) <= 0n) return removeCartItem(items, next.productId, next.unitId);

  const index = items.findIndex((i) => i.productId === next.productId && i.unitId === next.unitId);
  if (index === -1) {
    return [
      ...items,
      {
        productId: next.productId,
        unitId: next.unitId,
        quantity,
        allowSubstitute: next.allowSubstitute ?? false,
        ...(next.fallbackName ? { fallbackName: next.fallbackName } : {}),
        ...(next.fallbackUnit ? { fallbackUnit: next.fallbackUnit } : {}),
      },
    ];
  }

  return items.map((item, i) =>
    i === index
      ? {
          ...item,
          quantity,
          allowSubstitute: next.allowSubstitute ?? item.allowSubstitute,
          ...(next.fallbackName ? { fallbackName: next.fallbackName } : {}),
          ...(next.fallbackUnit ? { fallbackUnit: next.fallbackUnit } : {}),
        }
      : item,
  );
}

export function setCartQuantity(items: readonly CartItem[], productId: string, unitId: string, quantity: Quantity): CartItem[] {
  const parsed = quantitySchema.parse(quantity);
  if (parseQuantity(parsed) <= 0n) return removeCartItem(items, productId, unitId);
  return items.map((item) =>
    item.productId === productId && item.unitId === unitId ? { ...item, quantity: parsed } : item,
  );
}

export function removeCartItem(items: readonly CartItem[], productId: string, unitId: string): CartItem[] {
  return items.filter((item) => !(item.productId === productId && item.unitId === unitId));
}

export function setCartAllowSubstitute(
  items: readonly CartItem[],
  productId: string,
  unitId: string,
  allowSubstitute: boolean,
): CartItem[] {
  return items.map((item) =>
    item.productId === productId && item.unitId === unitId ? { ...item, allowSubstitute } : item,
  );
}

/** Joins saved cart items with the latest catalogue to compute live prices and availability. */
export function hydrateCart(items: readonly CartItem[], products: readonly PublicProduct[]): HydratedCartLine[] {
  return items.map((item) => {
    const product = products.find((p) => p.id === item.productId);
    const unit = product?.units.find((u) => u.id === item.unitId);
    const baseUnit = product?.units.find((u) => u.isBase) ?? product?.units[0];

    if (!product || !unit) {
      return {
        productId: item.productId,
        unitId: item.unitId,
        productName: item.fallbackName ?? 'Barang tidak lagi tersedia',
        unitName: item.fallbackUnit ?? 'satuan',
        baseUnitName: item.fallbackUnit ?? 'satuan',
        unitContent: '1',
        kind: null,
        weighed: false,
        quantity: item.quantity,
        allowSubstitute: item.allowSubstitute,
        available: false,
        unavailableReason: 'tidak_tersedia',
        normalUnitPrice: null,
        appliedUnitPrice: null,
        wholesale: null,
        wholesaleApplied: false,
        subtotal: 0,
      };
    }

    const weighed = isWeighedLine(product.kind, unit.isBase);
    if (!unit.available) {
      return {
        productId: item.productId,
        unitId: item.unitId,
        productName: product.name,
        unitName: unit.name,
        baseUnitName: baseUnit?.name ?? unit.name,
        unitContent: unit.content,
        kind: product.kind,
        weighed,
        quantity: item.quantity,
        allowSubstitute: item.allowSubstitute,
        available: false,
        unavailableReason: 'habis',
        normalUnitPrice: unit.price,
        appliedUnitPrice: unit.price,
        wholesale: unit.wholesale,
        wholesaleApplied: false,
        subtotal: 0,
      };
    }

    const wholesale = unit.wholesale ?? undefined;
    // Defensive: if a non-weighed item somehow had a fraction in storage, clamp to whole units.
    const safeQuantity = !weighed && parseQuantity(item.quantity) % 1000n !== 0n ? '1' : item.quantity;
    const priced = priceLine(safeQuantity, { price: unit.price, wholesale }, { weighed });

    return {
      productId: item.productId,
      unitId: item.unitId,
      productName: product.name,
      unitName: unit.name,
      baseUnitName: baseUnit?.name ?? unit.name,
      unitContent: unit.content,
      kind: product.kind,
      weighed,
      quantity: safeQuantity,
      allowSubstitute: item.allowSubstitute,
      available: true,
      unavailableReason: null,
      normalUnitPrice: unit.price,
      appliedUnitPrice: priced.unitPrice,
      wholesale: unit.wholesale,
      wholesaleApplied: priced.unitPrice < unit.price,
      subtotal: priced.total,
    };
  });
}

export function summarizeCart(lines: readonly HydratedCartLine[]): CartSummary {
  return {
    lineCount: lines.length,
    estimatedTotal: sumRupiah(lines.filter((line) => line.available).map((line) => line.subtotal)),
    hasWeighedItems: lines.some((line) => line.available && line.weighed),
    unavailableCount: lines.filter((line) => !line.available).length,
  };
}

function defaultStorage(): Storage | null {
  return typeof window === 'undefined' ? null : window.localStorage;
}

export function readStoredCart(slug: string, storage: Storage | null = defaultStorage()): CartItem[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(cartStorageKey(slug));
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const items: CartItem[] = [];
    for (const entry of parsed) {
      const checked = storedItemSchema.safeParse(entry);
      if (checked.success) items.push(checked.data);
    }
    return items;
  } catch {
    return [];
  }
}

export function writeStoredCart(slug: string, items: readonly CartItem[], storage: Storage | null = defaultStorage()): void {
  if (!storage) return;
  try {
    if (items.length === 0) {
      storage.removeItem(cartStorageKey(slug));
    } else {
      storage.setItem(cartStorageKey(slug), JSON.stringify(items));
    }
  } catch {
    // Quota exceeded or private mode: keep the cart in memory without breaking the page.
  }
}

export function clearStoredCart(slug: string, storage: Storage | null = defaultStorage()): void {
  if (!storage) return;
  try {
    storage.removeItem(cartStorageKey(slug));
  } catch {
    // Ignore storage errors.
  }
}
