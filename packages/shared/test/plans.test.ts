import { describe, expect, it } from 'vitest';
import { FEATURES, canUse, effectivePlan, limitsFor, lowestPlanWith, type Feature, type Plan } from '../src/plans';

// Mirrors the "Fitur per paket" table in the PRD.
const TABLE: Record<Feature, Record<Plan, boolean>> = {
  online_orders: { pemula: true, pedagang: true, juragan: true },
  price_confirmation: { pemula: true, pedagang: true, juragan: true },
  cashbook: { pemula: true, pedagang: true, juragan: true },
  pay_at_pickup: { pemula: true, pedagang: true, juragan: true },
  pos: { pemula: true, pedagang: true, juragan: true },
  qris: { pemula: false, pedagang: true, juragan: true },
  customer_credit: { pemula: false, pedagang: true, juragan: true },
  profit_report: { pemula: false, pedagang: true, juragan: true },
  excel_export: { pemula: false, pedagang: false, juragan: true },
  // CR-01 (PRD v0.3). A one-product stock correction is part of basic stock; opname is the bulk session.
  master_catalog: { pemula: true, pedagang: true, juragan: true },
  basic_stock: { pemula: true, pedagang: true, juragan: true },
  multi_unit: { pemula: false, pedagang: true, juragan: true },
  wholesale_price: { pemula: false, pedagang: true, juragan: true },
  purchasing: { pemula: false, pedagang: true, juragan: true },
  low_stock_alert: { pemula: false, pedagang: true, juragan: true },
  stock_opname: { pemula: false, pedagang: true, juragan: true },
  employees: { pemula: false, pedagang: true, juragan: true },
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
    expect(limitsFor({ plan: 'pemula' }, now)).toEqual({ ordersPerMonth: 100, employees: 0, activeProducts: 100 });
    expect(limitsFor({ plan: 'pedagang' }, now)).toEqual({ ordersPerMonth: null, employees: 1, activeProducts: null });
    expect(limitsFor({ plan: 'juragan' }, now)).toEqual({ ordersPerMonth: null, employees: 5, activeProducts: null });
  });

  it('treats an active trial as Pedagang and an expired one as the paid plan', () => {
    const trialing = { plan: 'pemula', trialEndsAt: new Date('2026-12-08T00:00:00Z') } as const;
    const expired = { plan: 'pemula', trialEndsAt: now } as const;
    expect(effectivePlan(trialing, now)).toBe('pedagang');
    expect(effectivePlan(expired, now)).toBe('pemula');
    expect(effectivePlan({ plan: 'juragan', trialEndsAt: trialing.trialEndsAt }, now)).toBe('juragan');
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
