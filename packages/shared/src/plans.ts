export const PLANS = ['pemula', 'pedagang', 'juragan'] as const;
export type Plan = (typeof PLANS)[number];

export const FEATURES = [
  'online_orders', 'price_confirmation', 'cashbook', 'pay_at_pickup', 'pos',
  'qris', 'customer_credit', 'profit_report', 'excel_export',
  'employees', 'workforce', 'multi_stall', 'priority_support',
  'master_catalog', 'basic_stock', 'multi_unit', 'wholesale_price', 'purchasing', 'low_stock_alert', 'stock_opname',
  'stock_report',
] as const;
export type Feature = (typeof FEATURES)[number];

/**
 * Pemula has every feature of Pedagang but the stock report (PO decisions, 12 and 13 Des 2026). What differs is the number of transactions a month
 * (`ordersPerMonth`, online orders and Kasir sales together) and the 100 active products.
 */
const PEMULA: readonly Feature[] = [
  'online_orders', 'price_confirmation', 'cashbook', 'pay_at_pickup', 'pos', 'master_catalog', 'basic_stock',
  'qris', 'customer_credit', 'profit_report', 'employees',
  'multi_unit', 'wholesale_price', 'purchasing', 'low_stock_alert', 'stock_opname',
];
/** The stock in and out report is a paid one (PO decision, 13 Des 2026): from Pedagang up, not on Pemula. */
/** Workers, their tasks and attendance start at Pedagang (PO decision, 24 Des 2026). */
const PEDAGANG: readonly Feature[] = [...PEMULA, 'stock_report', 'workforce'];

const PLAN_FEATURES: Record<Plan, readonly Feature[]> = {
  pemula: PEMULA,
  pedagang: PEDAGANG,
  juragan: [...PEDAGANG, 'excel_export', 'multi_stall', 'priority_support'],
};

export interface PlanLimits {
  /** null means unlimited. */
  ordersPerMonth: number | null;
  employees: number;
  /** null means unlimited. A downgraded store keeps extra products but cannot add more. */
  activeProducts: number | null;
  /** Stalls under one subscription: the main stall and the further ones. */
  stalls: number;
  /** Active worker records (with or without an account) in one stall. */
  workers: number;
}

const PLAN_LIMITS: Record<Plan, PlanLimits> = {
  pemula: { ordersPerMonth: 100, employees: 1, activeProducts: 100, stalls: 1, workers: 0 },
  pedagang: { ordersPerMonth: null, employees: 1, activeProducts: null, stalls: 1, workers: 5 },
  juragan: { ordersPerMonth: null, employees: 5, activeProducts: null, stalls: 3, workers: 15 },
};

/** Monthly transaction limit per plan (online orders and Kasir sales), for the database check (null means unlimited). */
export const ORDER_LIMITS: Record<Plan, number | null> = {
  pemula: PLAN_LIMITS.pemula.ordersPerMonth,
  pedagang: PLAN_LIMITS.pedagang.ordersPerMonth,
  juragan: PLAN_LIMITS.juragan.ordersPerMonth,
};

export interface StorePlan {
  /** The plan being paid for. */
  plan: Plan;
  trialEndsAt?: Date | null;
  /** End of the paid period. Empty means no end (a plan given by hand). */
  periodEndsAt?: Date | null;
}

export const TRIAL_DAYS = 30;
/** After the paid period ends, a paid plan still works this many days; then the store is lowered to Pemula (PRD). */
export const PLAN_GRACE_DAYS = 10;

/** The moment a paid plan stops counting after its period ended. */
export const graceEndsAt = (periodEndsAt: Date): Date => new Date(periodEndsAt.getTime() + PLAN_GRACE_DAYS * 86_400_000);

/**
 * The plan that really applies now. Computed when it is used, so no scheduled job has to lower a store.
 * The database has a copy of this rule in `toko_bisa_terima_pesanan` (migration 0012); a test keeps the two equal.
 */
export function effectivePlan(store: StorePlan, now: Date = new Date()): Plan {
  const lapsed = store.plan !== 'pemula' && store.periodEndsAt != null && now >= graceEndsAt(store.periodEndsAt);
  const paidFor: Plan = lapsed ? 'pemula' : store.plan;
  const trialing = store.trialEndsAt != null && store.trialEndsAt > now;
  return trialing && paidFor === 'pemula' ? 'pedagang' : paidFor;
}

export function canUse(feature: Feature, store: StorePlan, now?: Date): boolean {
  return PLAN_FEATURES[effectivePlan(store, now)].includes(feature);
}

/** The cheapest plan that includes `feature`, to tell a merchant what to upgrade to. */
export function lowestPlanWith(feature: Feature): Plan {
  return PLANS.find((plan) => PLAN_FEATURES[plan].includes(feature))!;
}

export const PLAN_LABELS: Record<Plan, string> = { pemula: 'Pemula', pedagang: 'Pedagang', juragan: 'Juragan' };

export function limitsFor(store: StorePlan, now?: Date): PlanLimits {
  return PLAN_LIMITS[effectivePlan(store, now)];
}

/**
 * A further stall sleeps while its main stall's plan no longer covers more than one stall: it can be looked at and exported, but
 * takes no orders and records nothing new. The database has the order part of this in `toko_bisa_terima_pesanan` (migration 0020).
 */
export const isAsleepStall = (parentStoreId: string | null, plan: StorePlan, now?: Date): boolean =>
  parentStoreId !== null && !canUse('multi_stall', plan, now);
