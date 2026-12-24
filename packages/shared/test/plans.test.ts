import { describe, expect, it } from 'vitest';
import { FEATURES, PLAN_GRACE_DAYS, canUse, effectivePlan, graceEndsAt, limitsFor, lowestPlanWith, type Feature, type Plan } from '../src/plans';

// Mirrors the "Fitur per paket" table in the PRD.
const TABLE: Record<Feature, Record<Plan, boolean>> = {
  online_orders: { pemula: true, pedagang: true, juragan: true },
  price_confirmation: { pemula: true, pedagang: true, juragan: true },
  cashbook: { pemula: true, pedagang: true, juragan: true },
  pay_at_pickup: { pemula: true, pedagang: true, juragan: true },
  pos: { pemula: true, pedagang: true, juragan: true },
  qris: { pemula: true, pedagang: true, juragan: true },
  customer_credit: { pemula: true, pedagang: true, juragan: true },
  profit_report: { pemula: true, pedagang: true, juragan: true },
  excel_export: { pemula: false, pedagang: false, juragan: true },
  // CR-01 (PRD v0.3). A one-product stock correction is part of basic stock; opname is the bulk session.
  master_catalog: { pemula: true, pedagang: true, juragan: true },
  basic_stock: { pemula: true, pedagang: true, juragan: true },
  multi_unit: { pemula: true, pedagang: true, juragan: true },
  wholesale_price: { pemula: true, pedagang: true, juragan: true },
  purchasing: { pemula: true, pedagang: true, juragan: true },
  low_stock_alert: { pemula: true, pedagang: true, juragan: true },
  stock_opname: { pemula: true, pedagang: true, juragan: true },
  // The stock in and out report is paid: Pedagang and Juragan only (PO, 13 Des 2026).
  stock_report: { pemula: false, pedagang: true, juragan: true },
  employees: { pemula: true, pedagang: true, juragan: true },
  workforce: { pemula: false, pedagang: true, juragan: true },
  multi_stall: { pemula: false, pedagang: false, juragan: true },
  priority_support: { pemula: false, pedagang: false, juragan: true },
};
const now = new Date('2026-12-07T00:00:00Z');

describe('plans', () => {
  it('covers every feature', () => expect(Object.keys(TABLE).sort()).toEqual([...FEATURES].sort()));
  for (const [feature, row] of Object.entries(TABLE))
    it.each(Object.entries(row))(`${feature} on %s -> %s`, (plan, allowed) => {
      expect(canUse(feature as Feature, { plan: plan as Plan }, now)).toBe(allowed);
    });

  it('has the PRD limits', () => {
    expect(limitsFor({ plan: 'pemula' }, now)).toEqual({ ordersPerMonth: 100, employees: 1, activeProducts: 100, stalls: 1, workers: 0 });
    expect(limitsFor({ plan: 'pedagang' }, now)).toEqual({ ordersPerMonth: null, employees: 1, activeProducts: null, stalls: 1, workers: 5 });
    expect(limitsFor({ plan: 'juragan' }, now)).toEqual({ ordersPerMonth: null, employees: 5, activeProducts: null, stalls: 3, workers: 15 });
  });

  it('treats an active trial as Pedagang and an expired one as the paid plan', () => {
    const trialing = { plan: 'pemula', trialEndsAt: new Date('2026-12-08T00:00:00Z') } as const;
    const expired = { plan: 'pemula', trialEndsAt: now } as const;
    expect(effectivePlan(trialing, now)).toBe('pedagang');
    expect(effectivePlan(expired, now)).toBe('pemula');
    expect(effectivePlan({ plan: 'juragan', trialEndsAt: trialing.trialEndsAt }, now)).toBe('juragan');
  });
});

describe('a paid plan that has run out (W-07d, stage 2)', () => {
  const end = new Date('2026-12-01T00:00:00Z');
  const day = 86_400_000;
  const at = (days: number) => new Date(end.getTime() + days * day);

  it('has ten days of grace, as the PRD says', () => {
    expect(PLAN_GRACE_DAYS).toBe(10);
    expect(graceEndsAt(end).toISOString()).toBe('2026-12-11T00:00:00.000Z');
  });

  it.each<[Plan, string]>([['pedagang', 'pedagang'], ['juragan', 'juragan']])('keeps %s until the grace is over', (plan) => {
    for (const offset of [-5, 0, 1, 9, 9.99]) expect(effectivePlan({ plan, periodEndsAt: end }, at(offset))).toBe(plan);
  });

  it.each<Plan>(['pedagang', 'juragan'])('lowers %s to Pemula at the moment the grace is over, not a second before', (plan) => {
    expect(effectivePlan({ plan, periodEndsAt: end }, new Date(graceEndsAt(end).getTime() - 1))).toBe(plan);
    expect(effectivePlan({ plan, periodEndsAt: end }, graceEndsAt(end))).toBe('pemula');
    expect(effectivePlan({ plan, periodEndsAt: end }, at(400))).toBe('pemula');
  });

  it('has no end when there is no date: a plan given by hand stays', () => {
    for (const plan of ['pedagang', 'juragan'] as const) {
      expect(effectivePlan({ plan, periodEndsAt: null }, at(1000))).toBe(plan);
      expect(effectivePlan({ plan }, at(1000))).toBe(plan);
    }
  });

  it('does not touch Pemula, which is free', () => {
    expect(effectivePlan({ plan: 'pemula', periodEndsAt: end }, at(100))).toBe('pemula');
  });

  it('applies to every rule that reads the plan: features and limits follow', () => {
    const lapsed = { plan: 'juragan', periodEndsAt: end } as const;
    expect(canUse('excel_export', lapsed, at(5))).toBe(true);
    expect(canUse('excel_export', lapsed, at(11))).toBe(false);
    expect(canUse('purchasing', lapsed, at(11))).toBe(true);
    expect(canUse('multi_stall', lapsed, at(11))).toBe(false);
    expect(limitsFor(lapsed, at(11))).toEqual({ ordersPerMonth: 100, employees: 1, activeProducts: 100, stalls: 1, workers: 0 });
  });

  it('lets a trial that is still running lift a lapsed store, the same way it lifts any Pemula store', () => {
    const lapsed = { plan: 'pedagang', periodEndsAt: end, trialEndsAt: at(30) } as const;
    expect(effectivePlan(lapsed, at(11))).toBe('pedagang');
    expect(effectivePlan(lapsed, at(31))).toBe('pemula');
    // Juragan is lowered to Pemula first, so a running trial lifts it only to Pedagang, never back to Juragan.
    const big = { plan: 'juragan', periodEndsAt: end, trialEndsAt: at(30) } as const;
    expect(effectivePlan(big, at(11))).toBe('pedagang');
    expect(effectivePlan(big, at(31))).toBe('pemula');
  });
});

describe('lowestPlanWith', () => {
  it('names the cheapest plan that has a feature, for the upgrade message', () => {
    for (const feature of FEATURES) {
      const cheapest = (['pemula', 'pedagang', 'juragan'] as const).find((plan) => TABLE[feature][plan]);
      expect(lowestPlanWith(feature)).toBe(cheapest);
    }
  });
});
