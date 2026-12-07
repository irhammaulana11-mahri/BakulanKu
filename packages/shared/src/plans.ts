export const PLANS = ['pemula', 'pedagang', 'juragan'] as const;
export type Plan = (typeof PLANS)[number];

export const FEATURES = [
  'online_orders', 'price_confirmation', 'cashbook', 'pay_at_pickup', 'pos',
  'qris', 'customer_credit', 'profit_report', 'excel_export',
  'employees', 'multi_stall', 'priority_support',
  'master_catalog', 'basic_stock', 'multi_unit', 'wholesale_price', 'purchasing', 'low_stock_alert', 'stock_opname',
] as const;
export type Feature = (typeof FEATURES)[number];

const FREE: readonly Feature[] = [
  'online_orders', 'price_confirmation', 'cashbook', 'pay_at_pickup', 'pos', 'master_catalog', 'basic_stock',
];
const PEDAGANG: readonly Feature[] = [
  ...FREE, 'qris', 'customer_credit', 'profit_report', 'employees',
  'multi_unit', 'wholesale_price', 'purchasing', 'low_stock_alert', 'stock_opname',
];

const PLAN_FEATURES: Record<Plan, readonly Feature[]> = {
  pemula: FREE,
  pedagang: PEDAGANG,
  juragan: [...PEDAGANG, 'excel_export', 'multi_stall', 'priority_support'],
};

export interface PlanLimits {
  /** null means unlimited. */
  ordersPerMonth: number | null;
  employees: number;
  /** null means unlimited. A downgraded store keeps extra products but cannot add more. */
  activeProducts: number | null;
}

const PLAN_LIMITS: Record<Plan, PlanLimits> = {
  pemula: { ordersPerMonth: 100, employees: 0, activeProducts: 100 },
  pedagang: { ordersPerMonth: null, employees: 1, activeProducts: null },
  juragan: { ordersPerMonth: null, employees: 5, activeProducts: null },
};

/** Monthly online-order limit per plan, for the database check (null means unlimited). */
export const ORDER_LIMITS: Record<Plan, number | null> = {
  pemula: PLAN_LIMITS.pemula.ordersPerMonth,
  pedagang: PLAN_LIMITS.pedagang.ordersPerMonth,
  juragan: PLAN_LIMITS.juragan.ordersPerMonth,
};

export interface StorePlan {
  /** The plan being paid for. Billing downgrades it to `pemula` after 10 unpaid days. */
  plan: Plan;
  trialEndsAt?: Date | null;
}

export const TRIAL_DAYS = 30;

export function effectivePlan(store: StorePlan, now: Date = new Date()): Plan {
  const trialing = store.trialEndsAt != null && store.trialEndsAt > now;
  return trialing && store.plan === 'pemula' ? 'pedagang' : store.plan;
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
