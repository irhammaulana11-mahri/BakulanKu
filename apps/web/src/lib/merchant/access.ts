import { canUse, limitsFor, type Permission, type StorePlan } from '@bakulanku/shared';
import type { ResponseOf } from '@/lib/api';

export type MeStore = ResponseOf<'getMe'>['stores'][number];

/** The stall the merchant screens work on: the first store the user works in (owner or staff). */
export function pickMerchantStore(me: { stores: MeStore[] }): MeStore | null {
  return me.stores.find((store) => store.role !== 'pembeli') ?? null;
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
