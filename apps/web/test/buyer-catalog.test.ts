import { apiSchema } from '@bakulanku/shared';
import type { ResponseOf } from '@/lib/api';
import { hydrateCart } from '@/lib/buyer/cart';
import {
  EMPTY_FORM,
  WEIGHED_QUICK_AMOUNTS,
  buildCreateOrderBody,
  buildPickupIso,
  filterPublicProducts,
  formatOpeningHours,
  formatUnitContent,
  previewDeliveryFee,
  validateCheckout,
  whatsappStoreUrl,
  type PublicStore,
} from '@/lib/buyer/catalog';
import { describe, expect, it } from 'vitest';

type PublicProduct = ResponseOf<'listStoreProducts'>['items'][number];

const ID = {
  cabai: '00000000-0000-4000-8000-000000000101',
  cabaiKg: '00000000-0000-4000-8000-000000000201',
  kopi: '00000000-0000-4000-8000-000000000102',
  kopiSachet: '00000000-0000-4000-8000-000000000202',
  kopiRenceng: '00000000-0000-4000-8000-000000000203',
  catSayur: '00000000-0000-4000-8000-000000000301',
  catMinuman: '00000000-0000-4000-8000-000000000302',
};

const STORE: PublicStore = {
  id: '00000000-0000-4000-8000-000000000001',
  slug: 'warung-siti',
  name: 'Warung Bu Siti',
  stall: 'Blok A-1',
  marketName: 'Pasar Baru',
  phone: '+6281234567890',
  openingHours: null,
  isAcceptingOrders: true,
  acceptsPrepay: true,
  rating: { average: null, count: 0 },
  delivery: { enabled: false, radiusKm: null, fee: 0 },
  latitude: -7.150975,
  longitude: 112.655264,
};

const PRODUCTS: PublicProduct[] = [
  {
    id: ID.cabai,
    name: 'Cabai Rawit Merah',
    categoryId: ID.catSayur,
    kind: 'timbang',
    photoId: null, serviceDurationHours: null, priceDate: '2026-12-07',
    units: [{ id: ID.cabaiKg, name: 'kg', content: '1', isBase: true, price: 60_000, available: true, wholesale: null }],
  },
  {
    id: ID.kopi,
    name: 'Kopi Kapal Api',
    categoryId: ID.catMinuman,
    kind: 'kemasan',
    photoId: null, serviceDurationHours: null, priceDate: null,
    units: [
      { id: ID.kopiSachet, name: 'sachet', content: '1', isBase: true, price: 1_500, available: true, wholesale: null },
      {
        id: ID.kopiRenceng, name: 'renceng', content: '10', isBase: false, price: 14_000, available: true,
        wholesale: { price: 13_000, minQuantity: '3' },
      },
    ],
  },
];

describe('filterPublicProducts', () => {
  it('filters by category and search text without case sensitivity', () => {
    expect(filterPublicProducts(PRODUCTS, { categoryId: 'semua', q: '' })).toHaveLength(2);
    expect(filterPublicProducts(PRODUCTS, { categoryId: ID.catSayur, q: '' }).map((p) => p.id)).toEqual([ID.cabai]);
    expect(filterPublicProducts(PRODUCTS, { categoryId: 'semua', q: '  kapal ' }).map((p) => p.id)).toEqual([ID.kopi]);
    expect(filterPublicProducts(PRODUCTS, { categoryId: ID.catSayur, q: 'kopi' })).toEqual([]);
  });
});

describe('display helpers', () => {
  it('offers quarter, half and one for weighed goods', () => {
    expect(WEIGHED_QUICK_AMOUNTS).toEqual([
      { value: '0.25', label: '¼' },
      { value: '0.5', label: '½' },
      { value: '1', label: '1' },
    ]);
  });

  it('formats opening hours cleanly in Indonesian', () => {
    expect(formatOpeningHours({ open: '06:00', close: '13:00', days: [1, 2, 3, 4, 5, 6, 7] })).toBe('Setiap hari · 06:00–13:00');
    expect(formatOpeningHours({ open: '06:00', close: '14:00', days: [1, 2, 3, 4, 5, 6] })).toBe('Sen–Sab · 06:00–14:00');
    expect(formatOpeningHours({ open: '07:00', close: '12:00', days: [1, 3, 5] })).toBe('Sen, Rab, Jum · 07:00–12:00');
    expect(formatOpeningHours(null)).toBeNull();
  });

  it('formats unit content when larger than 1 base unit', () => {
    expect(formatUnitContent('1', 'sachet')).toBeNull();
    expect(formatUnitContent('10', 'sachet')).toBe('isi 10 sachet');
    expect(formatUnitContent('2.5', 'kg')).toBe('isi 2,5 kg');
  });

  it('builds a wa.me link from an Indonesian phone number', () => {
    expect(whatsappStoreUrl('+6281234567890')).toBe('https://wa.me/6281234567890');
    expect(whatsappStoreUrl('0812-3456-7890')).toBe('https://wa.me/6281234567890');
  });
});

