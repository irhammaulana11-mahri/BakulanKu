/** The contract of the payroll routes: who may call them, on which plan, and what the bodies accept. */
import { apiSchema as s } from '@bakulanku/shared';
import { describe, expect, it } from 'vitest';
import { contract } from '../src/routes/contract';

const M = '/v1/merchant/stores/:storeId';
const route = (method: string, url: string) => contract.find((r) => r.method === method && r.url === `${M}${url}`);
const WORKER = '00000000-0000-4000-8000-000000000701';

describe('the payroll routes', () => {
  it.each([
    ['GET', '/workers/:workerId/pay-rule', 'tim.kelola', undefined],
    ['PUT', '/workers/:workerId/pay-rule', 'tim.kelola', 'workforce'],
    ['POST', '/payslips/preview', 'tim.kelola', 'workforce'],
    ['POST', '/payslips', 'tim.kelola', 'workforce'],
    ['GET', '/payslips', 'tim.kelola', undefined],
    ['POST', '/payslips/:payslipId/cancel', 'kas.koreksi', 'workforce'],
    ['GET', '/workers/:workerId/advances', 'tim.kelola', undefined],
    ['POST', '/workers/:workerId/advances', 'tim.kelola', 'workforce'],
    ['GET', '/payslips/me', 'absensi.mandiri', undefined],
  ] as const)('%s %s needs %s and the feature %s', (method, url, permission, feature) => {
    const found = route(method, url);
    expect(found, `${method} ${url} is declared`).toBeDefined();
    expect(found!.auth).toBe('session');
    expect(found!.permission).toBe(permission);
    expect(found!.feature).toBe(feature);
  });

  it('asks for an idempotency key when paying and when giving an advance', () => {
    expect(route('POST', '/payslips')!.headers).toBe(s.headers.idempotency);
    expect(route('POST', '/workers/:workerId/advances')!.headers).toBe(s.headers.idempotency);
  });
});

describe('what a pay rule accepts', () => {
  it('takes an amount for daily, weekly and monthly pay and fills the leave flags', () => {
    expect(s.payRuleBody.parse({ kind: 'bulanan', amount: 3_000_000 })).toEqual({ kind: 'bulanan', amount: 3_000_000, paidLeave: false, paidSick: true });
    expect(s.payRuleBody.parse({ kind: 'harian', amount: 80_000, paidLeave: true, effectiveFrom: '2026-12-01' })).toMatchObject({ paidLeave: true, effectiveFrom: '2026-12-01' });
  });
  it('wants a share in basis points for profit share and nothing else', () => {
    expect(s.payRuleBody.parse({ kind: 'bagi_hasil', percentBp: 500 })).toMatchObject({ percentBp: 500 });
    expect(s.payRuleBody.safeParse({ kind: 'bagi_hasil' }).success).toBe(false);
    expect(s.payRuleBody.safeParse({ kind: 'bagi_hasil', percentBp: 10_001 }).success).toBe(false);
    expect(s.payRuleBody.safeParse({ kind: 'bagi_hasil', percentBp: 500, amount: 1 }).success).toBe(false);
  });
  it('refuses a fixed pay without an amount, with a share, or with zero', () => {
    expect(s.payRuleBody.safeParse({ kind: 'harian' }).success).toBe(false);
    expect(s.payRuleBody.safeParse({ kind: 'harian', amount: 0 }).success).toBe(false);
    expect(s.payRuleBody.safeParse({ kind: 'mingguan', amount: 1, percentBp: 500 }).success).toBe(false);
  });
});

describe('what a payslip body accepts', () => {
  const base = { workerId: WORKER, from: '2026-12-01', to: '2026-12-31' };
  it('takes a period, manual lines and an advance instalment, with none by default', () => {
    expect(s.payslipPreviewBody.parse(base)).toEqual({ ...base, lines: [], advanceDeduction: 0 });
    expect(s.payslipPreviewBody.parse({ ...base, lines: [{ kind: 'bonus', label: 'Ramai', amount: 50_000 }], advanceDeduction: 100_000 }).lines).toHaveLength(1);
  });
  it('refuses a line of zero, an unknown kind, an empty label and more than 20 lines', () => {
    expect(s.payslipPreviewBody.safeParse({ ...base, lines: [{ kind: 'bonus', label: 'x', amount: 0 }] }).success).toBe(false);
    expect(s.payslipPreviewBody.safeParse({ ...base, lines: [{ kind: 'hadiah', label: 'x', amount: 1 }] }).success).toBe(false);
    expect(s.payslipPreviewBody.safeParse({ ...base, lines: [{ kind: 'bonus', label: ' ', amount: 1 }] }).success).toBe(false);
    expect(s.payslipPreviewBody.safeParse({ ...base, lines: Array.from({ length: 21 }, () => ({ kind: 'bonus', label: 'x', amount: 1 })) }).success).toBe(false);
  });
  it('refuses an advance of zero', () => {
    expect(s.advanceBody.safeParse({ amount: 0 }).success).toBe(false);
    expect(s.advanceBody.parse({ amount: 100_000, note: 'Bayar sekolah' })).toMatchObject({ amount: 100_000 });
  });
});

describe('expenses written by hand', () => {
  it('cannot take the category gaji: only payslips and advances write it', () => {
    expect(s.expenseBody.safeParse({ category: 'gaji', amount: 1_000 }).success).toBe(false);
    expect(s.expenseBody.safeParse({ category: 'lainnya', amount: 1_000 }).success).toBe(true);
    expect(s.expense.shape.category.options).toContain('gaji');
  });
});
