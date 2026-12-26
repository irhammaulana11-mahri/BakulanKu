/**
 * Request and response shapes of the MVP API, shared by the server and the web app.
 * Money is whole rupiah (integer); quantities are decimal strings; times are ISO 8601.
 */
import { z } from 'zod';
import {
  ATTENDANCE_SOURCES, ATTENDANCE_STATUSES, CASH_DIRECTIONS, CASH_SOURCES, EXPENSE_CATEGORIES, EXPENSE_CHANNELS, SHIFT_STATUSES, RECEIVABLE_KINDS, GOODS_CATEGORIES, ORDER_ITEM_STATUSES, ORDER_SOURCES,
  OTP_LENGTH, PAYMENT_CHANNELS, PAYMENT_METHODS, PICKUP_CODE_LENGTH, REGISTRATION_STATUSES, STOCK_MOVEMENT_KINDS,
  AUDIT_CATEGORIES, AUDIT_RESULTS, BANK_NAMES, BILLING_CYCLES, INVOICE_STATUSES, PAID_PLANS, STORE_STATUSES, SUBSTITUTE_ANSWERS, SUPPORT_ACCESS_MAX_HOURS,
  WA_GATEWAY_IDS, PRODUCT_PHOTO_MAX_BYTES, PRODUCT_PHOTO_TYPES, ORDER_PROOF_STATUSES, PLAN_REQUEST_STATUSES, PROOF_MAX_BYTES, PROOF_MAX_FILES, PROOF_TYPES,
  WA_SESSION_STATUSES, WORKER_TASK_MAX, MANUAL_EXPENSE_CATEGORIES, PAY_KINDS, PAYSLIP_LINE_KINDS, PAYSLIP_STATUSES,
} from './constants';
import { ACCEPT_BLOCKERS } from './direct-accept';
import { rupiahSchema } from './money';
import { ORDER_STATUSES } from './order-status';
import { GRANTABLE_PERMISSIONS, PERMISSIONS, STORE_ROLES } from './permissions';
import { phoneSchema } from './phone';
import { PLANS } from './plans';
import { PRODUCT_KINDS } from './product';
import { quantitySchema } from './quantity';
import { slugSchema } from './slug';
import { stockBalanceSchema, stockQuantitySchema, unitNameSchema } from './units';
import { isSafeGatewayUrl, WA_PROVIDER_IDS, waProviderUsesSession } from './wa-gateway-config';

const id = z.uuid();
const date = z.iso.date();
const dateTime = z.iso.datetime({ offset: true });
const price = rupiahSchema.min(1);
const name = z.string().trim().min(2).max(80);
const note = z.string().trim().max(500);
const reason = z.string().trim().min(3).max(300);
const positiveQuantity = quantitySchema.refine((q) => /[1-9]/.test(q), 'Jumlah harus lebih dari nol');
const positiveStock = stockQuantitySchema.refine((q) => /[1-9]/.test(q), 'Jumlah harus lebih dari nol');
const distinct = (values: readonly string[]) => new Set(values).size === values.length;
const otpCode = z.string().regex(new RegExp(`^\\d{${OTP_LENGTH}}$`), 'Kode harus 6 angka');
const list = <T extends z.ZodType>(item: T) => z.object({ items: z.array(item), nextCursor: z.string().nullable() });
const page = { cursor: z.string().max(200).optional(), limit: z.coerce.number().int().min(1).max(100).default(30) };
/** One rating per completed order; the average and count are by distinct phone number, not by rating (PO decision). */
const ratingSummary = z.object({ average: z.number().nullable(), count: z.int() });
/** Delivery as the store set it up: whether it is on, how far it reaches, and the flat fee. */
const storeDeliveryInfo = z.object({ enabled: z.boolean(), radiusKm: z.number().nullable(), fee: rupiahSchema });
const starRating = z.int().min(1).max(5);
const reviewComment = z.string().trim().max(500).nullable();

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
const registrationFields = {
  name, phone: phoneSchema, storeName: name,
  goodsCategory: z.enum(GOODS_CATEGORIES), referralCode: z.string().trim().max(20).optional(),
  /** The stall: a row, block or number inside the market, as the applicant writes it. */
  stall: z.string().trim().min(1).max(40),
  /** A point on the map from the phone. Both numbers or none: a person who refuses the location still signs up, and the admin sees that. */
  location: z.strictObject({ latitude: z.number().min(-90).max(90), longitude: z.number().min(-180).max(180) }).optional(),
};
/** The name or city of a market the applicant types because it is not listed: 2 to 80 characters once trimmed. */
const typedMarketText = z.string().trim().min(2).max(80);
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
/** An empty field is sent as null. */
const optionalText = (min: number, max: number) => z.string().trim().min(min).max(max).nullable();
export const platformSettings = z.object({
  supportPhone: z.string().nullable(), appName: z.string().nullable(), description: z.string().nullable(), picEmail: z.string().nullable(),
  updatedAt: dateTime,
});
export const platformSettingsBody = z.strictObject({
  supportPhone: phoneSchema.nullable(),
  // Left out means unchanged; null means removed.
  appName: optionalText(2, 60).optional(),
  description: optionalText(10, 200).optional(),
  picEmail: z.string().trim().toLowerCase().email().max(120).nullable().optional(),
});

export const adminRegistrationQuery = z.object({
  status: z.enum(REGISTRATION_STATUSES).default('menunggu_verifikasi'), ...page,
});
/** What the admin should look at twice. A hint only: nothing is refused or approved by it, and no address or device is shown. */
export const REGISTRATION_WARNINGS = ['nama_toko_mirip', 'nomor_pernah_ditolak', 'nomor_mirip', 'perangkat_sama', 'tanpa_titik_lokasi'] as const;
export const registrationWarning = z.object({
  code: z.enum(REGISTRATION_WARNINGS),
  /** For `nama_toko_mirip`: the name of the store (or the other application) that is alike. Otherwise null. */
  detail: z.string().nullable(),
});
export const adminRegistrationList = list(z.object({
  id, name: z.string(), phone: z.string(), storeName: z.string(),
  /** The listed market's name, or the name the applicant typed when `isNewMarket`. */
  marketName: z.string(),
  /** The city the applicant typed for a market that is not listed; null for a listed market. */
  customMarketCity: z.string().nullable(),
  /** True when the market is not listed yet: approving makes it, or uses the one with the same name and city. */
  isNewMarket: z.boolean(),
  goodsCategory: z.enum(GOODS_CATEGORIES), referralCode: z.string().nullable(),
  status: z.enum(REGISTRATION_STATUSES), otpVerifiedAt: dateTime.nullable(), createdAt: dateTime,
  warnings: z.array(registrationWarning),
  /** Evidence given at sign-up. `null` for an application made before it was asked. */
  stall: z.string().nullable(),
  location: z.object({ latitude: z.number(), longitude: z.number() }).nullable(),
  hasPhoto: z.boolean(),
}));
/* ---------- admin: stores and users (W-07a). Read only; no store finance data, ever (rule 5). ---------- */
/** A phone number as the admin sees it: only the first four and last three digits, e.g. "0812*****890". */
const maskedPhone = z.string();
export const adminStoreQuery = z.object({
  /** Part of the store name or slug, or a whole phone number of the owner. */
  q: z.string().trim().min(2).max(80).optional(),
  status: z.enum(STORE_STATUSES).optional(),
  plan: z.enum(PLANS).optional(),
  ...page,
});
const adminStoreOwner = z.object({ id, name: z.string(), phone: maskedPhone });
/** Who turned the store off: the admin, or the system after 90 days with no completed transaction. Empty while active. */
const deactivatedBy = z.enum(['admin_platform', 'sistem']).nullable();
export const adminStoreList = list(z.object({
  id, slug: z.string(), name: z.string(), marketName: z.string().nullable(), status: z.enum(STORE_STATUSES),
  plan: z.enum(PLANS), owner: adminStoreOwner.nullable(), createdAt: dateTime,
}));
export const adminStore = z.object({
  id, slug: z.string(), name: z.string(), stall: z.string().nullable(), marketName: z.string().nullable(),
  status: z.enum(STORE_STATUSES), deactivatedBy, deactivationReason: z.string().nullable(),
  plan: z.enum(PLANS), trialEndsAt: dateTime.nullable(),
  // The plan that applies now (trial and the end of the paid period counted) and the end of the paid period.
  // Always filled by the server; optional so older fixtures stay valid. `plan` stays the stored plan.
  effectivePlan: z.enum(PLANS).optional(), periodEndsAt: dateTime.nullable().optional(),
  acceptsOnlineOrders: z.boolean(), owner: adminStoreOwner.nullable(), memberCount: z.int(),
  /** Only products the public catalogue shows (active, in an active store): row-level security hides the rest from an admin. */
  productCount: z.int().describe('Jumlah produk yang tampil di katalog publik (aktif, di toko aktif)'),
  rating: ratingSummary,
  delivery: storeDeliveryInfo,
  createdAt: dateTime,
});
export const adminStoreReview = z.object({
  id, rating: starRating, comment: reviewComment, buyerName: z.string(), buyerPhone: maskedPhone, orderId: id, createdAt: dateTime,
});
export const adminStoreReviewList = list(adminStoreReview);
/** Turn a store on or off (W-xx): reason is required and kept, so the owner sees why. */
export const storeStatusBody = z.strictObject({ status: z.enum(STORE_STATUSES), reason });
export const adminUserQuery = z.object({ q: z.string().trim().min(2).max(80).optional(), ...page });
export const adminUserList = list(z.object({
  id, name: z.string(), phone: maskedPhone, isPlatformAdmin: z.boolean(), storeCount: z.int(), createdAt: dateTime,
}));
export const adminUser = z.object({
  id, name: z.string(), phone: maskedPhone, isPlatformAdmin: z.boolean(), createdAt: dateTime,
  memberships: z.array(z.object({ storeId: id, slug: z.string(), storeName: z.string(), role: z.enum(STORE_ROLES) })),
});

