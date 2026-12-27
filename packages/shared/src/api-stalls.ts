/** Multi-stall (lapak) lists, stock transfer, product copy and staff schemas. */
import { z } from 'zod';
import { GOODS_CATEGORIES } from './constants';
import { rupiahSchema } from './money';
import { GRANTABLE_PERMISSIONS } from './permissions';
import { phoneSchema } from './phone';
import { PRODUCT_KINDS } from './product';
import { slugSchema } from './slug';
import { stockBalanceSchema, stockQuantitySchema } from './units';
import { id, date, dateTime, name, positiveStock } from './api-base';
import { typedMarketText } from './api-auth';
import { maskedPhone } from './api-admin';

/* ---------- further stalls (feature 6) ---------- */
export const stallFields = {
  name, goodsCategory: z.enum(GOODS_CATEGORIES),
  /** Stall number in the market. */
  stall: z.string().trim().min(1).max(40).optional(),
  /** Defaults to the main stall's number. */
  phone: phoneSchema.optional(),
  /** Link of the stall; made from the name when left out. */
  slug: slugSchema.optional(),
};

/** A listed location (`marketId`), or one the owner types because it is not listed (`customMarketName` and `customMarketCity`): never both, never neither. */
export const stallByMarketId = z.strictObject({ ...stallFields, marketId: id });

export const stallByCustomMarket = z.strictObject({ ...stallFields, customMarketName: typedMarketText, customMarketCity: typedMarketText });

export const stallBody = z.union([stallByMarketId, stallByCustomMarket]);

export const stallItem = z.object({ storeId: id, slug: z.string(), name: z.string(), isMain: z.boolean(), asleep: z.boolean() });

/** `limit` is how many stalls the plan allows now, the main stall included. */
export const stallList = z.object({ items: z.array(stallItem), limit: z.int() });

/**
 * The cash report of every awake stall of one owner, added together, with each stall's own figures (main stall first).
 * Same period rules as the report of one stall. A sleeping stall (plan fell back) is left out.
 */
export const stallsCashReport = z.object({
  from: date, to: date, moneyIn: rupiahSchema, moneyOut: rupiahSchema, net: z.int(),
  stalls: z.array(z.object({ storeId: id, name: z.string(), isMain: z.boolean(), moneyIn: rupiahSchema, moneyOut: rupiahSchema, net: z.int() })),
});

/* ---------- stock transfer between an owner's stalls (RSP-2) ---------- */
/** Stock on hand in every awake stall of the owner, one block per stall (main stall first). `level` is the same rule as the stock banner. */
export const stallStockQuery = z.object({
  q: z.string().trim().max(60).optional(),
  /** `perhatian` keeps only goods that are out or running low. */
  level: z.enum(['semua', 'perhatian']).default('semua'),
});

export const stallStockItem = z.object({
  productId: id, name: z.string(), unit: z.string(), kind: z.enum(PRODUCT_KINDS), categoryName: z.string().nullable(),
  onHand: stockBalanceSchema, minimum: stockBalanceSchema.nullable(), level: z.enum(['ada', 'menipis', 'habis']),
});

export const stallStock = z.object({
  stalls: z.array(z.object({ storeId: id, name: z.string(), isMain: z.boolean(), items: z.array(stallStockItem), truncated: z.boolean() })),
});

export const transferBody = z.strictObject({
  fromStoreId: id, toStoreId: id, note: z.string().trim().max(300).optional(),
  items: z.array(z.strictObject({ fromProductId: id, toProductId: id, quantity: positiveStock })).min(1).max(50),
}).refine((b) => b.fromStoreId !== b.toStoreId, 'Lapak asal dan tujuan harus berbeda');

export const stockTransfer = z.object({
  id, number: z.int(), fromStoreId: id, fromStoreName: z.string(), toStoreId: id, toStoreName: z.string(), note: z.string().nullable(),
  status: z.enum(['selesai', 'dibatalkan']), createdAt: dateTime, createdByName: z.string(),
  cancelledAt: dateTime.nullable(), cancelReason: z.string().nullable(),
  items: z.array(z.object({
    fromProductId: id, toProductId: id, name: z.string(), toName: z.string(), unit: z.string(), quantity: stockQuantitySchema, costValue: rupiahSchema,
  })),
});

export const stockTransferList = z.object({ items: z.array(stockTransfer) });

/** Makes the same good in another stall of the owner (name, kind, unit; stock starts at zero, price is set there). The category is the destination's own. */
export const productCopyBody = z.strictObject({ fromStoreId: id, productId: id, toStoreId: id, categoryId: id.nullable() });

export const productCopyResult = z.object({ productId: id, name: z.string() });

/* ---------- staff accounts (employees) ---------- */
/**
 * An employee signs in with a WhatsApp code like everyone else. What they may do is the fixed everyday set plus the permissions
 * the owner switches on here (`GRANTABLE_PERMISSIONS`); nothing else can be granted. Only the owner manages employees (`karyawan.kelola`:
 * a fresh WhatsApp code is required and refused attempts are audited). The phone number is masked in every answer.
 */
export const staffGrants = z.strictObject(Object.fromEntries(GRANTABLE_PERMISSIONS.map((permission) => [permission, z.boolean().optional()])) as
  Record<(typeof GRANTABLE_PERMISSIONS)[number], z.ZodOptional<z.ZodBoolean>>);

export const staffMember = z.object({
  userId: id, name: z.string(), phone: maskedPhone,
  /** Every grantable permission, on or off, so a screen can show all switches. */
  grants: z.record(z.enum(GRANTABLE_PERMISSIONS), z.boolean()),
  createdAt: dateTime,
});

export const staffList = z.object({
  items: z.array(staffMember),
  /** How many employees the plan allows now (0 on Pemula), so a screen can say "1 dari 1". */
  limit: z.int().min(0),
});

export const staffCreateBody = z.strictObject({
  name: z.string().trim().min(2).max(100),
  phone: phoneSchema,
  grants: staffGrants.optional(),
});

export const staffUpdateBody = z.strictObject({ grants: staffGrants });
