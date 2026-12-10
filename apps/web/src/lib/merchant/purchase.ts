import type { RequestInput, ResponseOf } from '@/lib/api';
import { parseAmountInput } from '@/lib/quantity-input';

export type Product = ResponseOf<'listProducts'>['items'][number];
export type PurchaseSummary = ResponseOf<'listPurchases'>['items'][number];
export type PurchaseDetail = ResponseOf<'getPurchase'>;
export type PurchaseBody = RequestInput<'addPurchase'>['body'];

export interface LineForm { productId: string; unitId: string; quantity: string; totalCost: number | null }
export interface PurchaseForm { supplierId: string; newSupplier: string; date: string; note: string; lines: LineForm[] }
export interface PurchaseErrors { lines: Record<number, { product?: string; quantity?: string; cost?: string }>; form?: string; date?: string }

export const emptyLine = (): LineForm => ({ productId: '', unitId: '', quantity: '', totalCost: null });

/** Goods whose stock is kept can be bought; tobacco is never sold online but may still be bought for the till, so it stays listed. */
export const purchasable = (products: readonly Product[]) => products.filter((p) => p.tracksStock && p.isActive);

export function validatePurchase(form: PurchaseForm, products: readonly Product[], today: string): PurchaseErrors {
  const errors: PurchaseErrors = { lines: {} };
  if (!form.date || form.date <= '2000-01-01') errors.date = 'Isi tanggal kulakan.';
  else if (form.date > today) errors.date = 'Tanggal tidak boleh lewat dari hari ini.';
  if (form.note.trim().length > 500) errors.form = 'Catatan terlalu panjang (paling banyak 500 huruf).';
  if (form.newSupplier.trim().length > 100) errors.form = 'Nama pemasok terlalu panjang.';
  if (form.lines.length > 50) errors.form = 'Satu kulakan paling banyak 50 barang.';
  if (form.lines.length === 0 && !errors.form) errors.form = 'Tambahkan minimal satu barang.';
  const seen = new Set<string>();
  form.lines.forEach((line, index) => {
    const found: NonNullable<PurchaseErrors['lines'][number]> = {};
    const product = products.find((p) => p.id === line.productId);
    if (!product) found.product = 'Pilih barang.';
    else if (seen.has(product.id)) found.product = 'Barang ini sudah ada di daftar. Gabungkan jumlahnya.';
    else seen.add(product.id);
    const quantity = parseAmountInput(line.quantity, { fractions: product?.kind === 'timbang' });
    if (!quantity.ok) found.quantity = quantity.error;
    else if (quantity.value !== null && quantity.value.split('.')[0]!.length > 7) found.quantity = 'Jumlah terlalu besar.';
    else if (quantity.value === null || !/[1-9]/.test(quantity.value)) found.quantity = 'Isi jumlah yang dibeli.';
    if (line.totalCost === null || line.totalCost < 1) found.cost = 'Isi total harga beli.';
    if (Object.keys(found).length) errors.lines[index] = found;
  });
  return errors;
}

export const hasErrors = (e: PurchaseErrors) => Boolean(e.form || e.date || Object.keys(e.lines).length);

export function buildPurchaseBody(form: PurchaseForm, supplierId: string | null): PurchaseBody {
  return {
    ...(supplierId ? { supplierId } : {}),
    date: form.date,
    ...(form.note.trim() ? { note: form.note.trim() } : {}),
    items: form.lines.map((line) => {
      const quantity = parseAmountInput(line.quantity, { fractions: true });
      return {
        productId: line.productId, ...(line.unitId ? { unitId: line.unitId } : {}),
        quantity: quantity.ok && quantity.value ? quantity.value : '0', totalCost: line.totalCost!,
      };
    }),
  };
}

export const totalOf = (form: PurchaseForm) => form.lines.reduce((sum, line) => sum + (line.totalCost ?? 0), 0);
