import type { ResponseOf } from '@/lib/api';
import {
  CART_STORAGE_PREFIX,
  cartLineKey,
  cartStorageKey,
  clearStoredCart,
  hydrateCart,
  readStoredCart,
  removeCartItem,
  setCartAllowSubstitute,
  setCartQuantity,
  summarizeCart,
  upsertCartItem,
  writeStoredCart,
  type CartItem,
} from '@/lib/buyer/cart';
import { describe, expect, it } from 'vitest';

type PublicProduct = ResponseOf<'listStoreProducts'>['items'][number];

const ID = {
  cabai: '00000000-0000-4000-8000-000000000101',
  cabaiKg: '00000000-0000-4000-8000-000000000201',
  kopi: '00000000-0000-4000-8000-000000000102',
  kopiSachet: '00000000-0000-4000-8000-000000000202',
  kopiRenceng: '00000000-0000-4000-8000-000000000203',
  beras: '00000000-0000-4000-8000-000000000103',
  berasKarung: '00000000-0000-4000-8000-000000000204',
  sabun: '00000000-0000-4000-8000-000000000104',
  sabunPcs: '00000000-0000-4000-8000-000000000205',
  catSayur: '00000000-0000-4000-8000-000000000301',
  catMinuman: '00000000-0000-4000-8000-000000000302',
};

const CATALOG: PublicProduct[] = [
  {
    id: ID.cabai,
    name: 'Cabai Rawit Merah',
    categoryId: ID.catSayur,
    kind: 'timbang',
    photoId: null, serviceDurationHours: null, priceDate: '2026-12-07',
    units: [
      { id: ID.cabaiKg, name: 'kg', content: '1', isBase: true, price: 61_500, available: true, wholesale: null },
    ],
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
  {
    id: ID.beras,
    name: 'Beras Rojolele 5 kg',
    categoryId: ID.catMinuman,
    kind: 'kemasan',
    photoId: null, serviceDurationHours: null, priceDate: null,
    units: [
      { id: ID.berasKarung, name: 'karung', content: '1', isBase: true, price: 73_250, available: true, wholesale: null },
    ],
  },
  {
    id: ID.sabun,
    name: 'Sabun Mandi',
    categoryId: ID.catMinuman,
    kind: 'kemasan',
    photoId: null, serviceDurationHours: null, priceDate: null,
    units: [
      { id: ID.sabunPcs, name: 'pcs', content: '1', isBase: true, price: 4_500, available: false, wholesale: null },
    ],
  },
];

function memoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() { return data.size; },
    clear() { data.clear(); },
    key(index: number) { return [...data.keys()][index] ?? null; },
    getItem(key: string) { return data.get(key) ?? null; },
    removeItem(key: string) { data.delete(key); },
    setItem(key: string, value: string) { data.set(key, value); },
  };
}

describe('buyer cart mutations', () => {
  it('adds items, updates quantities, and removes when quantity hits zero', () => {
    let items: CartItem[] = [];
    items = upsertCartItem(items, { productId: ID.cabai, unitId: ID.cabaiKg, quantity: '0.25' });
    expect(items).toEqual([{ productId: ID.cabai, unitId: ID.cabaiKg, quantity: '0.25', allowSubstitute: false }]);

    items = setCartQuantity(items, ID.cabai, ID.cabaiKg, '0.5');
    expect(items[0]?.quantity).toBe('0.5');

    items = setCartQuantity(items, ID.cabai, ID.cabaiKg, '0');
    expect(items).toEqual([]);
  });

  it('keeps different units of the same product as separate lines', () => {
    let items: CartItem[] = [];
    items = upsertCartItem(items, { productId: ID.kopi, unitId: ID.kopiSachet, quantity: '2' });
    items = upsertCartItem(items, { productId: ID.kopi, unitId: ID.kopiRenceng, quantity: '1' });
    expect(items).toHaveLength(2);
    expect(cartLineKey(ID.kopi, ID.kopiSachet)).not.toBe(cartLineKey(ID.kopi, ID.kopiRenceng));

    items = removeCartItem(items, ID.kopi, ID.kopiSachet);
    expect(items).toHaveLength(1);
    expect(items[0]?.unitId).toBe(ID.kopiRenceng);
  });

  it('toggles allowSubstitute on a single line only', () => {
    let items: CartItem[] = [
      { productId: ID.kopi, unitId: ID.kopiSachet, quantity: '2', allowSubstitute: false },
      { productId: ID.kopi, unitId: ID.kopiRenceng, quantity: '1', allowSubstitute: false },
    ];
    items = setCartAllowSubstitute(items, ID.kopi, ID.kopiRenceng, true);
    expect(items[0]?.allowSubstitute).toBe(false);
    expect(items[1]?.allowSubstitute).toBe(true);
  });
});

