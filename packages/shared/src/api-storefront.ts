/** Public store, reviews, store search and public catalog schemas. */
import { z } from 'zod';
import { GOODS_CATEGORIES } from './constants';
import { PRODUCT_KINDS } from './product';
import { quantitySchema } from './quantity';
import { stockQuantitySchema } from './units';
import { id, date, dateTime, price, list, page, ratingSummary, storeDeliveryInfo, starRating, reviewComment } from './api-base';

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

export const wholesalePrice = z.object({ price, minQuantity: quantitySchema });

export const productUnitFields = {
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
