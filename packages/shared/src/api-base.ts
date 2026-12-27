/** Small zod building blocks shared by every API schema file (not part of the public surface). */
import { z } from 'zod';
import { OTP_LENGTH } from './constants';
import { rupiahSchema } from './money';
import { quantitySchema } from './quantity';
import { stockQuantitySchema } from './units';

export const id = z.uuid();

export const date = z.iso.date();

export const dateTime = z.iso.datetime({ offset: true });

export const price = rupiahSchema.min(1);

export const name = z.string().trim().min(2).max(80);

export const note = z.string().trim().max(500);

export const reason = z.string().trim().min(3).max(300);

export const positiveQuantity = quantitySchema.refine((q) => /[1-9]/.test(q), 'Jumlah harus lebih dari nol');

export const positiveStock = stockQuantitySchema.refine((q) => /[1-9]/.test(q), 'Jumlah harus lebih dari nol');

export const distinct = (values: readonly string[]) => new Set(values).size === values.length;

export const otpCode = z.string().regex(new RegExp(`^\\d{${OTP_LENGTH}}$`), 'Kode harus 6 angka');

export const list = <T extends z.ZodType>(item: T) => z.object({ items: z.array(item), nextCursor: z.string().nullable() });

export const page = { cursor: z.string().max(200).optional(), limit: z.coerce.number().int().min(1).max(100).default(30) };

/** One rating per completed order; the average and count are by distinct phone number, not by rating (PO decision). */
export const ratingSummary = z.object({ average: z.number().nullable(), count: z.int() });

/** Delivery as the store set it up: whether it is on, how far it reaches, and the flat fee. */
export const storeDeliveryInfo = z.object({ enabled: z.boolean(), radiusKm: z.number().nullable(), fee: rupiahSchema });

export const starRating = z.int().min(1).max(5);

export const reviewComment = z.string().trim().max(500).nullable();
