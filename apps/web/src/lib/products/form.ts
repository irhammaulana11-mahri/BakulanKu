/** Add/edit product form: quick picks, validation in plain words, and mapping to the API request. */
import {
  LAUNDRY_DURATION_MAX_HOURS, LAUNDRY_DURATION_MIN_HOURS, TOBACCO_UNITS, apiSchema, parseStock, type ProductKind,
} from '@bakulanku/shared';
import type { z } from 'zod';
import { parseAmountInput } from '@/lib/quantity-input';
import type { MerchantAccess } from '@/lib/merchant/access';
import type { Product } from './list';

export type ProductBody = z.input<typeof apiSchema.productBody>;
export type ProductPatch = z.input<typeof apiSchema.productPatchBody>;

export interface WholesaleDraft {
  price: number | null;
  /** As typed, e.g. "12" or "2,5". */
  minQuantity: string;
}

export interface UnitDraft {
  /** React key; stable while editing. */
  key: string;
  /** Set for a unit that already exists. */
  id?: string;
  name: string;
  /** Base units in one of this unit, as typed. */
  content: string;
  price: number | null;
  wholesale: WholesaleDraft | null;
}

export interface ProductForm {
  kind: ProductKind | null;
  name: string;
  barcode: string;
  /** '' means no category. */
  categoryId: string;
  unit: string;
  price: number | null;
  wholesale: WholesaleDraft | null;
  /** Always on for packaged goods. */
  tracksStock: boolean;
  /** A raw material of recipes: never sold, so no price; its stock is always kept. */
  isIngredient: boolean;
  /** Optional service duration in hours (1-720) for laundry services. */
  serviceDurationHours: string;
  initialStock: string;
  minStock: string;
  units: UnitDraft[];
  isActive: boolean;
  inStock: boolean;
}

export interface FormContext {
  access: Pick<MerchantAccess, 'multiUnit' | 'wholesale' | 'lowStockAlert'>;
  /** Tobacco category chosen, or the product already is tobacco (that cannot be undone). */
  tobacco: boolean;
}

export type FormErrors = Record<string, string>;

export const MESSAGES = {
  kind: 'Pilih jenis barang dulu',
  name: 'Nama barang minimal 2 huruf',
  barcodeMin: 'Kode barcode/QR minimal 4 karakter',
  barcodeMax: 'Kode barcode/QR maksimal 64 karakter',
  unit: 'Pilih satuan',
  tobaccoUnit: 'Rokok hanya boleh dijual per bungkus, slop, atau dus',
  price: 'Isi harga jual',
  unitName: 'Isi nama satuan',
  duplicateUnit: 'Nama satuan tidak boleh sama',
  content: 'Isi harus lebih dari 0',
  unitPrice: 'Isi harga',
  wholesalePrice: 'Isi harga grosir',
  wholesaleCheaper: 'Harga grosir harus lebih murah dari harga biasa',
  wholesaleMin: 'Isi jumlah minimal',
  wholesaleMinZero: 'Jumlah minimal harus lebih dari 0',
  serviceDurationHours: `Isi durasi antara ${LAUNDRY_DURATION_MIN_HOURS} sampai ${LAUNDRY_DURATION_MAX_HOURS} jam`,
} as const;

const BASE_UNITS: Record<ProductKind, string[]> = {
  timbang: ['kg', 'ons', 'gram', 'liter'],
  satuan: ['ikat', 'butir', 'buah', 'biji', 'pak'],
  kemasan: ['pcs', 'sachet', 'bungkus', 'botol', 'kaleng'],
};

/** Quick picks for the base unit. Tobacco never gets a free-text unit. */
export function baseUnitChoices(kind: ProductKind, tobacco: boolean): string[] {
  return tobacco ? [...TOBACCO_UNITS] : BASE_UNITS[kind];
}

