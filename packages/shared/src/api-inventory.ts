/** Stock movements, suppliers, purchases, customers, credit (bon) and stock take schemas. */
import { z } from 'zod';
import { RECEIVABLE_KINDS, STOCK_MOVEMENT_KINDS } from './constants';
import { rupiahSchema } from './money';
import { phoneSchema } from './phone';
import { stockBalanceSchema, stockQuantitySchema } from './units';
import { id, date, dateTime, price, note, reason, positiveQuantity, positiveStock, distinct, list, page } from './api-base';
import { maskedPhone } from './api-admin';

/* ---------- stock ---------- */
export const stockMovementQuery = z.object({ ...page });

export const stockMovement = z.object({
  id, kind: z.enum(STOCK_MOVEMENT_KINDS), quantity: stockBalanceSchema, reason: z.string().nullable(),
  orderNumber: z.string().nullable(), recordedByName: z.string().nullable(), createdAt: dateTime,
});

export const stockMovementList = list(stockMovement);

/**
 * The stock report of a period (at most `CASH_REPORT_MAX_DAYS` days, days of the store's own timezone): per product what the shelf held
 * at the start, what came in, what left by sale, what was written off as damaged, the signed corrections (stock counts, a sale taken back),
 * and what it held at the end. Quantities in the base unit. Quantities only: the cost of goods is not shown to those who may see stock.
 */
export const stockReport = z.object({
  from: date, to: date,
  items: z.array(z.object({
    productId: id, name: z.string(), unit: z.string(),
    opening: stockBalanceSchema, received: stockBalanceSchema, sold: stockBalanceSchema, damaged: stockBalanceSchema,
    adjustment: stockBalanceSchema, closing: stockBalanceSchema,
  })),
});

export const stockChange = { productId: id, reason };

/** Quantities in base units. Sales take stock out by themselves, so `keluar` is not accepted. */
export const stockAdjustmentBody = z.discriminatedUnion('kind', [
  z.strictObject({ ...stockChange, kind: z.literal('masuk'), quantity: positiveStock }),
  z.strictObject({ ...stockChange, kind: z.literal('rusak'), quantity: positiveStock }),
  z.strictObject({ ...stockChange, kind: z.literal('penyesuaian'), countedQuantity: stockQuantitySchema }),
]);

export const stockAdjustmentResult = z.object({
  stock: stockBalanceSchema,
  /** Null when the count already matched. */
  movement: stockMovement.nullable(),
});

/* ---------- suppliers and purchases (feature 4) ---------- */
export const supplierBody = z.strictObject({ name: z.string().trim().min(1).max(100), phone: phoneSchema.optional(), note: note.optional() });

export const supplierPatchBody = z.strictObject({
  name: z.string().trim().min(1).max(100).optional(),
  /** `null` takes the number away. */
  phone: phoneSchema.nullable().optional(),
  note: note.nullable().optional(),
  isActive: z.boolean().optional(),
}).refine((body) => Object.keys(body).length > 0, 'Isi minimal satu perubahan');

/** The number is masked: it is the seller's personal data, and only the owner who typed it needs it to be recognised. */
export const supplier = z.object({ id, name: z.string(), phone: maskedPhone.nullable(), note: z.string().nullable(), isActive: z.boolean() });

export const supplierList = list(supplier);

export const supplierQuery = z.object({ ...page, includeInactive: z.enum(['true', 'false']).default('false') });

/**
 * One purchase of goods. The quantity is in `unitId` when given (for example 2 dus), otherwise in the base unit; the server turns it into
 * base units. `totalCost` is what was paid for that line in all: the cost per unit is worked out, never typed. The server adds the stock
 * in, the expense "kulakan" and the cash entry in one transaction.
 */
export const purchaseLineBody = z.strictObject({ productId: id, unitId: id.optional(), quantity: positiveQuantity, totalCost: price });

export const purchaseBody = z.strictObject({
  supplierId: id.nullable().optional(),
  date: date.optional(),
  note: note.optional(),
  items: z.array(purchaseLineBody).min(1).max(50).refine((lines) => distinct(lines.map((line) => line.productId)), 'Satu barang hanya boleh sekali dalam satu kulakan'),
});

