/** Quick picks, empty form and the form built from an existing product. */
import { TOBACCO_UNITS, parseStock, type ProductKind } from '@bakulanku/shared';
import { parseAmountInput } from '@/lib/quantity-input';
import type { Product } from './list';
import { type UnitDraft, type ProductForm } from './form-types';

export const BASE_UNITS: Record<ProductKind, string[]> = {
  timbang: ['kg', 'ons', 'gram', 'liter'],
  satuan: ['ikat', 'butir', 'buah', 'biji', 'pak'],
  kemasan: ['pcs', 'sachet', 'bungkus', 'botol', 'kaleng'],
};

/** Quick picks for the base unit. Tobacco never gets a free-text unit. */
export function baseUnitChoices(kind: ProductKind, tobacco: boolean): string[] {
  return tobacco ? [...TOBACCO_UNITS] : BASE_UNITS[kind];
}

export const EXTRA_UNITS: { name: string; content?: string }[] = [
  { name: 'renceng', content: '10' }, { name: 'pak' }, { name: 'lusin', content: '12' }, { name: 'dus' },
  { name: 'karton' }, { name: 'sak' }, { name: 'slop', content: '10' },
];

/** Quick picks for extra selling units, with the usual content where there is one. */
export function extraUnitChoices(tobacco: boolean): { name: string; content?: string }[] {
  return tobacco ? EXTRA_UNITS.filter((u) => u.name === 'slop').concat({ name: 'dus' }) : EXTRA_UNITS;
}

let keySeed = 0;

export function newUnit(): UnitDraft {
  keySeed += 1;
  return { key: `baru-${keySeed}`, name: '', content: '', price: null, wholesale: null };
}

export function emptyForm(kind: ProductKind | null): ProductForm {
  return {
    kind, name: '', barcode: '', categoryId: '', unit: kind ? BASE_UNITS[kind][0]! : '', price: null, wholesale: null,
    tracksStock: kind === 'kemasan', isIngredient: false, serviceDurationHours: '', initialStock: '', minStock: '', units: [], isActive: true, inStock: true,
  };
}

export const toAmountText = (value: string | null | undefined) => (value ? value.replace('.', ',') : '');

export function formFromProduct(product: Product): ProductForm {
  const base = product.units.find((u) => u.isBase);
  return {
    kind: product.kind, name: product.name, barcode: product.barcode ?? '', categoryId: product.categoryId ?? '', unit: product.unit, price: product.price,
    wholesale: base?.wholesale ? { price: base.wholesale.price, minQuantity: toAmountText(base.wholesale.minQuantity) } : null,
    tracksStock: product.tracksStock, isIngredient: product.isIngredient,
    serviceDurationHours: product.serviceDurationHours ? String(product.serviceDurationHours) : '',
    initialStock: '', minStock: toAmountText(product.minStock),
    // Switched-off units stay hidden; adding one with the same name switches it back on.
    units: product.units.filter((u) => !u.isBase && u.isActive).map((u) => ({
      key: u.id, id: u.id, name: u.name, content: toAmountText(u.content), price: u.price,
      wholesale: u.wholesale ? { price: u.wholesale.price, minQuantity: toAmountText(u.wholesale.minQuantity) } : null,
    })),
    isActive: product.isActive, inStock: product.inStock,
  };
}

/** Price of a bigger unit if sold at the base price, e.g. 10 sachets of Rp1.500 = Rp15.000. */
export function suggestUnitPrice(basePrice: number | null, content: string): number | null {
  const parsed = parseAmountInput(content, { fractions: true });
  if (basePrice === null || !parsed.ok || parsed.value === null) return null;
  const thousandths = BigInt(basePrice) * parseStock(parsed.value);
  return Number((thousandths + 500n) / 1000n);
}