const EXTRA_UNITS: { name: string; content?: string }[] = [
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

const toAmountText = (value: string | null | undefined) => (value ? value.replace('.', ',') : '');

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

const normalUnitName = (name: string) => name.trim().toLocaleLowerCase('id');
const isTracked = (form: ProductForm) => form.kind === 'kemasan' || form.tracksStock || form.isIngredient;
const allowsFractions = (form: ProductForm) => form.kind === 'timbang';

function amount(text: string, fractions: boolean) {
  const parsed = parseAmountInput(text, { fractions });
  return parsed.ok ? parsed.value : null;
}

function validateWholesale(errors: FormErrors, prefix: string, wholesale: WholesaleDraft, price: number | null, fractions: boolean) {
  if (wholesale.price === null) errors[`${prefix}.price`] = MESSAGES.wholesalePrice;
  else if (price !== null && wholesale.price >= price) errors[`${prefix}.price`] = MESSAGES.wholesaleCheaper;
  const min = parseAmountInput(wholesale.minQuantity, { fractions });
  if (!min.ok) errors[`${prefix}.minQuantity`] = min.error;
  else if (min.value === null) errors[`${prefix}.minQuantity`] = MESSAGES.wholesaleMin;
  else if (parseStock(min.value) === 0n) errors[`${prefix}.minQuantity`] = MESSAGES.wholesaleMinZero;
}

/** Field errors keyed by field ("name", "units.0.price", "wholesale.minQuantity"). Empty when valid. */
export function validateProductForm(form: ProductForm, { access, tobacco }: FormContext): FormErrors {
  const errors: FormErrors = {};
  if (!form.kind) return { kind: MESSAGES.kind };
  const tobaccoUnits: readonly string[] = TOBACCO_UNITS;
  if (form.name.trim().length < 2) errors.name = MESSAGES.name;
  const trimmedBarcode = form.barcode.trim();
  if (trimmedBarcode.length > 0 && trimmedBarcode.length < 4) errors.barcode = MESSAGES.barcodeMin;
  else if (trimmedBarcode.length > 64) errors.barcode = MESSAGES.barcodeMax;
  const unit = normalUnitName(form.unit);
  if (!unit) errors.unit = MESSAGES.unit;
  else if (tobacco && !tobaccoUnits.includes(unit)) errors.unit = MESSAGES.tobaccoUnit;
  if (!form.isIngredient && (form.price === null || form.price < 1)) errors.price = MESSAGES.price;
  if (!form.isIngredient && form.serviceDurationHours.trim() !== '') {
    const raw = form.serviceDurationHours.trim();
    const num = /^\d+$/.test(raw) ? Number(raw) : NaN;
    if (!Number.isSafeInteger(num) || num < LAUNDRY_DURATION_MIN_HOURS || num > LAUNDRY_DURATION_MAX_HOURS) {
      errors.serviceDurationHours = MESSAGES.serviceDurationHours;
    }
  }

  if (isTracked(form)) {
    for (const field of ['initialStock', 'minStock'] as const) {
      if (field === 'minStock' && !access.lowStockAlert) continue;
      const parsed = parseAmountInput(form[field], { fractions: allowsFractions(form) });
      if (!parsed.ok) errors[field] = parsed.error;
    }
  }
  if (access.wholesale && form.wholesale && !form.isIngredient) {
    validateWholesale(errors, 'wholesale', form.wholesale, form.price, allowsFractions(form));
  }
  if (access.multiUnit && !form.isIngredient) {
    const seen = new Set([unit]);
    form.units.forEach((u, i) => {
      const name = normalUnitName(u.name);
      if (!name) errors[`units.${i}.name`] = MESSAGES.unitName;
      else if (tobacco && !tobaccoUnits.includes(name)) errors[`units.${i}.name`] = MESSAGES.tobaccoUnit;
      else if (seen.has(name)) errors[`units.${i}.name`] = MESSAGES.duplicateUnit;
      seen.add(name);
      const content = parseAmountInput(u.content, { fractions: allowsFractions(form) });
      if (!content.ok) errors[`units.${i}.content`] = content.error;
      else if (content.value === null || parseStock(content.value) === 0n) errors[`units.${i}.content`] = MESSAGES.content;
      if (u.price === null || u.price < 1) errors[`units.${i}.price`] = MESSAGES.unitPrice;
      // Wholesale per unit is counted in that unit (whole dus, whole sak).
      if (access.wholesale && u.wholesale) validateWholesale(errors, `units.${i}.wholesale`, u.wholesale, u.price, false);
    });
  }
  return errors;
}

function wholesaleBody(wholesale: WholesaleDraft | null, fractions: boolean) {
  if (!wholesale || wholesale.price === null) return null;
  const minQuantity = amount(wholesale.minQuantity, fractions);
  return minQuantity === null ? null : { price: wholesale.price, minQuantity };
}

function unitFields(u: UnitDraft, fractions: boolean, withWholesale: boolean) {
  const wholesale = withWholesale ? wholesaleBody(u.wholesale, false) : null;
  return {
    name: normalUnitName(u.name), content: amount(u.content, fractions) ?? '0', price: u.price ?? 0,
    ...(wholesale && { wholesale }),
  };
}

/** Request for POST .../products. Leaves out what the plan does not include. Call after validation. */
export function toCreateBody(form: ProductForm, { access }: FormContext): ProductBody {
  const kind = form.kind!;
  const fractions = allowsFractions(form);
  const body: ProductBody = {
    name: form.name.trim(), kind, unit: normalUnitName(form.unit),
    ...(form.isIngredient ? { isIngredient: true, tracksStock: true } : { price: form.price ?? 0 }),
    ...(form.categoryId && { categoryId: form.categoryId }),
    ...(form.barcode.trim() && { barcode: form.barcode.trim() }),
    ...(!form.isIngredient && form.serviceDurationHours.trim() !== ''
      ? { serviceDurationHours: Number(form.serviceDurationHours.trim()) }
      : {}),
  };
  const wholesale = access.wholesale && !form.isIngredient ? wholesaleBody(form.wholesale, fractions) : null;
  if (wholesale) body.wholesale = wholesale;
  if (kind !== 'kemasan' && form.tracksStock) body.tracksStock = true;
  if (isTracked(form)) {
    const initialStock = amount(form.initialStock, fractions);
    if (initialStock !== null && parseStock(initialStock) > 0n) body.initialStock = initialStock;
    const minStock = access.lowStockAlert ? amount(form.minStock, fractions) : null;
    if (minStock !== null) body.minStock = minStock;
  }
  if (access.multiUnit && !form.isIngredient && form.units.length > 0) {
    body.units = form.units.map((u) => unitFields(u, fractions, access.wholesale));
  }
  return body;
}

type ApiWholesale = { price: number; minQuantity: string } | null;
const sameWholesale = (a: ApiWholesale, b: ApiWholesale) =>
  a === b || (a !== null && b !== null && a.price === b.price && parseStock(a.minQuantity) === parseStock(b.minQuantity));
const sameAmount = (a: string | null, b: string | null) =>
  a === b || (a !== null && b !== null && parseStock(a) === parseStock(b));

/**
 * Request for PATCH .../products/:id with only what changed; null when nothing did. Units and
 * wholesale are left alone when the plan no longer has them, so a downgraded store can still edit.
 */
export function toPatchBody(form: ProductForm, product: Product, { access }: FormContext): ProductPatch | null {
  const kind = form.kind!;
  const fractions = allowsFractions(form);
  const patch: ProductPatch = {};
  if (form.name.trim() !== product.name) patch.name = form.name.trim();
  if ((form.barcode.trim() || null) !== (product.barcode ?? null)) patch.barcode = form.barcode.trim() || null;
  if ((form.categoryId || null) !== product.categoryId) patch.categoryId = form.categoryId || null;
  if (kind !== product.kind) patch.kind = kind;
  if (form.isIngredient !== product.isIngredient) patch.isIngredient = form.isIngredient;
  if (!form.isIngredient && form.price !== null && (form.price !== product.price || patch.kind)) patch.price = form.price;
  if (form.isActive !== product.isActive) patch.isActive = form.isActive;
  if (form.inStock !== product.inStock) patch.inStock = form.inStock;
  if (kind !== 'kemasan' && !form.isIngredient && form.tracksStock !== product.tracksStock) patch.tracksStock = form.tracksStock;
  const nextDuration = form.isIngredient || form.serviceDurationHours.trim() === ''
    ? null
    : Number(form.serviceDurationHours.trim());
  if (nextDuration !== (product.serviceDurationHours ?? null)) {
    patch.serviceDurationHours = nextDuration;
  }

  const base = product.units.find((u) => u.isBase);
  if (access.wholesale && !form.isIngredient) {
    const wholesale = wholesaleBody(form.wholesale, fractions);
    if (!sameWholesale(wholesale, base?.wholesale ?? null)) patch.wholesale = wholesale;
  }
  if (access.lowStockAlert && isTracked(form)) {
    const minStock = amount(form.minStock, fractions);
    if (!sameAmount(minStock, product.minStock)) patch.minStock = minStock;
  }
  if (access.multiUnit && !form.isIngredient) {
    const units = unitChanges(form, product, fractions, access.wholesale);
    if (units.length > 0) patch.units = units;
  }
  return Object.keys(patch).length > 0 ? patch : null;
}

function unitChanges(form: ProductForm, product: Product, fractions: boolean, withWholesale: boolean) {
  const extras = product.units.filter((u) => !u.isBase);
  const changes: NonNullable<ProductPatch['units']> = [];
  const kept = new Set<string>();
  for (const draft of form.units) {
    const fields = unitFields(draft, fractions, withWholesale);
    const original = draft.id
      ? extras.find((u) => u.id === draft.id)
      : extras.find((u) => !u.isActive && u.name === fields.name);
    if (!original) {
      changes.push(fields);
      continue;
    }
    kept.add(original.id);
    const wholesale = withWholesale ? wholesaleBody(draft.wholesale, false) : original.wholesale;
    const wholesaleChanged = !sameWholesale(wholesale, original.wholesale);
    const changed = !original.isActive || fields.name !== original.name || fields.price !== original.price
      || !sameAmount(fields.content, original.content) || wholesaleChanged;
    if (!changed) continue;
    changes.push({
      id: original.id, name: fields.name, content: fields.content, price: fields.price,
      ...(wholesaleChanged && { wholesale }),
      ...(!original.isActive && { isActive: true }),
    });
  }
  for (const removed of extras.filter((u) => u.isActive && !kept.has(u.id))) {
    changes.push({ id: removed.id, name: removed.name, content: removed.content, price: removed.price ?? 1, isActive: false });
  }
  return changes;
}