/* ---------- admin: audit log (W-07b). Read only. The table is append-only and is not touched. ---------- */
export const adminAuditQuery = z.object({
  category: z.enum(AUDIT_CATEGORIES).optional(),
  result: z.enum(AUDIT_RESULTS).optional(),
  storeId: id.optional(),
  /** First day to include, in WIB (Asia/Jakarta). */
  from: date.optional().describe('Tanggal awal (inklusif), zona waktu WIB (Asia/Jakarta)'),
  /** Last day to include, in WIB (Asia/Jakarta). */
  to: date.optional().describe('Tanggal akhir (inklusif), zona waktu WIB (Asia/Jakarta)'),
  ...page,
}).refine((q) => !q.from || !q.to || q.from <= q.to, { message: 'Tanggal awal harus sebelum tanggal akhir', path: ['from'] });
/**
 * One entry as the admin sees it. Deliberately left out: `detail` (it can hold amounts) and any phone number.
 * For category `keuangan` the reason is also left out (`reason` is null), because merchants write amounts in it:
 * finance data of a store is opened only through `akses_support` (rule 5).
 */
export const adminAuditEntry = z.object({
  id: z.int(), at: dateTime,
  actor: z.object({ id, name: z.string(), role: z.string() }).nullable().describe('Pelaku; kosong untuk tindakan sistem'),
  action: z.string(), category: z.enum(AUDIT_CATEGORIES), result: z.enum(AUDIT_RESULTS),
  store: z.object({ id, slug: z.string(), name: z.string() }).nullable(),
  objectType: z.string().nullable(), objectId: z.string().nullable(),
  reason: z.string().nullable().describe('Kosong untuk kategori keuangan'),
  ticketNumber: z.string().nullable(),
}).refine((entry) => entry.category !== 'keuangan' || entry.reason === null, {
  message: 'Alasan entri keuangan tidak boleh ditampilkan', path: ['reason'],
});
export const adminAuditList = list(adminAuditEntry);

/* ---------- admin: summary (W-07c). Counts only; no money of any store, no order counts (see the note). ---------- */
/**
 * Numbers for the admin's first page. "Hari ini" is the day in WIB (Asia/Jakarta) at `generatedAt`.
 * Left out on purpose: orders (row-level security lets an admin read a store's orders only through `akses_support`,
 * so a platform-wide count needs a database change that the Product Owner has not approved) and anything about money.
 */
const count = z.int().min(0);
/* ---------- admin: database backups (the menu shows history and can ask for one more; the dump never leaves through the app) ---------- */
export const backupVerification = z.object({
  status: z.enum(['diminta', 'berjalan', 'lolos', 'gagal']),
  checkedAt: dateTime.nullable(),
  note: z.string().nullable(),
});
export const databaseBackup = z.object({
  id, kind: z.enum(['harian', 'manual', 'sebelum_migrasi']), status: z.enum(['diminta', 'berjalan', 'berhasil', 'gagal']),
  requestedAt: dateTime, startedAt: dateTime.nullable(), finishedAt: dateTime.nullable(),
  sizeBytes: z.int().min(0).nullable(), fileName: z.string().nullable(), error: z.string().nullable(),
  /** True once the rotation deleted the file: the row stays as history and cannot be verified. */
  fileRemoved: z.boolean(),
  /** The newest verification of this backup, or null when none was asked for. */
  verification: backupVerification.nullable(),
});
export const databaseBackupList = z.object({
  items: z.array(databaseBackup).max(60),
  /** Finish time of the newest good backup, or null when there has never been one. */
  lastSuccessAt: dateTime.nullable(),
  /** True when there is no good backup in the last 36 hours (the daily one is missing). */
  stale: z.boolean(),
  summary: z.object({
    scheduleEnabled: z.boolean(),
    /** The next time the schedule starts a backup (WIB hours from the settings), or null when the schedule is off. */
    nextRunAt: dateTime.nullable(),
    /** Total size of the backups whose file is still on the server. */
    storedBytes: z.int().min(0),
    diskFreeBytes: z.int().min(0).nullable(),
    databaseSizeBytes: z.int().min(0).nullable(),
    schedulerSeenAt: dateTime.nullable(),
    /** False when the server's scheduler has not reported in for 5 minutes: scheduled backups are not being made. */
    schedulerAlive: z.boolean(),
  }),
});
const timeOfDay = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Jam harus berbentuk JJ:MM, misalnya 01:30.');
const backupSettingsFields = {
  enabled: z.boolean(),
  /** Hours of the day in WIB (Asia/Jakarta), from 1 to 6, each different. */
  times: z.array(timeOfDay).min(1, 'Isi minimal satu jam.').max(6, 'Paling banyak 6 jam.'),
  keepAllDays: z.int().min(1).max(30),
  keepDailyDays: z.int().min(3).max(90),
  keepWeeklyDays: z.int().min(14).max(365),
  keepLatest: z.int().min(2).max(20),
};
export const backupSettings = z.object({ ...backupSettingsFields, changedAt: dateTime.nullable() });
export const backupSettingsBody = z.strictObject(backupSettingsFields).superRefine((value, ctx) => {
  if (new Set(value.times).size !== value.times.length) ctx.addIssue({ code: 'custom', path: ['times'], message: 'Jam tidak boleh sama.' });
  if (value.keepDailyDays <= value.keepAllDays) {
    ctx.addIssue({ code: 'custom', path: ['keepDailyDays'], message: 'Batas simpan satu per hari harus lebih lama dari batas simpan semua.' });
  }
  if (value.keepWeeklyDays <= value.keepDailyDays) {
    ctx.addIssue({ code: 'custom', path: ['keepWeeklyDays'], message: 'Batas simpan satu per minggu harus lebih lama dari batas satu per hari.' });
  }
});
export const adminSummary = z.object({
  generatedAt: dateTime,
  timezone: z.literal('Asia/Jakarta'),
  stores: z.object({
    total: count, active: count, inactive: count,
    byPlan: z.object({ pemula: count, pedagang: count, juragan: count }),
    trialsEndingIn7Days: count.describe('Toko dengan masa coba yang masih berjalan dan berakhir dalam 7 x 24 jam sejak generatedAt; yang sudah berakhir tidak dihitung'),
  }),
  registrations: z.object({
    waiting: count.describe('Menunggu pemeriksaan admin'),
    waitingForCode: count.describe('Belum mengisi kode WhatsApp'),
    oldestWaitingAt: dateTime.nullable().describe('Waktu dibuat pendaftaran tertua yang berstatus menunggu pemeriksaan; kosong bila tidak ada'),
    decidedToday: z.object({ approved: count, rejected: count }).describe('Diputuskan admin hari ini (WIB), menurut waktu keputusan'),
    receivedToday: count.describe('Pendaftaran yang dibuat hari ini (WIB), apa pun statusnya, termasuk yang belum mengisi kode'),
  }),
  users: z.object({ total: count }),
  audit: z.object({ refusedToday: count.describe('Percobaan yang ditolak dan tercatat hari ini') }),
  /** What the worker last saw of the WhatsApp gateway; null where this server does not keep it. Counts only, never a number or a text. */
  whatsapp: z.object({
    state: z.enum(['ok', 'terputus', 'belum_ada']).describe('terputus: percobaan kirim terakhir gagal karena gateway; belum_ada: belum ada kabar dalam 24 jam'),
    since: dateTime.nullable().describe('Sejak kapan keadaan ini'),
    sentToday: count, failedToday: count,
  }).nullable(),
  dailyActivity: z.array(z.object({
    date,
    transactions: count,
    activeStores: count,
  })).describe('Aktivitas 7 hari terakhir (WIB): jumlah transaksi dan toko aktif bertransaksi, tanpa nominal uang'),
});

/** The last messages the gateway did not take, newest first. When, what kind, which store, and a code for why; never a number or a text. */
export const adminWaFailures = z.object({
  items: z.array(z.object({
    at: dateTime, kind: z.string().nullable(), storeName: z.string().nullable(), reason: z.string(),
  })),
});

/* ---------- admin: support access to one store (rule 5) and today's order counts under it ---------- */
/**
 * Opening an access is audit-logged (category `akses_support`), refused attempts too. It lasts at most 8 hours (database check).
 * Opening one while another still lasts is allowed and adds a row (rows are never changed); `GET` shows the one that lasts longest.
 * An unknown store answers 404 `toko_tidak_terdaftar`, and nothing is written to the audit log with that store id.
 */
export const supportAccessBody = z.strictObject({
  ticketNumber: z.string().trim().min(1).max(60),
  reason: z.string().trim().min(5).max(300),
  hours: z.int().min(1).max(SUPPORT_ACCESS_MAX_HOURS),
});
export const supportAccess = z.object({
  id, storeId: id, ticketNumber: z.string(), reason: z.string(), createdAt: dateTime, expiresAt: dateTime,
});
export const supportAccessState = z.object({ active: supportAccess.nullable().describe('Akses milik admin ini yang belum berakhir, yang paling lama berlaku') });

/**
 * Counts of the orders created today in the store's own time zone, per status. Only counts: no buyer, no item and no amount.
 * Answers 403 `akses_support_diperlukan` unless the admin has an access to this store that has not ended.
 * Each read is audit-logged (`akses_support`, `berhasil`), and so is each refusal (`ditolak`), as rule 4 asks.
 */
