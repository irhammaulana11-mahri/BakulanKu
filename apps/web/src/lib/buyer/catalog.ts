import {
  distanceKm,
  formatQuantity,
  normalizePhone,
  parseStock,
  phoneSchema,
  type Quantity,
} from '@bakulanku/shared';
import type { RequestInput, ResponseOf } from '@/lib/api';
import type { HydratedCartLine, PublicProduct } from './cart';

export type PublicStore = ResponseOf<'getStore'>;
export type PickupChoice = 'secepatnya' | '1jam' | '2jam' | 'jam';

export interface CheckoutFormValues {
  buyerName: string;
  buyerPhone: string;
  pickupChoice: PickupChoice;
  pickupTime: string;
  note: string;
  /** 'qris' is paying up front (the store's QRIS or account, with proof); the default is paying at pickup. */
  paymentMethod: 'bayar_saat_ambil' | 'qris';
  delivery: {
    method: 'ambil_sendiri' | 'kirim';
    address: string;
    latitude: number | null;
    longitude: number | null;
  };
}

export const EMPTY_FORM: CheckoutFormValues = {
  buyerName: '',
  buyerPhone: '',
  pickupChoice: 'secepatnya',
  pickupTime: '',
  note: '',
  paymentMethod: 'bayar_saat_ambil',
  delivery: {
    method: 'ambil_sendiri',
    address: '',
    latitude: null,
    longitude: null,
  },
};

export type CheckoutErrors = Partial<
  Record<'buyerName' | 'buyerPhone' | 'pickupTime' | 'note' | 'cart' | 'delivery' | 'deliveryAddress', string>
>;

export type DeliveryPreviewResult =
  | { ok: true; fee: number }
  | { ok: false; reason: 'di_luar_jangkauan' }
  | { ok: false; reason: 'belum_pilih_titik' };

export const WEIGHED_QUICK_AMOUNTS: readonly { value: Quantity; label: string }[] = [
  { value: '0.25', label: '¼' },
  { value: '0.5', label: '½' },
  { value: '1', label: '1' },
];

export const PICKUP_CHOICES: readonly { value: PickupChoice; label: string }[] = [
  { value: 'secepatnya', label: 'Secepatnya' },
  { value: '1jam', label: '1 jam lagi' },
  { value: '2jam', label: '2 jam lagi' },
  { value: 'jam', label: 'Pilih jam' },
];

const DAY_NAMES: Record<number, string> = {
  0: 'Min',
  1: 'Sen',
  2: 'Sel',
  3: 'Rab',
  4: 'Kam',
  5: 'Jum',
  6: 'Sab',
  7: 'Min',
};

export function filterPublicProducts(
  products: readonly PublicProduct[],
  filter: { categoryId: string; q: string },
): PublicProduct[] {
  const query = filter.q.trim().toLowerCase();
  return products.filter((product) => {
    if (filter.categoryId !== 'semua' && product.categoryId !== filter.categoryId) return false;
    if (query && !product.name.toLowerCase().includes(query)) return false;
    return true;
  });
}

export function formatOpeningHours(hours: PublicStore['openingHours']): string | null {
  if (!hours) return null;
  const uniqueDays = [...new Set(hours.days.map((d) => (d === 0 ? 7 : d)))]
    .filter((d) => d >= 1 && d <= 7)
    .sort((a, b) => a - b);

  let dayText = '';
  if (uniqueDays.length === 7) {
    dayText = 'Setiap hari';
  } else if (uniqueDays.length >= 3 && uniqueDays.every((d, i) => i === 0 || d === uniqueDays[i - 1]! + 1)) {
    dayText = `${DAY_NAMES[uniqueDays[0]!]}–${DAY_NAMES[uniqueDays.at(-1)!]}`;
  } else if (uniqueDays.length > 0) {
    dayText = uniqueDays.map((d) => DAY_NAMES[d]).join(', ');
  }

  const timeRange = `${hours.open}–${hours.close}`;
  return dayText ? `${dayText} · ${timeRange}` : timeRange;
}

export function formatUnitContent(content: string, baseUnitName: string): string | null {
  const thousandths = parseStock(content);
  if (thousandths <= 1000n) return null;
  return `isi ${formatQuantity(content, baseUnitName)}`;
}

export function whatsappStoreUrl(phone: string): string {
  const normalized = normalizePhone(phone).replace(/^\+/, '');
  return `https://wa.me/${normalized}`;
}

