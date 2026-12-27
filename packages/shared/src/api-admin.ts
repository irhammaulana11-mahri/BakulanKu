/** Platform admin schemas: settings, registration queue, stores, users and audit log. */
import { z } from 'zod';
import { GOODS_CATEGORIES, REGISTRATION_STATUSES, AUDIT_CATEGORIES, AUDIT_RESULTS, STORE_STATUSES } from './constants';
import { STORE_ROLES } from './permissions';
import { phoneSchema } from './phone';
import { PLANS } from './plans';
import { id, date, dateTime, reason, list, page, ratingSummary, storeDeliveryInfo, starRating, reviewComment } from './api-base';

/** An empty field is sent as null. */
export const optionalText = (min: number, max: number) => z.string().trim().min(min).max(max).nullable();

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
export const maskedPhone = z.string();

export const adminStoreQuery = z.object({
  /** Part of the store name or slug, or a whole phone number of the owner. */
  q: z.string().trim().min(2).max(80).optional(),
  status: z.enum(STORE_STATUSES).optional(),
  plan: z.enum(PLANS).optional(),
  ...page,
});

export const adminStoreOwner = z.object({ id, name: z.string(), phone: maskedPhone });

/** Who turned the store off: the admin, or the system after 90 days with no completed transaction. Empty while active. */
export const deactivatedBy = z.enum(['admin_platform', 'sistem']).nullable();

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