/**
 * Plan and billing of one store, for the admin (W-07d, stage 1). Billing is between the store and the platform, so an admin
 * reads it without a support grant (RLS). `plan` is the plan being paid for; `effectivePlan` is what `canUse()` really applies
 * now (a running trial lifts Pemula to Pedagang). Invoices are read only here: the newest 24, by period.
 */
export const adminInvoice = z.object({
  id, plan: z.enum(PLANS), amount: rupiahSchema.min(1), status: z.enum(INVOICE_STATUSES),
  periodStart: date, periodEnd: date, dueDate: date, paidAt: dateTime.nullable(),
  // Stage 3b: the cycle the invoice is for and how the money came in. Absent until the handler of stage 3b fills them.
  cycle: z.enum(BILLING_CYCLES).optional(), reference: z.string().nullable().optional(),
});
export const adminSubscription = z.object({
  storeId: id, plan: z.enum(PLANS), cycle: z.enum(BILLING_CYCLES),
  trialEndsAt: dateTime.nullable(), periodEndsAt: dateTime.nullable(),
  effectivePlan: z.enum(PLANS),
  invoices: z.array(adminInvoice).max(24),
});
/**
 * A manual change by an admin. A reason and a ticket number are required, like support access. Fields left out stay as they
 * are; `null` clears a date. Nothing else about a store can be changed through this body. The handler answers 404
 * `toko_tidak_terdaftar` for an unknown store and 400 `tidak_ada_perubahan` when nothing would change; refusals are audited.
 */
export const subscriptionChangeBody = z.strictObject({
  plan: z.enum(PLANS),
  cycle: z.enum(BILLING_CYCLES).optional(),
  trialEndsAt: dateTime.nullable().optional(),
  periodEndsAt: dateTime.nullable().optional(),
  ticketNumber: z.string().trim().min(1).max(60),
  reason: z.string().trim().min(5).max(300),
}).superRefine((body, ctx) => {
  // A trial only lifts Pemula (`effectivePlan`), and Pemula is free, so it has no paid period. A date in the past is fine:
  // it is how an admin ends a trial or a period now.
  if (body.plan !== 'pemula' && body.trialEndsAt != null) {
    ctx.addIssue({ code: 'custom', path: ['trialEndsAt'], message: 'Uji coba hanya untuk paket Pemula.' });
  }
  if (body.plan === 'pemula' && body.periodEndsAt != null) {
    ctx.addIssue({ code: 'custom', path: ['periodEndsAt'], message: 'Paket Pemula gratis, tidak punya masa berlaku berbayar.' });
  }
});

export const adminStoreOrdersToday = z.object({
  storeId: id,
  generatedAt: dateTime,
  timezone: z.string().describe('Zona waktu toko; "hari ini" menurut zona ini'),
  total: count,
  byStatus: z.object(Object.fromEntries(ORDER_STATUSES.map((status) => [status, count])) as Record<(typeof ORDER_STATUSES)[number], z.ZodInt>),
});

export const approveBody = z.strictObject({ slug: slugSchema });
/** Free store links for an application, best first: the name, then with its market, stall or city, then numbered. Never more than five. */
export const slugSuggestions = z.object({ items: z.array(slugSchema).max(5) });
export const approveResponse = z.object({ storeId: id });

/* ---------- public catalogue ---------- */
export const publicStore = z.object({
  id, slug: z.string(), name: z.string(), stall: z.string().nullable(), marketName: z.string().nullable(),
  phone: z.string(),
  openingHours: z.object({ open: z.string(), close: z.string(), days: z.array(z.int()) }).nullable(),
  isAcceptingOrders: z.boolean(),
  /** Prepayment (QRIS or transfer with proof) is open: the store has an account to pay into and is vouched for (see `toko_terpercaya`). */
  acceptsPrepay: z.boolean(),
  rating: ratingSummary,
  delivery: storeDeliveryInfo,
  latitude: z.number().nullable(),
  longitude: z.number().nullable(),
  /** What the stall sells; a laundry's goods are called "layanan". Optional so an older client or fixture without it still works. */
  goodsCategory: z.enum(GOODS_CATEGORIES).optional(),
});
/** A public review: the buyer's own display name, never a phone number. */
export const storeReview = z.object({ id, rating: starRating, comment: reviewComment, buyerName: z.string(), createdAt: dateTime });
export const storeReviewList = list(storeReview);
export const storeReviewBody = z.strictObject({ rating: starRating, comment: reviewComment.optional() });
export const storeReviewQuery = z.object({ ...page });
/** "Cari lapak": the public search of stalls. Nothing here is private: no phone number, no figures. */
export const storeSearchQuery = z.object({
  q: z.string().trim().max(60).optional(), marketId: id.optional(), cursor: z.string().max(10).optional(),
  /** Stalls within `radiusKm` of the buyer's point. Applied only when all three are given; stalls with no point are left out. */
  latitude: z.coerce.number().min(-90).max(90).optional(), longitude: z.coerce.number().min(-180).max(180).optional(),
  radiusKm: z.coerce.number().positive().max(20).optional(),
});
export const storeSearchResult = z.object({
  items: z.array(z.object({
    slug: z.string(), name: z.string(), stall: z.string().nullable(), marketName: z.string().nullable(), city: z.string().nullable(),
    latitude: z.number().nullable(), longitude: z.number().nullable(),
    isOpen: z.boolean().nullable().describe('Kosong bila lapak belum mengisi jam buka'), isAcceptingOrders: z.boolean(),
    categories: z.array(z.string()).max(3), rating: ratingSummary,
    delivery: storeDeliveryInfo,
  })),
  nextCursor: z.string().nullable(),
});
const wholesalePrice = z.object({ price, minQuantity: quantitySchema });
const productUnitFields = {
  id, name: z.string(),
  /** Base units in one of this unit, e.g. "40" for a dus of 40. Not a stock figure. */
  content: stockQuantitySchema,
  isBase: z.boolean(), wholesale: wholesalePrice.nullable(),
};
export const catalogQuery = z.object({ categoryId: id.optional(), q: z.string().trim().max(60).optional(), ...page });
/** Never carries stock figures or cost, and never lists tobacco. */
export const publicProductList = z.object({
  categories: z.array(z.object({ id, name: z.string() })),
  items: z.array(z.object({
    id, name: z.string(), categoryId: id.nullable(), kind: z.enum(PRODUCT_KINDS), photoId: id.nullable(),
    /** Optional service duration in hours (e.g. laundry Express/Reguler). */
    serviceDurationHours: z.int().min(1).max(720).nullable(),
    /** Date of the daily price used; null when no unit is priced daily. */
    priceDate: date.nullable(),
    units: z.array(z.object({ ...productUnitFields, price, available: z.boolean() })).min(1),
  })),
  nextCursor: z.string().nullable(),
});

