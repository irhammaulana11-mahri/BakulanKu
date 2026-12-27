/** Errors, headers, sign-in, OTP, sessions, public registration and admin login schemas. */
import { z } from 'zod';
import { GOODS_CATEGORIES, REGISTRATION_STATUSES, WA_GATEWAY_IDS, PROOF_MAX_BYTES } from './constants';
import { PERMISSIONS, STORE_ROLES } from './permissions';
import { phoneSchema } from './phone';
import { PLANS } from './plans';
import { slugSchema } from './slug';
import { id, date, dateTime, name, reason, otpCode } from './api-base';

export const errorSchema = z.object({ error: z.object({ code: z.string(), message: z.string() }) });

export const params = {
  adminInvoice: z.object({ targetStoreId: id, invoiceId: id }),
  slug: z.object({ slug: slugSchema }),
  orderId: z.object({ orderId: id }),
  registrationId: z.object({ registrationId: id }),
  sessionId: z.object({ sessionId: id }),
  adminStoreId: z.object({ targetStoreId: id }),
  adminBackup: z.object({ backupId: id }),
  adminStoreReview: z.object({ targetStoreId: id, reviewId: id }),
  adminUserId: z.object({ userId: id }),
  storeId: z.object({ storeId: id }),
  storeShift: z.object({ storeId: id, shiftId: id }),
  storeTransfer: z.object({ storeId: id, transferId: id }),
  waGateway: z.object({ gatewayId: z.enum(WA_GATEWAY_IDS) }),
  storeStaff: z.object({ storeId: id, staffUserId: id }),
  storeOrder: z.object({ storeId: id, orderId: id }),
  storeProduct: z.object({ storeId: id, productId: id }),
  storeProductPhoto: z.object({ storeId: id, productId: id, photoId: id }),
  storePlanRequest: z.object({ storeId: id, requestId: id }),
  storeOrderProof: z.object({ storeId: id, orderId: id, proofId: id }),
  storeBlocked: z.object({ storeId: id, blockedId: id }),
  storeWorker: z.object({ storeId: id, workerId: id }),
  storeWorkerDate: z.object({ storeId: id, workerId: id, date }),
  orderProof: z.object({ orderId: id, proofId: id }),
  adminPlanRequest: z.object({ requestId: id }),
  storePlanProof: z.object({ storeId: id, requestId: id, proofId: id }),
  adminPlanProof: z.object({ requestId: id, proofId: id }),
  publicProductPhoto: z.object({ slug: slugSchema, productId: id, photoId: id }),
  storeExpense: z.object({ storeId: id, expenseId: id }),
  storePayslip: z.object({ storeId: id, payslipId: id }),
  storeCashEntry: z.object({ storeId: id, entryId: id }),
  storeCategory: z.object({ storeId: id, categoryId: id }),
  storeSupplier: z.object({ storeId: id, supplierId: id }),
  storeCustomer: z.object({ storeId: id, customerId: id }),
  customerEntry: z.object({ storeId: id, customerId: id, entryId: id }),
  storePurchase: z.object({ storeId: id, purchaseId: id }),
  storeStockTake: z.object({ storeId: id, stockTakeId: id }),
  storeOrderItem: z.object({ storeId: id, orderId: id, itemId: id }),
};

export const headers = {
  idempotency: z.object({ 'idempotency-key': z.string().min(8).max(100) }),
};

export const reasonBody = z.strictObject({ reason });

/** The merchant cancels; `noShow` says the buyer never came for it (two of these ask the number to pay up front). */
export const merchantCancelBody = z.strictObject({ reason, noShow: z.boolean().default(false) });

export const blockedNumber = z.object({ id, phone: z.string(), reason: z.string().nullable(), createdAt: dateTime });

export const blockedNumberList = z.object({ items: z.array(blockedNumber) });

export const blockNumberBody = z.strictObject({ phone: phoneSchema, reason: z.string().trim().min(3).max(200).optional() });

/* ---------- auth ---------- */
export const otpRequestBody = z.strictObject({ phone: phoneSchema });

export const otpSent = z.object({ resendAfterSeconds: z.int(), expiresInSeconds: z.int() });

export const otpVerifyBody = z.strictObject({ phone: phoneSchema, code: otpCode });

/**
 * Re-authentication for sensitive actions (rule 4, W-17d). The code goes to the phone of the signed-in user, so the body of
 * the request has no phone. Proving it opens a window of `REAUTH_WINDOW_MINUTES` for this session only. A sensitive route
 * called without a fresh proof answers 403 `reauth_required`: ask for a code, verify it, then repeat the action.
 */
export const reauthBody = z.strictObject({ code: otpCode });