describe('pickup time and checkout validation', () => {
  const now = new Date('2026-12-07T02:00:00.000Z'); // 09:00 WIB

  it('computes pickup ISO timestamps for quick choices and custom time', () => {
    expect(buildPickupIso('secepatnya', '', now)).toEqual({ ok: true, value: null });
    expect(buildPickupIso('1jam', '', now)).toEqual({ ok: true, value: '2026-12-07T03:00:00.000Z' });
    expect(buildPickupIso('2jam', '', now)).toEqual({ ok: true, value: '2026-12-07T04:00:00.000Z' });

    const later = new Date(now.getTime() + 90 * 60_000);
    const hh = String(later.getHours()).padStart(2, '0');
    const mm = String(later.getMinutes()).padStart(2, '0');
    const custom = buildPickupIso('jam', `${hh}:${mm}`, now);
    expect(custom.ok).toBe(true);
    if (custom.ok) expect(custom.value).not.toBeNull();

    const earlier = new Date(now.getTime() - 30 * 60_000);
    const pastHh = String(earlier.getHours()).padStart(2, '0');
    const pastMm = String(earlier.getMinutes()).padStart(2, '0');
    const past = buildPickupIso('jam', `${pastHh}:${pastMm}`, now);
    expect(past.ok).toBe(false);
  });

  it('validates buyer name, phone, note, and cart availability', () => {
    const lines = hydrateCart([
      { productId: ID.cabai, unitId: ID.cabaiKg, quantity: '0.25', allowSubstitute: false },
      { productId: ID.kopi, unitId: ID.kopiRenceng, quantity: '3', allowSubstitute: true },
    ], PRODUCTS);

    const invalid = validateCheckout({
      ...EMPTY_FORM,
      buyerName: 'A',
      buyerPhone: '12345',
      pickupChoice: 'jam',
      pickupTime: '',
      note: '',
      paymentMethod: 'bayar_saat_ambil',
    }, lines, STORE, now);
    expect(invalid.buyerName).toBeDefined();
    expect(invalid.buyerPhone).toBeDefined();
    expect(invalid.pickupTime).toBeDefined();

    const valid = validateCheckout({
      ...EMPTY_FORM,
      buyerName: 'Bu Rina',
      buyerPhone: '0812 3456 7890',
      pickupChoice: '1jam',
      pickupTime: '',
      note: 'Cabai yang segar',
      paymentMethod: 'bayar_saat_ambil',
    }, lines, STORE, now);
    expect(valid).toEqual({});

    const payload = buildCreateOrderBody({
      ...EMPTY_FORM,
      buyerName: '  Bu Rina  ',
      buyerPhone: '0812 3456 7890',
      pickupChoice: '1jam',
      pickupTime: '',
      note: '  Cabai yang segar  ',
      paymentMethod: 'bayar_saat_ambil',
    }, lines, now);

    // Must match the shared API contract strictly (and never send client prices).
    const parsed = apiSchema.createOrderBody.parse(payload);
    expect(parsed).toEqual({
      buyerName: 'Bu Rina',
      buyerPhone: '+6281234567890',
      source: 'web',
      paymentMethod: 'bayar_saat_ambil',
      pickupAt: '2026-12-07T03:00:00.000Z',
      note: 'Cabai yang segar',
      delivery: { method: 'ambil_sendiri' },
      items: [
        { productId: ID.cabai, unitId: ID.cabaiKg, quantity: '0.25', allowSubstitute: false },
        { productId: ID.kopi, unitId: ID.kopiRenceng, quantity: '3', allowSubstitute: true },
      ],
    });
  });

  it('sends the chosen way to pay: up front or at pickup', () => {
    const lines = hydrateCart([{ productId: ID.cabai, unitId: ID.cabaiKg, quantity: '1', allowSubstitute: false }], PRODUCTS);
    const base = { ...EMPTY_FORM, buyerName: 'Bu Rina', buyerPhone: '0812 3456 7890', pickupChoice: 'secepatnya' as const, pickupTime: '', note: '' };
    expect(buildCreateOrderBody({ ...base, paymentMethod: 'qris' }, lines, now).paymentMethod).toBe('qris');
    expect(buildCreateOrderBody({ ...base, paymentMethod: 'bayar_saat_ambil' }, lines, now).paymentMethod).toBe('bayar_saat_ambil');
  });
});