/* ---------- orders ---------- */
export const createOrderBody = z.strictObject({
  buyerName: name,
  buyerPhone: phoneSchema,
  source: z.enum(['web', 'whatsapp']).default('web'),
  /**
   * `qris` is paying up front: the buyer pays the store's own QRIS or account and uploads proof, and the store says the money came in
   * (409 `bayar_di_muka_belum_tersedia` when the store has neither filled in). `bayar_saat_ambil` is the default.
   */
  paymentMethod: z.enum(PAYMENT_METHODS).default('bayar_saat_ambil'),
  /** null means "secepatnya" */
  pickupAt: dateTime.nullable().default(null),
  note: note.optional(),
  // Prices are never accepted from the client.
  items: z.array(z.strictObject({
    productId: id, unitId: id, quantity: positiveQuantity,
    /** The buyer allows the merchant to offer something else; each offer still needs approval. */
    allowSubstitute: z.boolean().default(false),
  })).min(1).max(50),
  /** `ambil_sendiri` is the default; `kirim` needs an address and a point so the store can work out the fee and distance. */
  delivery: z.object({
    method: z.enum(['ambil_sendiri', 'kirim']),
    address: z.string().trim().max(200).optional(),
    latitude: z.number().min(-90).max(90).optional(),
    longitude: z.number().min(-180).max(180).optional(),
  }).refine(
    (d) => d.method === 'ambil_sendiri' || (d.address !== undefined && d.latitude !== undefined && d.longitude !== undefined),
    'Alamat dan titik lokasi wajib diisi untuk pesanan kirim.',
  ).refine(
    // A courier needs something to go on; the address is trimmed above, so spaces alone do not count.
    (d) => d.method === 'ambil_sendiri' || d.address === undefined || d.address.length >= 3,
    { message: 'Alamat kirim wajib diisi.', path: ['address'] },
  ).default({ method: 'ambil_sendiri' }),
});
export const orderItem = z.object({
  id, productId: id.nullable(), unitId: id.nullable(), productName: z.string(), unit: z.string(),
  requestedQuantity: quantitySchema, finalQuantity: quantitySchema.nullable(),
  unitPrice: rupiahSchema, estimatedSubtotal: rupiahSchema, finalSubtotal: rupiahSchema.nullable(),
  status: z.enum(ORDER_ITEM_STATUSES),
  allowSubstitute: z.boolean(),
  /** Set on a substitute line, together with the buyer's answer. */
  replacesItemId: id.nullable(), approval: z.enum(SUBSTITUTE_ANSWERS).nullable(),
});
/** One file of proof for an order paid up front, as the buyer and the store see it. */
export const orderProof = z.object({
  id, contentType: z.enum(PROOF_TYPES), size: z.number().int(), status: z.enum(ORDER_PROOF_STATUSES),
  /** Why the store refused it; only on a refused proof. */
  refusalReason: z.string().nullable(), createdAt: dateTime,
});
export const orderProofSaved = z.object({ proofId: id });
export const paymentAcceptBody = z.strictObject({ channel: z.enum(['qris_di_lapak', 'transfer']) });
export const paymentRefuseBody = z.strictObject({ reason: z.string().trim().min(3).max(300) });
/** How this order reaches the buyer. `method` alone says whether the rest is null: pickup carries none of it. */
export const orderDelivery = z.object({
  method: z.enum(['ambil_sendiri', 'kirim']),
  address: z.string().nullable(),
  latitude: z.number().nullable(),
  longitude: z.number().nullable(),
  distanceKm: z.number().nullable(),
  fee: rupiahSchema,
});
export const order = z.object({
  id, number: z.string(),
  /** What the buyer types to follow the order, with the number that ordered: BK- and six characters. */
  code: z.string(), status: z.enum(ORDER_STATUSES), storeName: z.string(), buyerName: z.string(),
  /** False until the buyer taps "Ya, ini pesanan saya" in the link sent to the number. The store cannot accept the order before. */
  phoneConfirmed: z.boolean(),
  storeSlug: z.string(),
  /** The order this one adds to, and the add-ons of this one (migration 0035). */
  parent: z.object({ id, code: z.string() }).nullable(),
  addOns: z.array(z.object({ id, code: z.string(), status: z.enum(ORDER_STATUSES), total: rupiahSchema })).max(3),
  /** The buyer may still add goods: confirmed, not an add-on itself, not ready yet, fewer than 3 add-ons. */
  canAddOn: z.boolean(),
  source: z.enum(ORDER_SOURCES), paymentMethod: z.enum(PAYMENT_METHODS),
  pickupAt: dateTime.nullable(), itemPieceCount: z.int().min(1).max(9999).nullable(), note: z.string().nullable(),
  estimatedTotal: rupiahSchema, finalTotal: rupiahSchema.nullable(),
  /** Only set while the order is waiting to be picked up. */
  pickupCode: z.string().nullable(),
  /** The store's own QRIS, as a way to pay at pickup once the price is settled (null if the store has none). The merchant confirms the payment. */
  qris: z.object({ payload: z.string(), merchantName: z.string() }).nullable(),
  /** The store's own account, while the order waits for a prepayment (null otherwise, or if the store has none). */
  payTo: z.object({ bankName: z.string(), accountNumber: z.string(), accountHolder: z.string() }).nullable(),
  /** Proof the buyer sent; the newest last. */
  proofs: z.array(orderProof).max(10),
  items: z.array(orderItem),
  history: z.array(z.object({ status: z.enum(ORDER_STATUSES), at: dateTime })),
  createdAt: dateTime,
  /** The buyer's own rating of the store for this order; null until given, only possible once the order is "selesai". */
  review: z.object({ rating: starRating, comment: reviewComment }).nullable(),
  delivery: orderDelivery,
});
export const merchantOrderItem = orderItem.extend({
  unitContent: stockQuantitySchema,
  /** Why this line keeps the order from being accepted without confirmation. */
  acceptBlocker: z.enum(ACCEPT_BLOCKERS).nullable(),
  /** In base units, after other orders' reservations. Null if untracked or without `stok.lihat`. */
  availableStock: stockBalanceSchema.nullable(),
});
export const merchantOrder = order.omit({ qris: true, payTo: true }).extend({
  /** The outcome of the last WhatsApp message to the buyer; null while none was tried or it is still being tried. */
  messageStatus: z.enum(['terkirim', 'gagal']).nullable().default(null),
  buyerPhone: z.string(), canAcceptDirectly: z.boolean(), items: z.array(merchantOrderItem),
});
/** "Lacak pesanan": the code and the number that ordered. Both are needed, so the code alone shows nothing. */
export const orderLookupBody = z.strictObject({ code: z.string().trim().min(6).max(12), phone: phoneSchema });
export const orderLookup = z.object({ orderId: id, trackingToken: z.string() });
/** "Cari pesanan saya": the number, then the code that WhatsApp sent to it. No session is made; the answer is the running orders and their links. */
export const findOrdersBody = z.strictObject({ phone: phoneSchema });
export const findOrdersVerifyBody = z.strictObject({ phone: phoneSchema, code: otpCode });
export const foundOrders = z.object({
  orders: z.array(z.object({
    orderId: id, trackingToken: z.string(), code: z.string(), storeName: z.string(), status: z.enum(ORDER_STATUSES),
    total: rupiahSchema, createdAt: z.string(),
  })).max(10),
});
export const confirmationResent = z.object({ resendAfterSeconds: z.int(), remaining: z.int() });
export const confirmPhoneBody = z.strictObject({ confirmToken: z.string().min(20).max(100) });
export const orderCreated = z.object({ order, trackingToken: z.string() });
/** Goods added to an order that is not ready yet; they become an order of their own, linked to the first. */
export const addOnBody = z.strictObject({ items: createOrderBody.shape.items, note: note.optional() });
export const orderQuery = z.object({ status: z.enum(ORDER_STATUSES).optional(), ...page });
export const merchantOrderList = list(merchantOrder);
export const confirmPriceBody = z.strictObject({
  // Every item the buyer asked for must be listed exactly once.
  items: z.array(z.discriminatedUnion('status', [
    z.strictObject({ itemId: id, status: z.literal('tersedia'), finalQuantity: positiveQuantity }),
    z.strictObject({ itemId: id, status: z.literal('habis') }),
    z.strictObject({
      itemId: id, status: z.literal('diganti'), productId: id, unitId: id, finalQuantity: positiveQuantity,
    }),
  ])).min(1).max(50).refine((items) => distinct(items.map((i) => i.itemId)), 'Barang yang sama tercantum dua kali'),
  itemPieceCount: z.int().min(1).max(9999).nullable().optional(),
});
export const substitutionBody = z.strictObject({
  answers: z.array(z.strictObject({ itemId: id, approve: z.boolean() })).min(1).max(50)
    .refine((answers) => distinct(answers.map((a) => a.itemId)), 'Barang yang sama dijawab dua kali'),
});
export const orderStatusBody = z.strictObject({ status: z.enum(['disiapkan', 'siap_diambil']) });
export const pickupBody = z.strictObject({
  code: z.string().regex(new RegExp(`^\\d{${PICKUP_CODE_LENGTH}}$`), 'Kode ambil harus 4 angka'),
  /** How the buyer paid at the stall. */
  paymentChannel: z.enum(PAYMENT_CHANNELS).exclude(['qris_online']),
});

/**
 * A sale made face to face at the stall (Kasir): the buyer is standing there, so it is finished and paid in one step.
 * Prices are never accepted; the server prices every line.
 */
export const POS_PAYMENTS = ['tunai', 'qris_di_lapak', 'bon'] as const;
const posLines = z.array(z.strictObject({ productId: id, unitId: id, quantity: positiveQuantity })).min(1).max(50);
/** How a Kasir sale is paid: shared by a direct sale and by paying an open bill. */
const posPaymentFields = {
  /** How the buyer paid at the stall. Online QRIS is not a stall payment; `bon` puts it on a customer's credit instead of the cash book. */
  paymentChannel: z.enum(POS_PAYMENTS),
  /** The customer whose bon this is: required for `bon`, and only for it. */
  customerId: id.optional(),
};
const bonNamesCustomer = (sale: { paymentChannel: string; customerId?: string | undefined }) =>
  (sale.paymentChannel === 'bon') === (sale.customerId !== undefined);
const BON_MESSAGE = 'Bon harus menyebut pelanggannya, dan hanya bon';
export const posSaleBody = z.strictObject({
  items: posLines,
  itemPieceCount: z.int().min(1).max(9999).nullable().optional(),
  ...posPaymentFields,
}).refine(bonNamesCustomer, BON_MESSAGE);
/** An open bill (bill terbuka): a tab kept for a buyer who is still shopping, paid later in one step. */
export const posBillOpenBody = z.strictObject({
  buyerName: z.string().trim().min(2).max(40),
  items: posLines,
  itemPieceCount: z.int().min(1).max(9999).nullable().optional(),
});
export const posBillItemsBody = z.strictObject({ items: posLines });
export const posBillPayBody = z.strictObject(posPaymentFields).refine(bonNamesCustomer, BON_MESSAGE);
export const posSalesQuery = z.object({ date: date.optional() });
export const posSaleList = z.object({
  date, items: z.array(merchantOrder),
  /** What was sold and not taken back. */
  total: rupiahSchema,
});
export const posBillList = z.object({
  /** Open bills of the store, oldest first. */
  items: z.array(merchantOrder),
  /** How many bills may be open at once (`MAX_OPEN_BILLS`). */
  max: z.int(),
});

/* ---------- categories ---------- */
const categoryName = z.string().trim().min(2).max(40);
export const category = z.object({ id, name: z.string(), sortOrder: z.int(), isTobacco: z.boolean() });
export const categoryList = z.object({ items: z.array(category) });
export const categoryBody = z.strictObject({ name: categoryName });
export const categoryPatchBody = z.strictObject({ name: categoryName, sortOrder: z.int().min(0).max(10_000) }).partial();

/* ---------- products and daily prices ---------- */
const wholesaleBody = z.strictObject({ price, minQuantity: positiveQuantity });
const barcode = z.string().trim().min(4).max(64);
const unitBody = z.strictObject({
  name: unitNameSchema, content: positiveStock, price, wholesale: wholesaleBody.nullable().optional(),
});
const unitNamesDiffer = (units: readonly { name: string }[] = [], base?: string) =>
  distinct([...(base ? [base] : []), ...units.map((u) => u.name)]);
const DUPLICATE_UNIT = 'Nama satuan tidak boleh sama';

