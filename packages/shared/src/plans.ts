export const PLANS = ['pemula', 'pedagang', 'juragan'] as const;
export type Plan = (typeof PLANS)[number];

export const FEATURES = [
  'online_orders', 'price_confirmation', 'cashbook', 'pay_at_pickup', 'pos',
  'qris', 'customer_credit', 'profit_report', 'excel_export',
  'employees', 'multi_stall', 'priority_support',
] as const;
export type Feature = (typeof FEATURES)[number];

const FREE: readonly Feature[] = ['online_orders', 'price_confirmation', 'cashbook', 'pay_at_pickup', 'pos'];
const PEDAGANG: readonly Feature[] = [...FREE, 'qris', 'customer_credit', 'profit_report', 'employees'];

const PLAN_FEATURES: Record<Plan, readonly Feature[]> = {
  pemula: FREE,
  pedagang: PEDAGANG,
  juragan: [...PEDAGANG, 'excel_export', 'multi_stall', 'priority_support'],
};

export interface PlanLimits {
  /** null means unlimited. */
  ordersPerMonth: number | null;
  employees: number;
}

const PLAN_LIMITS: Record<Plan, PlanLimits> = {
  pemula: { ordersPerMonth: 100, employees: 0 },
  pedagang: { ordersPerMonth: null, employees: 1 },
  juragan: { ordersPerMonth: null, employees: 5 },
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

export function limitsFor(store: StorePlan, now?: Date): PlanLimits {
  return PLAN_LIMITS[effectivePlan(store, now)];
}