export const reauthDone = z.object({ reauthUntil: dateTime });

export const userSchema = z.object({ id, name: z.string(), phone: z.string(), isPlatformAdmin: z.boolean() });

export const userProfileBody = z.strictObject({ name });

export const sessionResponse = z.object({ user: userSchema });

/** One live sign-in of the person. The label is a short name such as "Chrome di Android"; nothing that identifies the session to a thief. */
export const signedInDevice = z.object({ id, label: z.string(), createdAt: dateTime, lastActiveAt: dateTime, current: z.boolean() });

export const signedInDeviceList = z.object({ items: z.array(signedInDevice) });

export const meResponse = z.object({
  user: userSchema,
  stores: z.array(z.object({
    storeId: id, slug: z.string(), name: z.string(), role: z.enum(STORE_ROLES),
    permissions: z.array(z.enum(PERMISSIONS)),
    plan: z.enum(PLANS), trialEndsAt: dateTime.nullable(),
    // The app applies the same plan rule as the API (`effectivePlan`), which also looks at the end of the paid period.
    // Optional so an older client or fixture without it still works.
    periodEndsAt: dateTime.nullable().optional(),
    /** The main stall this stall belongs to; null for a main stall. The plan above is the main stall's. */
    parentStoreId: id.nullable().optional(),
    /** A further stall whose main stall is no longer on Juragan: read-only. */
    asleep: z.boolean().optional(),
    /** What the stall sells; the screens call a laundry's goods "layanan". Optional so an older client or fixture without it still works. */
    goodsCategory: z.enum(GOODS_CATEGORIES).optional(),
  })),
});

/* ---------- markets and merchant registration ---------- */
export const marketList = z.object({ items: z.array(z.object({ id, name: z.string(), city: z.string() })) });

export const registrationFields = {
  name, phone: phoneSchema, storeName: name,
  goodsCategory: z.enum(GOODS_CATEGORIES), referralCode: z.string().trim().max(20).optional(),
  /** The stall: a row, block or number inside the market, as the applicant writes it. */
  stall: z.string().trim().min(1).max(40),
  /** A point on the map from the phone. Both numbers or none: a person who refuses the location still signs up, and the admin sees that. */
  location: z.strictObject({ latitude: z.number().min(-90).max(90), longitude: z.number().min(-180).max(180) }).optional(),
};

/** The name or city of a market the applicant types because it is not listed: 2 to 80 characters once trimmed. */
export const typedMarketText = z.string().trim().min(2).max(80);

/** A listed market (`marketId`), or one typed by name and city (`customMarketName` and `customMarketCity`): never both, never neither. */
export const registrationByMarketId = z.strictObject({ ...registrationFields, marketId: id });

export const registrationByCustomMarket = z.strictObject({
  ...registrationFields, customMarketName: typedMarketText, customMarketCity: typedMarketText,
});

export const registrationBody = z.union([registrationByMarketId, registrationByCustomMarket]);

/** The one photo of the stall (JPEG, PNG or WebP, at most 5 MB), sent before the code is checked. Stays private to the admin. */
export const stallPhotoBody = z.strictObject({
  contentType: z.enum(['image/jpeg', 'image/png', 'image/webp']),
  data: z.string().min(100).max(Math.ceil((PROOF_MAX_BYTES * 4) / 3) + 8).regex(/^[A-Za-z0-9+/]+={0,2}$/, 'Foto tidak terbaca'),
});

/** Sign-up only makes the registration; the code is asked for after the photo is in (`POST …/otp`), which answers with `otpSent`. */
export const registrationCreated = z.object({ registrationId: id });

export const registrationVerifyBody = z.strictObject({ code: otpCode });

export const registrationStatus = z.object({
  status: z.enum(REGISTRATION_STATUSES), storeName: z.string(), rejectionReason: z.string().nullable(),
});

/* ---------- platform settings ---------- */
/** What the public footer and the help links show. `appName`, `description` and `email` are the admin's words, or empty. */
export const supportContact = z.object({
  phone: z.string().nullable(), appName: z.string().nullable(), description: z.string().nullable(), email: z.string().nullable(),
});

export const totpState = z.object({ verified: z.boolean() });

/** Admin sign-in: e-mail, password and authenticator code together. Everything that goes wrong answers the same. */
export const adminLoginBody = z.strictObject({
  email: z.string().trim().toLowerCase().email().max(120),
  password: z.string().min(1).max(200),
  code: z.string().regex(/^\d{6}$/, 'Kode terdiri dari 6 angka'),
});

export const totpVerifyBody = z.strictObject({ code: z.string().regex(/^\d{6}$/, 'Kode terdiri dari 6 angka') });