export const productBody = z.strictObject({
  name,
  categoryId: id.optional(),
  kind: z.enum(PRODUCT_KINDS),
  /** Base unit: the smallest one sold, which stock is counted in. */
  unit: unitNameSchema,
  /** Price of the base unit. For weighed and counted goods it becomes today's price. An ingredient is never sold, so it has none. */
  price: price.optional(),
  wholesale: wholesaleBody.optional(),
  barcode: barcode.optional(),
  /** Always on for packaged goods. */
  tracksStock: z.boolean().optional(),
  /** Raw material of a recipe: kept in stock, never sold, not counted in the plan's product limit. Forces stock tracking on. */
  isIngredient: z.boolean().optional(),
  /** Optional service duration in hours (1-720) for laundry services. */
  serviceDurationHours: z.int().min(1).max(720).nullable().optional(),
  initialStock: stockQuantitySchema.optional(),
  minStock: stockQuantitySchema.optional(),
  /** Bigger units such as renceng, dus or sak. */
  units: z.array(unitBody).max(10).optional(),
})
  .refine((p) => unitNamesDiffer(p.units, p.unit), DUPLICATE_UNIT)
  .refine((p) => p.isIngredient === true || p.price !== undefined, 'Isi harga barang.')
  .refine((p) => p.isIngredient !== true || p.serviceDurationHours == null, 'Bahan baku tidak memiliki durasi layanan.')
  .refine((p) => p.kind !== 'kemasan' || p.tracksStock !== false, 'Barang kemasan wajib dilacak stoknya')
  .refine((p) => p.initialStock === undefined || p.kind === 'kemasan' || p.tracksStock === true,
    'Aktifkan lacak stok sebelum mengisi stok awal');

/** The base unit's name cannot change: stock is counted in it. */
export const productPatchBody = z.strictObject({
  name,
  categoryId: id.nullable(),
  kind: z.enum(PRODUCT_KINDS),
  price,
  wholesale: wholesaleBody.nullable(),
  barcode: barcode.nullable(),
  isActive: z.boolean(),
  inStock: z.boolean(),
  tracksStock: z.boolean(),
  /** Off only while no recipe uses the product; on only while it has no recipe of its own. */
  isIngredient: z.boolean(),
  serviceDurationHours: z.int().min(1).max(720).nullable(),
  minStock: stockQuantitySchema.nullable(),
  /** With `id` changes that unit, without adds one. Units are switched off, never deleted. */
  units: z.array(unitBody.extend({ id: id.optional(), isActive: z.boolean().optional() })).max(10),
})
  .partial()
  .refine((p) => unitNamesDiffer(p.units), DUPLICATE_UNIT)
  .refine((p) => p.kind === undefined || p.price !== undefined, 'Isi harga saat mengganti jenis barang');

/** What the list holds: goods that are sold, raw materials of recipes, or both (stock, purchases and stock-takes want both). */
export const PRODUCT_LIST_TYPES = ['sale', 'ingredient', 'all'] as const;
export const productQuery = z.object({
  categoryId: id.optional(), q: z.string().trim().max(60).optional(), barcode: barcode.optional(),
  type: z.enum(PRODUCT_LIST_TYPES).default('all'), ...page,
});
export const product = z.object({
  id, name: z.string(), categoryId: id.nullable(), kind: z.enum(PRODUCT_KINDS), unit: z.string(),
  barcode: z.string().nullable(), isActive: z.boolean(), inStock: z.boolean(), isTobacco: z.boolean(),
  tracksStock: z.boolean(),
  isIngredient: z.boolean(),
  serviceDurationHours: z.int().min(1).max(720).nullable(),
  /** How many ingredients the recipe of this menu has; 0 for a product without one. */
  recipeCount: z.int().min(0),
  /** The photo's id: part of its address, so a new photo is a new address. Null without a photo. */
  photoId: id.nullable(),
  /** In base units; may be negative. Null if untracked or without `stok.lihat`. */
  stock: stockBalanceSchema.nullable(),
  minStock: stockQuantitySchema.nullable(),
  price: price.nullable(),
  units: z.array(z.object({ ...productUnitFields, price: price.nullable(), isActive: z.boolean() })),
});
export const productList = list(product);

/** The recipe of a menu: what one base unit of it uses of each ingredient, in the ingredient's base unit. */
const recipeAmount = stockQuantitySchema.refine((value) => Number(value) > 0, 'Takaran harus lebih dari nol.');
export const recipeBody = z.strictObject({
  items: z.array(z.strictObject({ ingredientId: id, quantity: recipeAmount })).max(30)
    .refine((items) => new Set(items.map((item) => item.ingredientId)).size === items.length, 'Satu bahan hanya boleh sekali dalam resep.'),
});
export const recipe = z.object({
  items: z.array(z.object({
    ingredientId: id, ingredientName: z.string(), unit: z.string(), quantity: stockQuantitySchema,
    /** What this amount costs now at the weighted average of the ingredient; null while the ingredient was never bought. */
    cost: rupiahSchema.nullable(),
  })),
  /** The cost of one base unit of the menu; null if any ingredient has no cost yet. */
  estimatedCost: rupiahSchema.nullable(),
});

/** The photo travels as base64 in JSON (about a third larger than the file); the server decodes it and checks the bytes. */
export const productPhotoBody = z.strictObject({
  contentType: z.enum(PRODUCT_PHOTO_TYPES),
  data: z.string().min(100).max(Math.ceil((PRODUCT_PHOTO_MAX_BYTES * 4) / 3) + 8).regex(/^[A-Za-z0-9+/]+={0,2}$/, 'Foto tidak terbaca'),
});
export const productPhotoSaved = z.object({ photoId: id });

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
const stockChange = { productId: id, reason };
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

/* ---------- store settings ---------- */
const clockTime = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Jam ditulis seperti 05:30');
/** The same hours on every open day. Days: 1 is Monday, 7 is Sunday. */
export const openingHoursInput = z.strictObject({
  open: clockTime, close: clockTime,
  days: z.array(z.int().min(1).max(7)).min(1, 'Pilih minimal satu hari')
    .refine((days) => distinct(days.map(String)), 'Hari yang sama tercantum dua kali'),
}).refine((hours) => hours.open < hours.close, 'Jam tutup harus setelah jam buka');

export const storeSettings = z.object({
  acceptsOnlineOrders: z.boolean(), autoAccept: z.boolean(), searchable: z.boolean(),
  /** A daily WhatsApp note to the owner about goods that are empty or low (migration 0066). */
  lowStockDigest: z.boolean(),
  openingHours: z.object({ open: z.string(), close: z.string(), days: z.array(z.int()) }).nullable(),
});
/** Only what is sent changes; `openingHours: null` removes them. */
export const storeSettingsBody = z.strictObject({
  acceptsOnlineOrders: z.boolean(), autoAccept: z.boolean(), searchable: z.boolean(), lowStockDigest: z.boolean(), openingHours: openingHoursInput.nullable(),
}).partial();

export const storeProfile = z.object({
  id,
  slug: z.string(),
  name: z.string(),
  marketId: id.nullable(),
  marketName: z.string().nullable(),
  marketCity: z.string().nullable(),
  stall: z.string().nullable(),
  goodsCategory: z.enum(GOODS_CATEGORIES),
  latitude: z.number().nullable(),
  longitude: z.number().nullable(),
  phone: z.string(),
  status: z.enum(STORE_STATUSES),
  deactivatedBy,
  deactivationReason: z.string().nullable(),
  delivery: storeDeliveryInfo,
});
export const storeProfileBody = z.strictObject({
  name: name.optional(),
  marketId: id.optional(),
  stall: z.string().trim().min(1).max(40).nullable().optional(),
  goodsCategory: z.enum(GOODS_CATEGORIES).optional(),
  latitude: z.number().min(-90).max(90).nullable().optional(),
  longitude: z.number().min(-180).max(180).nullable().optional(),
  delivery: z.object({ enabled: z.boolean(), radiusKm: z.number().positive().max(50).nullable(), fee: rupiahSchema }).optional(),
}).refine(
  (v) => (v.latitude === undefined && v.longitude === undefined)
    || (v.latitude === null && v.longitude === null)
    || (typeof v.latitude === 'number' && typeof v.longitude === 'number'),
  'Koordinat lintang dan bujur harus diisi keduanya atau dikosongkan keduanya.',
).refine(
  (v) => v.delivery === undefined || v.delivery.enabled !== true || v.delivery.radiusKm !== null,
  'Radius wajib diisi kalau pengiriman dinyalakan.',
);

/**
 * The store's own bank account (W-07d, stage 3a). The number is never sent back whole: the owner sees the last four digits
 * and types the whole number again to change it. The gateway account id is not set from here.
 */
export const bankAccount = z.object({
  configured: z.boolean(),
  bankName: z.enum(BANK_NAMES).nullable(),
  accountNumberMasked: z.string().regex(/^••••[0-9]{4}$/).nullable().describe('Empat angka terakhir saja, mis. ••••7890'),
  accountHolder: z.string().nullable(),
  updatedAt: dateTime.nullable(),
});
export const bankAccountBody = z.strictObject({
  bankName: z.enum(BANK_NAMES),
  accountNumber: z.string().regex(/^[0-9]{6,20}$/, 'Nomor rekening 6 sampai 20 angka, tanpa spasi atau tanda hubung'),
  accountHolder: z.string().trim().min(2).max(100),
});

/** The store's own static QRIS (feature 7, option A). The money goes straight to the merchant, who confirms the payment. */
export const storeQris = z.object({
  configured: z.boolean(),
  merchantName: z.string().nullable(),
  payload: z.string().nullable(),
  updatedAt: dateTime.nullable(),
});
export const storeQrisBody = z.strictObject({ payload: z.string().trim().min(1).max(2000) });