export const purchaseItem = z.object({
  productId: id, productName: z.string(), unit: z.string(),
  /** In base units. */
  quantity: stockBalanceSchema, cost: rupiahSchema,
});

export const purchase = z.object({
  id, date, total: rupiahSchema, note: z.string().nullable(),
  supplier: z.object({ id, name: z.string() }).nullable(),
  items: z.array(purchaseItem), voidedAt: dateTime.nullable(), createdAt: dateTime,
});

export const purchaseSummary = z.object({
  id, date, total: rupiahSchema, supplierName: z.string().nullable(), itemCount: z.int(), voidedAt: dateTime.nullable(),
});

export const purchaseList = list(purchaseSummary);

/* ---------- customer credit ("bon", feature 5) ---------- */
export const customerBody = z.strictObject({
  name: z.string().trim().min(1).max(100), phone: phoneSchema.optional(),
  /** Most the customer may owe at once; left out means no limit. */
  creditLimit: price.optional(),
});

export const customerPatchBody = z.strictObject({
  name: z.string().trim().min(1).max(100).optional(),
  /** `null` takes the number away (no reminders then). */
  phone: phoneSchema.nullable().optional(),
  /** `null` takes the limit away. */
  creditLimit: price.nullable().optional(),
  remindersOn: z.boolean().optional(),
  isActive: z.boolean().optional(),
}).refine((body) => Object.keys(body).length > 0, 'Isi minimal satu perubahan');

/** The number is masked: the owner typed it, and only needs to recognise it. `balance` is what the customer owes now. */
export const customer = z.object({
  id, name: z.string(), phone: maskedPhone.nullable(), creditLimit: rupiahSchema.nullable(),
  remindersOn: z.boolean(), isActive: z.boolean(), balance: z.int(),
});

export const customerQuery = z.object({
  q: z.string().trim().max(60).optional(), includeInactive: z.enum(['true', 'false']).default('false'),
  onlyOwing: z.enum(['true', 'false']).default('false'), ...page,
});

export const customerList = list(customer);

export const creditEntry = z.object({
  id, kind: z.enum(RECEIVABLE_KINDS), amount: rupiahSchema, note: z.string().nullable(), reversesId: id.nullable(),
  orderNumber: z.string().nullable(), recordedByName: z.string().nullable(), createdAt: dateTime,
});

/** A bon given (goods taken now, paid later) or a payment toward it. Answers with the customer, balance updated. */
export const debtBody = z.strictObject({ amount: price, note: note.optional() });

export const paymentBody = z.strictObject({ amount: price, note: note.optional() });

export const creditEntryQuery = z.object({ ...page });

export const creditEntryList = list(creditEntry);

/* ---------- stock count ("stok opname", feature 4) ---------- */
export const stockTakeBody = z.strictObject({ note: note.optional() });

/** What was physically counted; a product not mentioned is left as it was. */
export const stockTakeCountBody = z.strictObject({
  counts: z.array(z.strictObject({ productId: id, counted: stockQuantitySchema })).min(1).max(100)
    .refine((rows) => distinct(rows.map((row) => row.productId)), 'Satu barang hanya boleh sekali'),
});

export const stockTakeLine = z.object({
  productId: id, productName: z.string(), unit: z.string(),
  /** What the books said when the count started. */
  recorded: stockBalanceSchema, counted: stockBalanceSchema.nullable(),
  /** Counted minus recorded; null until counted. */
  difference: stockBalanceSchema.nullable(),
  /** What finishing really changed in stock (sales during the count are taken into account); null until finished. */
  adjustment: stockBalanceSchema.nullable(),
});

export const stockTakeSummary = z.object({
  id, date, status: z.enum(['berjalan', 'selesai']), note: z.string().nullable(), recordedByName: z.string().nullable(),
  lineCount: z.int(), countedCount: z.int(), finishedAt: dateTime.nullable(),
});

export const stockTake = stockTakeSummary.extend({ lines: z.array(stockTakeLine) });

export const stockTakeList = list(stockTakeSummary);