export function buildPickupIso(
  choice: PickupChoice,
  pickupTime: string,
  now: Date = new Date(),
): { ok: true; value: string | null } | { ok: false; message: string } {
  if (choice === 'secepatnya') return { ok: true, value: null };
  if (choice === '1jam') return { ok: true, value: new Date(now.getTime() + 60 * 60_000).toISOString() };
  if (choice === '2jam') return { ok: true, value: new Date(now.getTime() + 2 * 60 * 60_000).toISOString() };

  const match = /^(\d{2}):(\d{2})$/.exec(pickupTime.trim());
  if (!match) return { ok: false, message: 'Pilih jam pengambilan hari ini.' };
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return { ok: false, message: 'Jam pengambilan tidak valid.' };

  const target = new Date(now);
  target.setHours(hours, minutes, 0, 0);
  if (target.getTime() < now.getTime() - 60_000) {
    return { ok: false, message: 'Jam ambil sudah lewat. Pilih jam setelah sekarang.' };
  }
  return { ok: true, value: target.toISOString() };
}

export function previewDeliveryFee(
  store: PublicStore & { latitude?: number | null; longitude?: number | null },
  point: { latitude: number; longitude: number } | null,
): DeliveryPreviewResult {
  if (!point) return { ok: false, reason: 'belum_pilih_titik' };
  if (
    store.delivery.enabled &&
    store.delivery.radiusKm != null &&
    store.latitude != null &&
    store.longitude != null
  ) {
    const km = distanceKm({ latitude: store.latitude, longitude: store.longitude }, point);
    if (km > store.delivery.radiusKm) {
      return { ok: false, reason: 'di_luar_jangkauan' };
    }
  }
  return { ok: true, fee: store.delivery.fee };
}

export function validateCheckout(
  values: CheckoutFormValues,
  lines: readonly HydratedCartLine[],
  store: PublicStore & { latitude?: number | null; longitude?: number | null },
  now: Date = new Date(),
): CheckoutErrors {
  const errors: CheckoutErrors = {};

  if (lines.length === 0) {
    errors.cart = 'Keranjang masih kosong.';
  } else if (lines.some((line) => !line.available)) {
    errors.cart = 'Hapus dulu barang yang sedang habis atau tidak tersedia.';
  }

  const trimmedName = values.buyerName.trim();
  if (trimmedName.length < 2) errors.buyerName = 'Nama minimal 2 huruf';
  else if (trimmedName.length > 80) errors.buyerName = 'Nama terlalu panjang (maksimal 80 huruf)';

  const phone = phoneSchema.safeParse(values.buyerPhone);
  if (!phone.success) errors.buyerPhone = phone.error.issues[0]?.message ?? 'Nomor WhatsApp tidak valid';

  const pickup = buildPickupIso(values.pickupChoice, values.pickupTime, now);
  if (!pickup.ok) errors.pickupTime = pickup.message;

  if (values.note.trim().length > 500) errors.note = 'Catatan paling banyak 500 huruf';

  if (values.delivery.method === 'kirim') {
    // The same rule as createOrderBody: a courier needs something to go on.
    if (values.delivery.address.trim().length < 3) errors.deliveryAddress = 'Alamat kirim wajib diisi.';
    if (values.delivery.latitude == null || values.delivery.longitude == null) {
      errors.delivery = 'Tandai lokasi pengiriman di peta.';
    } else if (
      store.delivery.enabled &&
      store.delivery.radiusKm != null &&
      store.latitude != null &&
      store.longitude != null
    ) {
      const km = distanceKm(
        { latitude: store.latitude, longitude: store.longitude },
        { latitude: values.delivery.latitude, longitude: values.delivery.longitude },
      );
      if (km > store.delivery.radiusKm) {
        errors.delivery = 'Di luar jangkauan pengiriman toko ini.';
      }
    }
  }

  return errors;
}

export function buildCreateOrderBody(
  values: CheckoutFormValues,
  lines: readonly HydratedCartLine[],
  now: Date = new Date(),
): RequestInput<'createOrder'>['body'] {
  const pickup = buildPickupIso(values.pickupChoice, values.pickupTime, now);
  if (!pickup.ok) throw new Error(pickup.message);

  const note = values.note.trim();
  return {
    buyerName: values.buyerName.trim(),
    buyerPhone: phoneSchema.parse(values.buyerPhone),
    source: 'web',
    paymentMethod: values.paymentMethod,
    pickupAt: pickup.value,
    ...(note ? { note } : {}),
    delivery:
      values.delivery.method === 'kirim'
        ? {
            method: 'kirim',
            address: values.delivery.address.trim(),
            latitude: values.delivery.latitude!,
            longitude: values.delivery.longitude!,
          }
        : { method: 'ambil_sendiri' },
    items: lines
      .filter((line) => line.available)
      .map((line) => ({
        productId: line.productId,
        unitId: line.unitId,
        quantity: line.quantity,
        allowSubstitute: line.allowSubstitute,
      })),
  };
}