/**
 * The store's own WhatsApp sender (W-07d, stage 3c): a session on the platform's WAZAP server that belongs to the store.
 * The API key is never sent back: the owner sees whether a session is set, its id and whether the last test worked.
 * `status` is `null` until a session is set; setting or changing one starts at `belum_diuji`, and only a test run by the
 * worker (the only part that can open the sealed key) moves it to `terhubung` or `gagal`. Without a working own session the
 * platform's session sends the store's messages.
 */
export const waSettings = z.object({
  configured: z.boolean(),
  /** Which gateway the session is on; `null` until a session is set. */
  provider: z.enum(WA_PROVIDER_IDS).nullable(),
  /** Wazap only. */
  sessionId: z.string().nullable(),
  /** `null`: the one the server uses (a Wazap session set before addresses could be chosen, or StarSender's own). */
  baseUrl: z.string().nullable(),
  timeoutMs: z.number().int().nullable(),
  status: z.enum(WA_SESSION_STATUSES).nullable(),
  testedAt: dateTime.nullable(),
});
/**
 * The gateway is Wazap when none is named. The address must be a public https host name (see `isSafeGatewayUrl`); the server checks it
 * again where it connects. `sessionId` belongs to Wazap only. The key is the only secret and goes nowhere but the sealed column.
 */
export const waSettingsBody = z.strictObject({
  provider: z.enum(WA_PROVIDER_IDS).default('wazap'),
  sessionId: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/, 'ID sesi 1 sampai 64 karakter: huruf, angka, garis bawah, atau tanda hubung').optional(),
  baseUrl: z.string().refine(isSafeGatewayUrl, 'Alamat harus diawali https:// dan berupa nama situs huruf kecil, tanpa kata sandi atau nomor port').optional(),
  timeoutMs: z.number().int().min(1_000).max(60_000).optional(),
  apiKey: z.string().min(8).max(256).regex(/^[\x21-\x7E]+$/, 'Kunci API hanya boleh berisi karakter ASCII tanpa spasi'),
}).superRefine((value, context) => {
  if (waProviderUsesSession(value.provider) && value.sessionId === undefined) context.addIssue({ code: 'custom', path: ['sessionId'], message: 'ID sesi wajib diisi.' });
  if (!waProviderUsesSession(value.provider) && value.sessionId !== undefined) context.addIssue({ code: 'custom', path: ['sessionId'], message: 'Gateway ini tidak memakai ID sesi.' });
});
/** The test runs in the worker; the answer only says it was queued. Read `waSettings.status` afterwards. */
export const waTestQueued = z.object({ queued: z.literal(true) });

/* ---------- platform WhatsApp gateways (admin) ---------- */
/**
 * The API key is never sent back: the page sees only whether one is set. `status` is moved by a test the worker runs (the only part
 * that opens the sealed key); changing the address, session, timeout or key puts it back to `belum_diuji` and switches the gateway off.
 * `active` is the one gateway the platform sends through; none active means the server's own `.env` setting sends.
 */
export const waGateway = z.object({
  id: z.enum(WA_GATEWAY_IDS),
  available: z.boolean(),
  devOnly: z.boolean(),
  configured: z.boolean(),
  baseUrl: z.string().nullable(),
  sessionId: z.string().nullable(),
  timeoutMs: z.number().int().nullable(),
  keySet: z.boolean(),
  status: z.enum(WA_SESSION_STATUSES).nullable(),
  testedAt: dateTime.nullable(),
  active: z.boolean(),
});
export const waGatewayList = z.object({ activeId: z.enum(WA_GATEWAY_IDS).nullable(), gateways: z.array(waGateway) });
/** The same check as a store's own address (`isSafeGatewayUrl`): the server calls this address. */
const gatewayUrl = z.string().trim().max(190).refine(isSafeGatewayUrl, 'Alamat harus diawali https:// dan berupa nama situs huruf kecil, tanpa kata sandi atau nomor port');
/**
 * What each gateway needs is in `waProviderConfig` (shared): Wazap an address and a session id, StarSender only a key (its own
 * address when none is given). The path says which gateway, so the rest is checked in the handler.
 */
export const waGatewayBody = z.strictObject({
  baseUrl: gatewayUrl.optional(),
  sessionId: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/, 'ID sesi 1 sampai 64 karakter: huruf, angka, garis bawah, atau tanda hubung').optional(),
  // Left out means the key stays as it is; the first setup needs one.
  apiKey: z.string().min(8).max(256).regex(/^[\x21-\x7E]+$/, 'Kunci API hanya boleh berisi karakter ASCII tanpa spasi').optional(),
  timeoutMs: z.number().int().min(1000).max(60000).default(15000),
});

