/** Store settings, profile, bank account, QRIS, WhatsApp settings and gateways. */
import { z } from 'zod';
import { GOODS_CATEGORIES, BANK_NAMES, STORE_STATUSES, WA_GATEWAY_IDS, WA_SESSION_STATUSES } from './constants';
import { rupiahSchema } from './money';
import { isSafeGatewayUrl, WA_PROVIDER_IDS, waProviderUsesSession } from './wa-gateway-config';
import { id, dateTime, name, distinct, storeDeliveryInfo } from './api-base';
import { deactivatedBy } from './api-admin';

/* ---------- store settings ---------- */
export const clockTime = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Jam ditulis seperti 05:30');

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
export const gatewayUrl = z.string().trim().max(190).refine(isSafeGatewayUrl, 'Alamat harus diawali https:// dan berupa nama situs huruf kecil, tanpa kata sandi atau nomor port');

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
