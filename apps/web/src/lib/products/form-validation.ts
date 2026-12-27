/** Validation of the product form in plain words. */
import { LAUNDRY_DURATION_MAX_HOURS, LAUNDRY_DURATION_MIN_HOURS, TOBACCO_UNITS, parseStock } from '@bakulanku/shared';
import { parseAmountInput } from '@/lib/quantity-input';
import { type WholesaleDraft, type ProductForm, type FormContext, type FormErrors } from './form-types';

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

export const normalUnitName = (name: string) => name.trim().toLocaleLowerCase('id');

export const isTracked = (form: ProductForm) => form.kind === 'kemasan' || form.tracksStock || form.isIngredient;

export const allowsFractions = (form: ProductForm) => form.kind === 'timbang';

export function amount(text: string, fractions: boolean) {
  const parsed = parseAmountInput(text, { fractions });
  return parsed.ok ? parsed.value : null;
}

export function validateWholesale(errors: FormErrors, prefix: string, wholesale: WholesaleDraft, price: number | null, fractions: boolean) {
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