/* ---------- further stalls (feature 6) ---------- */
const stallFields = {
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

/* ---------- plan prices, platform bank account and manual invoices (W-07d, stage 3b) ---------- */
/**
 * Prices are set by an admin per paid plan and cycle, and are the only source of an invoice's amount: the admin never types it.
 * `amount: null` means no price yet (such a cycle cannot be invoiced: 409 `harga_belum_diatur`); `0` means free (no invoice is
 * issued: the admin gives a period through a manual plan change). Sending `null` clears a price already set (for example to stop
 * invoicing a cycle); invoices already issued keep their amount. The public price page is static and does not follow these.
 */
export const planPrice = z.object({
  plan: z.enum(PAID_PLANS), cycle: z.enum(BILLING_CYCLES), amount: z.int().min(0).max(100_000_000).nullable(), updatedAt: dateTime.nullable(),
});
/** What the landing and help pages may show: the admin's prices, nothing about who set them. `amount` null = not set yet, 0 = free. */
export const publicPlanPrices = z.object({
  items: z.array(z.object({ plan: z.enum(PAID_PLANS), cycle: z.enum(BILLING_CYCLES), amount: z.int().min(0).max(100_000_000).nullable() })),
});
export const planPriceList = z.object({ items: z.array(planPrice).length(PAID_PLANS.length * BILLING_CYCLES.length) });
/** A ticket number and a reason are required, like every manual admin change; refusals are audited too. */
const adminReason = {
  ticketNumber: z.string().trim().min(1).max(60),
  reason: z.string().trim().min(5).max(300),
};
export const planPriceChangeBody = z.strictObject({
  items: z.array(z.strictObject({ plan: z.enum(PAID_PLANS), cycle: z.enum(BILLING_CYCLES), amount: z.int().min(0).max(100_000_000).nullable() }))
    .min(1).max(PAID_PLANS.length * BILLING_CYCLES.length),
  ...adminReason,
}).superRefine((body, ctx) => {
  const seen = new Set<string>();
  body.items.forEach((item, index) => {
    const key = `${item.plan}/${item.cycle}`;
    if (seen.has(key)) ctx.addIssue({ code: 'custom', path: ['items', index], message: 'Paket dan siklus yang sama tidak boleh dua kali.' });
    seen.add(key);
  });
});

/**
 * The platform's own account that stores transfer subscription fees to. Like the store's account, the number is never sent
 * back whole to the admin (last four digits) and is typed again to change. Only an admin changes it, with a ticket and a reason;
 * the change is audit-logged, refusals too. A store owner sees the whole account only through `merchantBilling.payTo`, and only
 * while that store has an unpaid invoice.
 */
export const platformBankAccount = z.object({
  configured: z.boolean(),
  bankName: z.enum(BANK_NAMES).nullable(),
  accountNumberMasked: z.string().regex(/^••••[0-9]{4}$/).nullable(),
  accountHolder: z.string().nullable(),
  updatedAt: dateTime.nullable(),
});
export const platformBankAccountBody = z.strictObject({
  bankName: z.enum(BANK_NAMES),
  accountNumber: z.string().regex(/^[0-9]{6,20}$/, 'Nomor rekening 6 sampai 20 angka, tanpa spasi atau tanda hubung'),
  accountHolder: z.string().trim().min(2).max(100),
  // The account is where subscription money is sent, so a session that was proven hours ago is not enough (decision PO 10 Dec 2026).
  totpCode: z.string().regex(/^\d{6}$/, 'Kode terdiri dari 6 angka').describe('Kode authenticator yang baru, dipakai satu kali'),
  ...adminReason,
});

/**
 * Issue an invoice for one store: plan, cycle and the start of the period. The amount is read from the price table, the end of
 * the period is worked out in the database (one month or twelve), and the due date is `dueDate` or the start of the period.
 * 404 `toko_tidak_terdaftar`; 409 `harga_belum_diatur` (no price for that plan and cycle); 409 `harga_gratis` (price 0: no
 * invoice, change the plan by hand instead); 409 `tagihan_sudah_ada` (a live invoice already starts that period).
 */
export const invoiceCreateBody = z.strictObject({
  plan: z.enum(PAID_PLANS),
  cycle: z.enum(BILLING_CYCLES),
  // A sane range, so that adding twelve months in the database cannot overflow; `dueDate` is not before the period starts.
  periodStart: date.refine((value) => value >= '2026-01-01' && value <= '2100-12-31', 'Tanggal mulai di luar batas yang wajar.'),
  dueDate: date.optional(),
  ...adminReason,
}).superRefine((body, ctx) => {
  if (body.dueDate !== undefined && body.dueDate < body.periodStart) {
    ctx.addIssue({ code: 'custom', path: ['dueDate'], message: 'Jatuh tempo tidak boleh sebelum periode mulai.' });
  }
});
/**
 * Mark paid or cancel. An unpaid invoice only: a paid or cancelled one is final (409 `tagihan_sudah_selesai`, nothing changes),
 * and 404 `tagihan_tidak_ditemukan` when it is not this store's. Marking paid sets the store's plan and cycle to the invoice's,
 * ends any trial and moves the end of the period forward by the invoice's cycle from the later of now and the old end. It needs
 * a note of how the money came in (`reference`, for example the transfer proof number), kept on the invoice.
 */
export const invoiceMarkPaidBody = z.strictObject({ reference: z.string().trim().min(1).max(100), ...adminReason });
export const invoiceCancelBody = z.strictObject(adminReason);

/**
 * What the owner sees on the subscription page: the plan, the invoices, and where to transfer. `payTo` is filled only while the
 * store has an unpaid invoice and the platform account is set; the owner reads it from nowhere else. Payment is a manual
 * transfer that an admin confirms: nothing is paid in the app.
 */
export const merchantInvoice = z.object({
  id, plan: z.enum(PAID_PLANS), cycle: z.enum(BILLING_CYCLES), amount: rupiahSchema.min(1), status: z.enum(INVOICE_STATUSES),
  periodStart: date, periodEnd: date, dueDate: date, paidAt: dateTime.nullable(),
});
export const merchantBilling = z.object({
  plan: z.enum(PLANS), cycle: z.enum(BILLING_CYCLES), periodEndsAt: dateTime.nullable(),
  invoices: z.array(merchantInvoice).max(24),
  payTo: z.object({
    bankName: z.enum(BANK_NAMES), accountNumber: z.string().regex(/^[0-9]{6,20}$/), accountHolder: z.string(),
  }).nullable(),
});

/**
 * Plan requests (PO decision, 12 Des 2026). The owner picks a paid plan and a cycle; the price is the platform's, copied when the
 * request is made. After the transfer the owner uploads proof (a photo or a PDF, at most 5 MB, as base64 in JSON), and an admin
 * approves or refuses. Only an approval changes the plan. One request is open per store (409 `permohonan_terbuka`).
 */
export const planRequestCreateBody = z.strictObject({ plan: z.enum(PAID_PLANS), cycle: z.enum(BILLING_CYCLES) });
export const planRequest = z.object({
  id, plan: z.enum(PAID_PLANS), cycle: z.enum(BILLING_CYCLES), amount: rupiahSchema.min(1),
  status: z.enum(PLAN_REQUEST_STATUSES), createdAt: dateTime, reviewedAt: dateTime.nullable(),
  /** Why an admin refused it; only on a refused request. */
  refusalReason: z.string().nullable(),
  proofCount: z.number().int().min(0).max(PROOF_MAX_FILES),
});
/** The files of proof of a request: the owner opens them by address (never a public one). */
export const proofFile = z.object({ id, contentType: z.enum(PROOF_TYPES), size: z.number().int(), createdAt: dateTime });
export const planRequestListed = planRequest.extend({ proofs: z.array(proofFile).max(PROOF_MAX_FILES) });
export const planRequestList = z.object({
  /** What the owner may ask for: the prices that are set and not free. */
  prices: z.array(z.object({ plan: z.enum(PAID_PLANS), cycle: z.enum(BILLING_CYCLES), amount: rupiahSchema.min(1) })),
  items: z.array(planRequestListed).max(24),
  payTo: merchantBilling.shape.payTo,
});
export const proofBody = z.strictObject({
  contentType: z.enum(PROOF_TYPES),
  data: z.string().min(100).max(Math.ceil((PROOF_MAX_BYTES * 4) / 3) + 8).regex(/^[A-Za-z0-9+/]+={0,2}$/, 'Bukti tidak terbaca'),
});
export const proofSaved = z.object({ proofId: id, proofCount: z.number().int().min(1).max(PROOF_MAX_FILES) });
export const adminPlanRequest = planRequest.extend({
  storeId: id, storeName: z.string(), proofs: z.array(proofFile).max(PROOF_MAX_FILES),
});
export const adminPlanRequestList = z.object({ pending: z.number().int().min(0), items: z.array(adminPlanRequest).max(100) });
export const adminPlanRequestQuery = z.object({ status: z.enum(PLAN_REQUEST_STATUSES).optional() });
export const planRequestRefuseBody = z.strictObject({ reason: z.string().trim().min(5).max(300) });

/** Weighed and counted goods only; packaged goods keep their price on the product. */
export const dailyPriceList = z.object({
  date,
  items: z.array(z.object({
    productId: id, name: z.string(), unit: z.string(),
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
  /** `gaji` is left out: only payslips and advances write it. */
  category: z.enum(MANUAL_EXPENSE_CATEGORIES), amount: price, note: note.optional(), date: date.optional(),
  /** Left out means `tunai`: the money came out of the drawer. */
  channel: z.enum(EXPENSE_CHANNELS).optional(),
});
export const expense = z.object({
  id, category: z.enum(EXPENSE_CATEGORIES), amount: price, note: z.string().nullable(), date, channel: z.enum(EXPENSE_CHANNELS),
  voidedAt: dateTime.nullable(), createdAt: dateTime,
});
export const expenseList = list(expense);
export const cashEntry = z.object({
  id, direction: z.enum(CASH_DIRECTIONS), amount: price, source: z.enum(CASH_SOURCES),
  channel: z.enum(PAYMENT_CHANNELS).nullable(), orderId: id.nullable(), expenseId: id.nullable(),
  reversesId: id.nullable(), description: z.string().nullable(), date, createdAt: dateTime,
});
export const cashEntryList = list(cashEntry);
/**
 * Money in and out over a period, in the store's own days. `from` and `to` default to the first of this month and today; a period is at
 * most `CASH_REPORT_MAX_DAYS` days. A correction takes money off the side it corrected, so a voided expense is less money out.
 * This is a cash report: it is not a profit report (that needs what the goods cost, which comes with purchasing).
 */
export const CASH_REPORT_MAX_DAYS = 366;
export const cashReportQuery = z.object({ from: date.optional(), to: date.optional() });
export const cashReport = z.object({
  from: date, to: date, moneyIn: rupiahSchema, moneyOut: rupiahSchema, net: z.int(),
  /** Every day of the period that had any money, oldest first. */
  days: z.array(z.object({ date, moneyIn: rupiahSchema, moneyOut: rupiahSchema })),
  /** Money in by how it was paid; `channel` is null for entries that have none. */
  inByChannel: z.array(z.object({ channel: z.enum(PAYMENT_CHANNELS).nullable(), amount: rupiahSchema })),
  outByCategory: z.array(z.object({ category: z.enum(EXPENSE_CATEGORIES), amount: rupiahSchema })),
});
/**
 * Profit over a period, in the store's own days: what was sold (orders finished in the period), minus what those goods cost the
 * store (weighted average at the moment of handing over), minus running costs. Purchases ("kulakan") are NOT a running cost: they are
 * stock, and reach the report as cost of goods when sold. Lines whose cost is not known (stock was empty, or stock is not kept) are
 * counted apart and never guessed: `profit` covers only lines with a known cost, and `complete` says whether any line was left out.
 */
export const profitReport = z.object({
  from: date, to: date,
  sales: rupiahSchema,
  /** Sales of lines with a known cost; the profit is worked out over these. */
  salesWithCost: rupiahSchema,
  /** Sales of lines whose cost is not known. */
  salesWithoutCost: rupiahSchema,
  linesWithoutCost: z.int(),
  costOfGoods: rupiahSchema,
  grossProfit: z.int(),
  /** Expenses of the period that are not purchases, and not cancelled. */
  operatingExpenses: rupiahSchema,
  profit: z.int(),
  complete: z.boolean(),
  expensesByCategory: z.array(z.object({ category: z.enum(EXPENSE_CATEGORIES), amount: rupiahSchema })),
  /** Best first; only lines with a known cost. At most 20. */
  products: z.array(z.object({ productName: z.string(), sales: rupiahSchema, costOfGoods: rupiahSchema, profit: z.int() })),
});
/**
 * Best sellers of a period: per product what sold, what it brought in and what it earned. `source` narrows to the Kasir or to online
 * orders. A product whose cost is not known on every line has no cost and no profit, never a guess.
 */
export const BEST_SELLER_SORTS = ['quantity', 'sales', 'profit'] as const;
export const BEST_SELLER_SOURCES = ['all', 'kasir', 'online'] as const;
export const BEST_SELLER_MAX = 25;
export const bestSellersQuery = z.object({
  from: date.optional(), to: date.optional(),
  source: z.enum(BEST_SELLER_SOURCES).default('all'),
  sort: z.enum(BEST_SELLER_SORTS).default('quantity'),
  limit: z.coerce.number().int().min(1).max(BEST_SELLER_MAX).default(10),
});
/** The Excel file lists more than the screen: up to `BEST_SELLER_EXPORT_MAX` goods, same period, source and order. */
export const BEST_SELLER_EXPORT_MAX = 200;
export const bestSellersExportQuery = bestSellersQuery.omit({ limit: true });
export const bestSellers = z.object({
  from: date, to: date,
  source: z.enum(BEST_SELLER_SOURCES), sort: z.enum(BEST_SELLER_SORTS),
  /** Sales of every product of the period (with this source), so a share can be worked out for the listed ones. */
  totalSales: rupiahSchema,
  items: z.array(z.object({
    productId: id.nullable(), name: z.string(), unit: z.string(),
    /** In the base unit of the product: a dus of 12 counts as 12 pcs. */
    quantity: stockQuantitySchema,
    sales: rupiahSchema,
    cost: rupiahSchema.nullable(),
    profit: z.int().nullable(),
  })),
});
/** The same over every awake stall of one owner (Juragan): goods are merged by name and base unit; `byStall` says where they sold. */
export const stallsBestSellers = z.object({
  from: date, to: date,
  source: z.enum(BEST_SELLER_SOURCES), sort: z.enum(BEST_SELLER_SORTS),
  totalSales: rupiahSchema, stallCount: z.int(),
  items: z.array(z.object({
    name: z.string(), unit: z.string(), quantity: stockQuantitySchema, sales: rupiahSchema,
    cost: rupiahSchema.nullable(), profit: z.int().nullable(),
    byStall: z.array(z.object({ storeId: id, name: z.string(), quantity: stockQuantitySchema })),
  })),
});
export const LOW_STOCK_MAX = 10;
export const lowStockQuery = z.object({ limit: z.coerce.number().int().min(1).max(LOW_STOCK_MAX).default(5) });
/** Tracked, active goods that are empty (`habis`) or at or under their own minimum (`menipis`). The counts cover all of them; `items` the first few. */
export const lowStock = z.object({
  emptyCount: z.int().min(0), lowCount: z.int().min(0),
  items: z.array(z.object({
    productId: id, name: z.string(), unit: z.string(),
    onHand: stockBalanceSchema, minimum: stockQuantitySchema.nullable(),
    level: z.enum(['habis', 'menipis']),
  })),
});

/* ---------- cashier shifts (RSP-3C) ---------- */
export const SHIFT_NOTE_MAX = 300;
export const SHIFT_AMOUNT_MAX = 1_000_000_000;
const shiftAmount = rupiahSchema.max(SHIFT_AMOUNT_MAX);
export const shiftOpenBody = z.strictObject({ openingFloat: shiftAmount });
/** `note` is required when the count differs from what the system expects; the server checks that, as it alone knows the expected cash. */
export const shiftCloseBody = z.strictObject({ countedCash: shiftAmount, note: z.string().trim().max(SHIFT_NOTE_MAX).optional() });
export const shift = z.object({
  id, cashierId: id, cashierName: z.string(), status: z.enum(SHIFT_STATUSES),
  openedAt: dateTime, closedAt: dateTime.nullable(), closedByName: z.string().nullable(),
  openingFloat: rupiahSchema,
  /** Known only once the shift is closed: the till is counted blind, so the cashier never sees it before. */
  expectedCash: z.int().nullable(), countedCash: rupiahSchema.nullable(), difference: z.int().nullable(),
  /** Money that came in during the shift without going into the drawer. */
  nonCash: z.object({ qris: rupiahSchema, transfer: rupiahSchema, bon: rupiahSchema }).nullable(),
  note: z.string().nullable(),
});
export const currentShift = z.object({
  shift: shift.nullable(),
  /** What the last closed shift counted: offered to the next cashier, who must confirm the figure when opening. Null before any shift. */
  suggestedOpeningFloat: rupiahSchema.nullable(),
});
export const shiftList = list(shift);
export const shiftListQuery = z.object({ ...page });
export const cashSummary = z.object({
  date, moneyIn: rupiahSchema, moneyOut: rupiahSchema, net: z.int(), unpaidOrders: rupiahSchema,
});


/* ---------- team: workers and attendance (stage 1, PO 24 Des 2026) ---------- */
const workDays = z.array(z.int().min(1).max(7)).min(1, 'Pilih hari kerja.').max(7)
  .refine((days) => new Set(days).size === days.length, 'Hari kerja tidak boleh dobel.');
const workerTask = z.string().trim().min(1).max(WORKER_TASK_MAX);
const attendanceStatus = z.enum(ATTENDANCE_STATUSES);
/** A person who works in a stall. `userId` is the employee account that records their own attendance, if they have one. */
export const worker = z.object({
  id, name: z.string(), task: z.string(), workDays: z.array(z.int()), userId: id.nullable(), active: z.boolean(),
  /** The name of the linked account as the owner typed it, so the list can say whose account it is. */
  linkedName: z.string().nullable(),
});
export const workerList = z.object({ limit: z.int(), activeCount: z.int(), items: z.array(worker) });
export const workerBody = z.strictObject({
  name: z.string().trim().min(2, 'Isi nama pekerja, paling sedikit 2 huruf.').max(80),
  task: workerTask.default('helper'),
  workDays: workDays.default([1, 2, 3, 4, 5, 6]),
  userId: id.optional(),
});
export const workerPatchBody = z.strictObject({
  name: z.string().trim().min(2, 'Isi nama pekerja, paling sedikit 2 huruf.').max(80).optional(),
  task: workerTask.optional(),
  workDays: workDays.optional(),
  /** `null` releases the account. */
  userId: id.nullable().optional(),
  active: z.boolean().optional(),
}).refine((body) => Object.keys(body).length > 0, 'Tidak ada yang diubah.');
export const attendanceQuery = z.object({ month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Bulan harus berbentuk TTTT-BB, contoh 2026-12.') });
export const attendanceDay = z.object({
  date, status: attendanceStatus, clockIn: dateTime.nullable(), clockOut: dateTime.nullable(), note: z.string().nullable(), source: z.enum(ATTENDANCE_SOURCES),
});
export const attendanceCounts = z.object({ hadir: z.int(), izin: z.int(), sakit: z.int(), alpa: z.int(), libur: z.int() });
export const attendanceMonth = z.object({
  month: z.string(), today: date, timeZone: z.string(),
  workers: z.array(z.object({ workerId: id, name: z.string(), task: z.string(), active: z.boolean(), counts: attendanceCounts, days: z.array(attendanceDay) })),
});
export const teamRecap = z.object({
  month: z.string(),
  workers: z.array(z.object({
    workerId: id, name: z.string(), task: z.string(), active: z.boolean(), counts: attendanceCounts,
    paid: rupiahSchema, advancesGiven: rupiahSchema, advanceBalance: rupiahSchema,
  })),
  totals: z.object({ paid: rupiahSchema, advancesGiven: rupiahSchema, advanceBalance: rupiahSchema }),
});
export const attendanceBody = z.strictObject({
  status: attendanceStatus, clockIn: dateTime.optional(), clockOut: dateTime.optional(), note: z.string().trim().max(200).optional(),
});
export const myAttendance = z.object({
  workerId: id, name: z.string(), task: z.string(), today: date, timeZone: z.string(), todayRecord: attendanceDay.nullable(), days: z.array(attendanceDay),
});


/* ---------- team: payroll (stage 2, PO 24 Des 2026) ---------- */
const payKind = z.enum(PAY_KINDS);
/** One pay rule. `amount` is rupiah for daily, weekly and monthly pay; `percentBp` is basis points (1% = 100) for profit share. */
export const payRule = z.object({
  kind: payKind, amount: rupiahSchema.nullable(), percentBp: z.int().nullable(), paidLeave: z.boolean(), paidSick: z.boolean(), effectiveFrom: date,
});
export const payRuleState = z.object({ current: payRule.nullable(), history: z.array(payRule) });
export const payRuleBody = z.strictObject({
  kind: payKind,
  amount: price.optional(),
  percentBp: z.int().min(1).max(10_000).optional(),
  /** Leave and sick days paid like a present day. Bawaan: izin tidak, sakit ya. */
  paidLeave: z.boolean().default(false),
  paidSick: z.boolean().default(true),
  /** From which day it applies; today when left out. */
  effectiveFrom: date.optional(),
}).superRefine((body, ctx) => {
  if (body.kind === 'bagi_hasil') {
    if (body.percentBp === undefined) ctx.addIssue({ code: 'custom', path: ['percentBp'], message: 'Isi persen bagi hasil.' });
    if (body.amount !== undefined) ctx.addIssue({ code: 'custom', path: ['amount'], message: 'Bagi hasil memakai persen, bukan nominal.' });
  } else {
    if (body.amount === undefined) ctx.addIssue({ code: 'custom', path: ['amount'], message: 'Isi nominal gaji.' });
    if (body.percentBp !== undefined) ctx.addIssue({ code: 'custom', path: ['percentBp'], message: 'Persen hanya untuk bagi hasil.' });
  }
});
export const payLine = z.strictObject({ kind: z.enum(['bonus', 'lembur', 'potongan']), label: z.string().trim().min(1, 'Isi keterangan.').max(60), amount: price });
export const payslipPreviewBody = z.strictObject({
  workerId: id, from: date, to: date, lines: z.array(payLine).max(20).default([]),
  /** The instalment of the worker's advances to take from this slip, oldest advance first. */
  advanceDeduction: rupiahSchema.default(0),
});
export const payslipPayBody = payslipPreviewBody;
export const payslipQuery = z.object({ workerId: id.optional(), from: date.optional(), to: date.optional() });
export const payslipCounts = z.object({ hadir: z.int(), izin: z.int(), sakit: z.int(), alpa: z.int(), unrecorded: z.int(), scheduled: z.int() });
/** A payslip. A preview has `id`, `status` and `paidAt` empty; a paid one has them and its numbers never change. */
export const payslip = z.object({
  id: id.nullable(), workerId: id, name: z.string(), from: date, to: date, kind: payKind,
  base: rupiahSchema, absenceDeduction: rupiahSchema, additions: rupiahSchema, manualDeductions: rupiahSchema, advanceDeduction: rupiahSchema, total: rupiahSchema,
  counts: payslipCounts, unpaidDays: z.int(), warnings: z.array(z.string()),
  lines: z.array(z.object({ kind: z.enum(['gaji_pokok', 'potongan_absen', ...PAYSLIP_LINE_KINDS, 'kasbon']), label: z.string(), amount: rupiahSchema })),
  /** What is left of the worker's advances, before this slip. */
  advanceBalance: rupiahSchema,
  status: z.enum(PAYSLIP_STATUSES).nullable(), paidAt: dateTime.nullable(),
});
export const payslipList = z.object({ items: z.array(payslip) });
export const advanceBody = z.strictObject({ amount: price, note: z.string().trim().max(200).optional(), date: date.optional() });
export const advance = z.object({ id, amount: rupiahSchema, balance: rupiahSchema, date, note: z.string().nullable() });
export const advanceList = z.object({ items: z.array(advance), totalBalance: rupiahSchema });
