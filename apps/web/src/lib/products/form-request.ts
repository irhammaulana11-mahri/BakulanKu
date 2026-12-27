/** Mapping of the product form to the create and patch requests. */
import { parseStock } from '@bakulanku/shared';
import type { Product } from './list';
import { type ProductBody, type ProductPatch, type WholesaleDraft, type UnitDraft, type ProductForm, type FormContext } from './form-types';
import { normalUnitName, isTracked, allowsFractions, amount } from './form-validation';

export function wholesaleBody(wholesale: WholesaleDraft | null, fractions: boolean) {
  if (!wholesale || wholesale.price === null) return null;
  const minQuantity = amount(wholesale.minQuantity, fractions);
  return minQuantity === null ? null : { price: wholesale.price, minQuantity };
}

export function unitFields(u: UnitDraft, fractions: boolean, withWholesale: boolean) {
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

export type ApiWholesale = { price: number; minQuantity: string } | null;

export const sameWholesale = (a: ApiWholesale, b: ApiWholesale) =>
  a === b || (a !== null && b !== null && a.price === b.price && parseStock(a.minQuantity) === parseStock(b.minQuantity));

export const sameAmount = (a: string | null, b: string | null) =>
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

export function unitChanges(form: ProductForm, product: Product, fractions: boolean, withWholesale: boolean) {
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