describe('hydrateCart and summarizeCart', () => {
  it('applies weighed rounding to weighed goods and exact pricing to packaged goods', () => {
    // 0.25 * 61500 = 15375 -> rounds to nearest Rp100 = 15400
    // 1 * 73250 = 73250 (packaged goods never round to Rp100)
    const lines = hydrateCart([
      { productId: ID.cabai, unitId: ID.cabaiKg, quantity: '0.25', allowSubstitute: false },
      { productId: ID.beras, unitId: ID.berasKarung, quantity: '1', allowSubstitute: true },
    ], CATALOG);

    expect(lines[0]).toMatchObject({
      productName: 'Cabai Rawit Merah',
      weighed: true,
      appliedUnitPrice: 61_500,
      subtotal: 15_400,
      available: true,
      wholesaleApplied: false,
    });
    expect(lines[1]).toMatchObject({
      productName: 'Beras Rojolele 5 kg',
      weighed: false,
      appliedUnitPrice: 73_250,
      subtotal: 73_250,
      available: true,
      allowSubstitute: true,
    });

    const summary = summarizeCart(lines);
    expect(summary).toEqual({
      lineCount: 2,
      estimatedTotal: 88_650,
      hasWeighedItems: true,
      unavailableCount: 0,
    });
  });

  it('applies wholesale price only when quantity reaches minQuantity and wholesale is cheaper', () => {
    const below = hydrateCart([
      { productId: ID.kopi, unitId: ID.kopiRenceng, quantity: '2', allowSubstitute: false },
    ], CATALOG);
    expect(below[0]).toMatchObject({ appliedUnitPrice: 14_000, subtotal: 28_000, wholesaleApplied: false });

    const atLimit = hydrateCart([
      { productId: ID.kopi, unitId: ID.kopiRenceng, quantity: '3', allowSubstitute: false },
    ], CATALOG);
    expect(atLimit[0]).toMatchObject({ appliedUnitPrice: 13_000, subtotal: 39_000, wholesaleApplied: true });

    // Daily price drops below fixed wholesale price: cheaper normal price wins.
    const cheaperDaily: PublicProduct[] = [{
      ...CATALOG[0]!,
      units: [{
        ...CATALOG[0]!.units[0]!,
        price: 50_000,
        wholesale: { price: 55_000, minQuantity: '2' },
      }],
    }];
    const lines = hydrateCart([
      { productId: ID.cabai, unitId: ID.cabaiKg, quantity: '3', allowSubstitute: false },
    ], cheaperDaily);
    expect(lines[0]).toMatchObject({ appliedUnitPrice: 50_000, subtotal: 150_000, wholesaleApplied: false });
  });

  it('flags out-of-stock or removed items without losing them so the buyer can review', () => {
    const missingId = '00000000-0000-4000-8000-000000000999';
    const lines = hydrateCart([
      { productId: ID.sabun, unitId: ID.sabunPcs, quantity: '1', allowSubstitute: false },
      { productId: missingId, unitId: missingId, quantity: '1', allowSubstitute: false, fallbackName: 'Gula Lama', fallbackUnit: 'kg' },
    ], CATALOG);

    expect(lines[0]).toMatchObject({ available: false, unavailableReason: 'habis', subtotal: 0 });
    expect(lines[1]).toMatchObject({
      available: false, unavailableReason: 'tidak_tersedia', productName: 'Gula Lama', unitName: 'kg', subtotal: 0,
    });
    expect(summarizeCart(lines)).toMatchObject({ estimatedTotal: 0, unavailableCount: 2 });
  });
});

describe('cart persistence', () => {
  it('saves and reloads cart items scoped per store slug', () => {
    const storage = memoryStorage();
    const cart: CartItem[] = [
      { productId: ID.cabai, unitId: ID.cabaiKg, quantity: '0.5', allowSubstitute: false, fallbackName: 'Cabai Rawit Merah', fallbackUnit: 'kg' },
      { productId: ID.kopi, unitId: ID.kopiRenceng, quantity: '3', allowSubstitute: true, fallbackName: 'Kopi Kapal Api', fallbackUnit: 'renceng' },
    ];
    writeStoredCart('warung-bu-siti', cart, storage);
    expect(cartStorageKey('warung-bu-siti')).toBe(`${CART_STORAGE_PREFIX}warung-bu-siti`);
    expect(readStoredCart('warung-bu-siti', storage)).toEqual(cart);
    expect(readStoredCart('toko-lain', storage)).toEqual([]);

    clearStoredCart('warung-bu-siti', storage);
    expect(readStoredCart('warung-bu-siti', storage)).toEqual([]);
  });

  it('ignores corrupted or invalid data in storage instead of crashing', () => {
    const storage = memoryStorage();
    storage.setItem(cartStorageKey('rusak'), '{bukan-json');
    expect(readStoredCart('rusak', storage)).toEqual([]);

    storage.setItem(cartStorageKey('sebagian'), JSON.stringify([
      { productId: 'bukan-uuid', unitId: ID.cabaiKg, quantity: '1', allowSubstitute: false },
      { productId: ID.cabai, unitId: ID.cabaiKg, quantity: '0', allowSubstitute: false },
      { productId: ID.kopi, unitId: ID.kopiSachet, quantity: '2', allowSubstitute: true },
    ]));
    expect(readStoredCart('sebagian', storage)).toEqual([
      { productId: ID.kopi, unitId: ID.kopiSachet, quantity: '2', allowSubstitute: true },
    ]);
  });
});
