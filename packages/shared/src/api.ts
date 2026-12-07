/**
 * Request and response shapes of the MVP API, shared by the server and the web app.
 * Money is whole rupiah (integer); quantities are decimal strings; times are ISO 8601.
 */
import { z } from 'zod';
import {
  CASH_DIRECTIONS, CASH_SOURCES, EXPENSE_CATEGORIES, GOODS_CATEGORIES, ORDER_ITEM_STATUSES, ORDER_SOURCES,
  OTP_LENGTH, PAYMENT_CHANNELS, PAYMENT_METHODS, PICKUP_CODE_LENGTH, REGISTRATION_STATUSES,
} from './constants';
import { rupiahSchema } from './money';
import { ORDER_STATUSES } from './order-status';
import { PERMISSIONS, STORE_ROLES } from './permissions';
import { phoneSchema } from './phone';
import { PLANS } from './plans';
import { UNITS, quantitySchema } from './quantity';
import { slugSchema } from './slug';

const id = z.uuid();
const date = z.iso.date();
const dateTime = z.iso.datetime({ offset: true });
const price = rupiahSchema.min(1);
const name = z.string().trim().min(2).max(80);
const note = z.string().trim().max(500);
const reason = z.string().trim().min(3).max(300);
const positiveQuantity = quantitySchema.refine((q) => /[1-9]/.test(q), 'Jumlah harus lebih dari nol');
const otpCode = z.string().regex(new RegExp(`^\\d{${OTP_LENGTH}}$`), 'Kode harus 6 angka');
const list = <T extends z.ZodType>(item: T) => z.object({ items: z.array(item), nextCursor: z.string().nullable() });
const page = { cursor: z.string().max(200).optional(), limit: z.coerce.number().int().min(1).max(100).default(30) };

export const errorSchema = z.object({ error: z.object({ code: z.string(), message: z.string() }) });

export const params = {
  slug: z.object({ slug: slugSchema }),
  orderId: z.object({ orderId: id }),
  registrationId: z.object({ registrationId: id }),
  storeId: z.object({ storeId: id }),
  storeOrder: z.object({ storeId: id, orderId: id }),
  storeProduct: z.object({ storeId: id, productId: id }),
  storeExpense: z.object({ storeId: id, expenseId: id }),
  storeCashEntry: z.object({ storeId: id, entryId: id }),
};

export const headers = {
  idempotency: z.object({ 'idempotency-key': z.string().min(8).max(100) }),
};

export const reasonBody = z.strictObject({ reason });

/* ---------- auth ---------- */
export const otpRequestBody = z.strictObject({ phone: phoneSchema });
export const otpSent = z.object({ resendAfterSeconds: z.int(), expiresInSeconds: z.int() });
export const otpVerifyBody = z.strictObject({ phone: phoneSchema, code: otpCode });
export const userSchema = z.object({ id, name: z.string(), phone: z.string(), isPlatformAdmin: z.boolean() });
export const sessionResponse = z.object({ user: userSchema });
export const meResponse = z.object({
  user: userSchema,
  stores: z.array(z.object({
    storeId: id, slug: z.string(), name: z.string(), role: z.enum(STORE_ROLES),
    permissions: z.array(z.enum(PERMISSIONS)),
    plan: z.enum(PLANS), trialEndsAt: dateTime.nullable(),
  })),
});

/* ---------- markets and merchant registration ---------- */
export const marketList = z.object({ items: z.array(z.object({ id, name: z.string(), city: z.string() })) });
export const registrationBody = z.strictObject({
  name, phone: phoneSchema, storeName: name, marketId: id,
  goodsCategory: z.enum(GOODS_CATEGORIES), referralCode: z.string().trim().max(20).optional(),
});
export const registrationCreated = otpSent.extend({ registrationId: id });
export const registrationVerifyBody = z.strictObject({ code: otpCode });
export const registrationStatus = z.object({
  status: z.enum(REGISTRATION_STATUSES), storeName: z.string(), rejectionReason: z.string().nullable(),
});
export const adminRegistrationQuery = z.object({
  status: z.enum(REGISTRATION_STATUSES).default('menunggu_verifikasi'), ...page,
});
export const adminRegistrationList = list(z.object({
  id, name: z.string(), phone: z.string(), storeName: z.string(), marketName: z.string(),
  goodsCategory: z.enum(GOODS_CATEGORIES), referralCode: z.string().nullable(),
  status: z.enum(REGISTRATION_STATUSES), otpVerifiedAt: dateTime.nullable(), createdAt: dateTime,
}));
export const approveBody = z.strictObject({ slug: slugSchema });
export const approveResponse = z.object({ storeId: id });

/* ---------- public catalogue ---------- */
export const publicStore = z.object({
  id, slug: z.string(), name: z.string(), stall: z.string().nullable(), marketName: z.string().nullable(),
  phone: z.string(),
  openingHours: z.object({ open: z.string(), close: z.string(), days: z.array(z.int()) }).nullable(),
  isAcceptingOrders: z.boolean(),
});
export const publicProductList = z.object({
  items: z.array(z.object({
    id, name: z.string(), category: z.string(), unit: z.enum(UNITS),
    price, priceDate: date, inStock: z.boolean(),
  })),
});

