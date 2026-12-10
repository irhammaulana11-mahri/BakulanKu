import { describe, expect, it } from 'vitest';
import { merchantAccess, pickMerchantStore, type MeStore } from '@/lib/merchant/access';

const NOW = new Date('2026-12-07T03:00:00Z');
const OWNER_PERMISSIONS: MeStore['permissions'] = [
  'pesanan.lihat', 'pesanan.proses', 'produk.lihat', 'produk.ubah', 'stok.lihat', 'stok.opname', 'kas.lihat_laporan',
];

function store(overrides: Partial<MeStore> = {}): MeStore {
  return {
    storeId: '0b9f3f1e-8f4c-4c38-9a53-1f6f0c1c2a10', slug: 'sayur-bu-sri', name: 'Sayur Bu Sri', role: 'pemilik',
    permissions: OWNER_PERMISSIONS, plan: 'pedagang', trialEndsAt: null, ...overrides,
  };
}

describe('pickMerchantStore', () => {
  it('takes the first store the user works in, skipping stores where they only buy', () => {
    const buyer = store({ role: 'pembeli', permissions: [] });
    const staff = store({ role: 'karyawan', permissions: ['produk.lihat'] });
    expect(pickMerchantStore({ stores: [buyer, staff] })).toBe(staff);
  });

  it('puts a main stall before a further one, and follows the stall chosen on this device while it still exists', () => {
    const further = store({ storeId: 'b0000000-0000-4000-8000-000000000002', parentStoreId: 'a0000000-0000-4000-8000-000000000001' });
    const main = store({ storeId: 'a0000000-0000-4000-8000-000000000001' });
    expect(pickMerchantStore({ stores: [further, main] })).toBe(main);
    expect(pickMerchantStore({ stores: [further, main] }, further.storeId)).toBe(further);
    expect(pickMerchantStore({ stores: [further, main] }, 'gone')).toBe(main);
  });

  it('is null when the user has no stall', () => {
    expect(pickMerchantStore({ stores: [] })).toBeNull();
    expect(pickMerchantStore({ stores: [store({ role: 'pembeli', permissions: [] })] })).toBeNull();
  });
});

describe('merchantAccess', () => {
  it('lets an owner on the Pedagang plan do everything on the product screens', () => {
    expect(merchantAccess(store(), NOW)).toEqual({
      canEditProducts: true, canSeeStock: true, canAdjustStock: true,
      multiUnit: true, wholesale: true, lowStockAlert: true, purchasing: true, productLimit: null,
    });
  });

  it('hides multi-unit, wholesale and low-stock marks on Pemula, with its 100 product limit', () => {
    const access = merchantAccess(store({ plan: 'pemula' }), NOW);
    expect(access).toMatchObject({ multiUnit: false, wholesale: false, lowStockAlert: false, productLimit: 100 });
    // Basic stock is on every plan, so a Pemula owner can still correct one product.
    expect(access).toMatchObject({ canSeeStock: true, canAdjustStock: true });
  });

  it('treats a Pemula store in its trial as Pedagang until the trial ends', () => {
    const trial = store({ plan: 'pemula', trialEndsAt: '2026-12-20T00:00:00.000Z' });
    expect(merchantAccess(trial, NOW)).toMatchObject({ multiUnit: true, wholesale: true, productLimit: null });
    expect(merchantAccess(trial, new Date('2026-12-21T00:00:00Z'))).toMatchObject({ multiUnit: false, productLimit: 100 });
  });

  it('applies the same rule as the API when the paid period has run out (W-07d, stage 2)', () => {
    const lapsed = store({ plan: 'pedagang', periodEndsAt: '2026-11-20T00:00:00.000Z' });
    // Ten days of grace from 20 Nov end on 30 Nov.
    expect(merchantAccess(lapsed, new Date('2026-11-29T23:59:59Z'))).toMatchObject({ multiUnit: true, wholesale: true, productLimit: null });
    expect(merchantAccess(lapsed, new Date('2026-11-30T00:00:00Z'))).toMatchObject({ multiUnit: false, wholesale: false, productLimit: 100 });
    // A plan with no end date never lapses, and an older /me without the field behaves the same.
    expect(merchantAccess(store({ periodEndsAt: null }), NOW)).toMatchObject({ multiUnit: true, productLimit: null });
    expect(merchantAccess(store(), NOW)).toMatchObject({ multiUnit: true, productLimit: null });
  });

  it('follows the permissions from /me, not the role name', () => {
    const staff = store({ role: 'karyawan', permissions: ['produk.lihat', 'stok.lihat'] });
    expect(merchantAccess(staff, NOW)).toMatchObject({ canEditProducts: false, canSeeStock: true, canAdjustStock: false });
    const trusted = store({ role: 'karyawan', permissions: ['produk.lihat', 'produk.ubah'] });
    expect(merchantAccess(trusted, NOW)).toMatchObject({ canEditProducts: true, canSeeStock: false });
  });
});
