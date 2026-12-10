import { canUse, limitsFor, type Permission, type StorePlan } from '@bakulanku/shared';
import type { ResponseOf } from '@/lib/api';

export type MeStore = ResponseOf<'getMe'>['stores'][number];

/** The stalls the user works in (owner or staff), main stalls first. */
export const workingStores = (me: { stores: MeStore[] }): MeStore[] =>
  me.stores.filter((store) => store.role !== 'pembeli').sort((a, b) => Number(Boolean(a.parentStoreId)) - Number(Boolean(b.parentStoreId)));

/** The stall the merchant screens work on: the one chosen on this device if still there, else the first (a main stall). */
export function pickMerchantStore(me: { stores: MeStore[] }, preferredId?: string | null): MeStore | null {
  const stores = workingStores(me);
  return stores.find((store) => store.storeId === preferredId) ?? stores[0] ?? null;
}

export interface MerchantAccess {
  canEditProducts: boolean;
  /** Stock numbers and history. */
  canSeeStock: boolean;
  /** Goods in, damaged, recount. Owner only, audited by the API. */
  canAdjustStock: boolean;
  multiUnit: boolean;
  wholesale: boolean;
  lowStockAlert: boolean;
  /** Purchases (kulakan) exist, so goods come in through one. */
  purchasing: boolean;
  /** null means unlimited. */
  productLimit: number | null;
}

export function storePlan(store: MeStore): StorePlan {
  return {
    plan: store.plan,
    trialEndsAt: store.trialEndsAt ? new Date(store.trialEndsAt) : null,
    periodEndsAt: store.periodEndsAt ? new Date(store.periodEndsAt) : null,
  };
}

/**
 * What the product screens show. Only hides things: the API enforces the same permissions
 * (resolved by the server into /me) and plan features.
 */
export function merchantAccess(store: MeStore, now: Date = new Date()): MerchantAccess {
  const plan = storePlan(store);
  const can = (permission: Permission) => store.permissions.includes(permission);
  const basicStock = canUse('basic_stock', plan, now);
  return {
    canEditProducts: can('produk.ubah'),
    canSeeStock: basicStock && can('stok.lihat'),
    canAdjustStock: basicStock && can('stok.opname'),
    multiUnit: canUse('multi_unit', plan, now),
    wholesale: canUse('wholesale_price', plan, now),
    lowStockAlert: canUse('low_stock_alert', plan, now),
    purchasing: canUse('purchasing', plan, now),
    productLimit: limitsFor(plan, now).activeProducts,
  };
}