describe('delivery checkout', () => {
  const now = new Date('2026-12-07T02:00:00.000Z');
  const storeWithDelivery = { ...STORE, delivery: { enabled: true, radiusKm: 2, fee: 3000 } };
  const farAwayPoint = { latitude: -7.25, longitude: 112.75 };

  it('previewDeliveryFee: free/paid within radius, refused outside it', () => {
    expect(previewDeliveryFee(storeWithDelivery, { latitude: STORE.latitude!, longitude: STORE.longitude! })).toEqual({ ok: true, fee: 3000 });
    expect(previewDeliveryFee({ ...STORE, delivery: { enabled: true, radiusKm: 2, fee: 0 } }, { latitude: STORE.latitude!, longitude: STORE.longitude! })).toEqual({ ok: true, fee: 0 });
    expect(previewDeliveryFee(storeWithDelivery, farAwayPoint)).toEqual({ ok: false, reason: 'di_luar_jangkauan' });
    expect(previewDeliveryFee(storeWithDelivery, null)).toEqual({ ok: false, reason: 'belum_pilih_titik' });
  });

  it('validateCheckout requires a point for delivery, and flags out-of-range', () => {
    const lines = hydrateCart([{ productId: ID.cabai, unitId: ID.cabaiKg, quantity: '1', allowSubstitute: false }], PRODUCTS);
    const base = { ...EMPTY_FORM, buyerName: 'Bu Rina', buyerPhone: '0812 3456 7890' };

    const missingPoint = { ...base, delivery: { method: 'kirim' as const, address: '', latitude: null, longitude: null } };
    expect(validateCheckout(missingPoint, lines, storeWithDelivery, now).delivery).toBe('Tandai lokasi pengiriman di peta.');

    const outOfRange = { ...base, delivery: { method: 'kirim' as const, address: 'Jl. Jauh', ...farAwayPoint } };
    expect(validateCheckout(outOfRange, lines, storeWithDelivery, now).delivery).toBe('Di luar jangkauan pengiriman toko ini.');

    const inRange = { ...base, delivery: { method: 'kirim' as const, address: 'Jl. Dekat', latitude: STORE.latitude!, longitude: STORE.longitude! } };
    expect(validateCheckout(inRange, lines, storeWithDelivery, now).delivery).toBeUndefined();
  });

  it('validateCheckout requires an address a courier can follow, but only for delivery', () => {
    const lines = hydrateCart([{ productId: ID.cabai, unitId: ID.cabaiKg, quantity: '1', allowSubstitute: false }], PRODUCTS);
    const base = { ...EMPTY_FORM, buyerName: 'Bu Rina', buyerPhone: '0812 3456 7890' };
    const point = { latitude: STORE.latitude!, longitude: STORE.longitude! };
    for (const address of ['', '   ', 'ab']) {
      const checked = validateCheckout({ ...base, delivery: { method: 'kirim' as const, address, ...point } }, lines, storeWithDelivery, now);
      expect(checked.deliveryAddress).toBe('Alamat kirim wajib diisi.');
    }
    expect(validateCheckout({ ...base, delivery: { method: 'kirim' as const, address: 'Jl.', ...point } }, lines, storeWithDelivery, now).deliveryAddress).toBeUndefined();
    expect(validateCheckout({ ...base, delivery: { method: 'ambil_sendiri' as const, address: '', latitude: null, longitude: null } }, lines, storeWithDelivery, now).deliveryAddress).toBeUndefined();
  });

  it('buildCreateOrderBody carries the delivery point through', () => {
    const lines = hydrateCart([{ productId: ID.cabai, unitId: ID.cabaiKg, quantity: '1', allowSubstitute: false }], PRODUCTS);
    const values = {
      ...EMPTY_FORM,
      buyerName: 'Bu Rina',
      buyerPhone: '0812 3456 7890',
      delivery: { method: 'kirim' as const, address: '  Jl. Mawar  ', latitude: -7.15, longitude: 112.65 },
    };
    const body = buildCreateOrderBody(values, lines, now);
    expect(body.delivery).toEqual({ method: 'kirim', address: 'Jl. Mawar', latitude: -7.15, longitude: 112.65 });
    expect(() => apiSchema.createOrderBody.parse(body)).not.toThrow();
  });
});
