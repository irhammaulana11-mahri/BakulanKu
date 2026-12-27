/** Order, pickup and point-of-sale (Kasir, bills) schemas. */
import { z } from 'zod';
import { ORDER_ITEM_STATUSES, ORDER_SOURCES, PAYMENT_CHANNELS, PAYMENT_METHODS, PICKUP_CODE_LENGTH, SUBSTITUTE_ANSWERS, ORDER_PROOF_STATUSES, PROOF_TYPES } from './constants';
import { ACCEPT_BLOCKERS } from './direct-accept';
import { rupiahSchema } from './money';
import { ORDER_STATUSES } from './order-status';
import { phoneSchema } from './phone';
import { quantitySchema } from './quantity';
import { stockBalanceSchema, stockQuantitySchema } from './units';
import { id, date, dateTime, name, note, positiveQuantity, distinct, otpCode, list, page, starRating, reviewComment } from './api-base';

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

/** "Cari pesanan saya": the number, then the code that WhatsApp sent to it. No session is made; the answer is the running orders, the finished and cancelled ones of the last 30 days, and their links. */
export const findOrdersBody = z.strictObject({ phone: phoneSchema });

export const findOrdersVerifyBody = z.strictObject({ phone: phoneSchema, code: otpCode });

export const foundOrders = z.object({
  orders: z.array(z.object({
    orderId: id, trackingToken: z.string(), code: z.string(), storeName: z.string(), storeSlug: z.string(), status: z.enum(ORDER_STATUSES),
    total: rupiahSchema, createdAt: z.string(),
  })).max(30),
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

export const posLines = z.array(z.strictObject({ productId: id, unitId: id, quantity: positiveQuantity })).min(1).max(50);

/** How a Kasir sale is paid: shared by a direct sale and by paying an open bill. */
export const posPaymentFields = {
  /** How the buyer paid at the stall. Online QRIS is not a stall payment; `bon` puts it on a customer's credit instead of the cash book. */
  paymentChannel: z.enum(POS_PAYMENTS),
  /** The customer whose bon this is: required for `bon`, and only for it. */
  customerId: id.optional(),
};

export const bonNamesCustomer = (sale: { paymentChannel: string; customerId?: string | undefined }) =>
  (sale.paymentChannel === 'bon') === (sale.customerId !== undefined);

export const BON_MESSAGE = 'Bon harus menyebut pelanggannya, dan hanya bon';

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