/* ---------- orders ---------- */
export const createOrderBody = z.strictObject({
  buyerName: name,
  buyerPhone: phoneSchema,
  source: z.enum(['web', 'whatsapp']).default('web'),
  /** null means "secepatnya" */
  pickupAt: dateTime.nullable().default(null),
  note: note.optional(),
  // Prices are never accepted from the client.
  items: z.array(z.strictObject({ productId: id, quantity: positiveQuantity })).min(1).max(50),
});
export const orderItem = z.object({
  id, productId: id.nullable(), productName: z.string(), unit: z.enum(UNITS),
  requestedQuantity: quantitySchema, finalQuantity: quantitySchema.nullable(),
  unitPrice: rupiahSchema, estimatedSubtotal: rupiahSchema, finalSubtotal: rupiahSchema.nullable(),
  status: z.enum(ORDER_ITEM_STATUSES),
});
export const order = z.object({
  id, number: z.string(), status: z.enum(ORDER_STATUSES), storeName: z.string(), buyerName: z.string(),
  source: z.enum(ORDER_SOURCES), paymentMethod: z.enum(PAYMENT_METHODS),
  pickupAt: dateTime.nullable(), note: z.string().nullable(),
  estimatedTotal: rupiahSchema, finalTotal: rupiahSchema.nullable(),
  /** Only set while the order is waiting to be picked up. */
  pickupCode: z.string().nullable(),
  items: z.array(orderItem),
  history: z.array(z.object({ status: z.enum(ORDER_STATUSES), at: dateTime })),
  createdAt: dateTime,
});
export const merchantOrder = order.extend({ buyerPhone: z.string() });
export const orderCreated = z.object({ order, trackingToken: z.string() });
export const orderQuery = z.object({ status: z.enum(ORDER_STATUSES).optional(), ...page });
export const merchantOrderList = list(merchantOrder);
export const confirmPriceBody = z.strictObject({
  // Every item of the order must be listed exactly once.
  items: z.array(z.discriminatedUnion('status', [
    z.strictObject({ itemId: id, status: z.literal('tersedia'), finalQuantity: positiveQuantity }),
    z.strictObject({ itemId: id, status: z.literal('habis') }),
    z.strictObject({ itemId: id, status: z.literal('diganti'), productId: id, finalQuantity: positiveQuantity }),
  ])).min(1).max(50),
});
export const orderStatusBody = z.strictObject({ status: z.enum(['disiapkan', 'siap_diambil']) });
export const pickupBody = z.strictObject({
  code: z.string().regex(new RegExp(`^\\d{${PICKUP_CODE_LENGTH}}$`), 'Kode ambil harus 4 angka'),
  /** How the buyer paid at the stall. */
  paymentChannel: z.enum(PAYMENT_CHANNELS).exclude(['qris_online']),
});

/* ---------- products and daily prices ---------- */
export const productBody = z.strictObject({ name, category: z.string().trim().min(1).max(40), unit: z.enum(UNITS), price });
export const productPatchBody = z.strictObject({
  name, category: z.string().trim().min(1).max(40), isActive: z.boolean(), inStock: z.boolean(),
}).partial();
export const product = z.object({
  id, name: z.string(), category: z.string(), unit: z.enum(UNITS),
  isActive: z.boolean(), inStock: z.boolean(), price: price.nullable(),
});
export const productList = z.object({ items: z.array(product) });
export const dailyPriceList = z.object({
  date,
  items: z.array(z.object({
    productId: id, name: z.string(), unit: z.enum(UNITS),
    price: price.nullable(), previousPrice: price.nullable(), checkedToday: z.boolean(),
  })),
});
export const dailyPriceBody = z.strictObject({
  // Sending an unchanged price marks it as checked today.
  items: z.array(z.strictObject({ productId: id, price })).min(1).max(200),
});

/* ---------- expenses and cash book ---------- */
export const dateRangeQuery = z.object({ from: date.optional(), to: date.optional(), ...page });
export const dateQuery = z.object({ date: date.optional() });
export const expenseBody = z.strictObject({
  category: z.enum(EXPENSE_CATEGORIES), amount: price, note: note.optional(), date: date.optional(),
});
export const expense = z.object({
  id, category: z.enum(EXPENSE_CATEGORIES), amount: price, note: z.string().nullable(), date,
  voidedAt: dateTime.nullable(), createdAt: dateTime,
});
export const expenseList = list(expense);
export const cashEntry = z.object({
  id, direction: z.enum(CASH_DIRECTIONS), amount: price, source: z.enum(CASH_SOURCES),
  channel: z.enum(PAYMENT_CHANNELS).nullable(), orderId: id.nullable(), expenseId: id.nullable(),
  reversesId: id.nullable(), description: z.string().nullable(), date, createdAt: dateTime,
});
export const cashEntryList = list(cashEntry);
export const cashSummary = z.object({
  date, moneyIn: rupiahSchema, moneyOut: rupiahSchema, net: z.int(), unpaidOrders: rupiahSchema,
});
