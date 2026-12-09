import { describe, expect, it } from 'vitest';
import { changeBody, dateInputOf, endOfDayWib, planLine, summaryOfChange, type CurrentPlan, type PlanForm } from '@/lib/admin/subscription-form';

const current: CurrentPlan = { plan: 'pemula', cycle: 'bulanan', trialEndsAt: '2027-01-15T16:59:59.000Z', periodEndsAt: null };
const form = (patch: Partial<PlanForm> = {}): PlanForm => ({
  plan: 'pedagang', cycle: 'bulanan', trialDate: '', periodDate: '', ticket: ' TKT-9 ', reason: ' Perpanjangan atas permintaan ', ...patch,
});

describe('dates in WIB', () => {
  it('ends a chosen day at the last second of that day in WIB, so the day chosen is the last day of the plan', () => {
    expect(endOfDayWib('2027-01-31')).toBe('2027-01-31T16:59:59.000Z');
  });

  it('shows a stored moment as the WIB day it falls on', () => {
    expect(dateInputOf('2027-01-31T16:59:59.000Z')).toBe('2027-01-31');
    expect(dateInputOf('2027-01-31T17:00:00.000Z')).toBe('2027-02-01'); // past midnight in WIB
    expect(dateInputOf(null)).toBe('');
  });

  it('round-trips a day', () => {
    expect(dateInputOf(endOfDayWib('2027-03-09'))).toBe('2027-03-09');
  });
});

describe('the request body', () => {
  it('sends the plan, cycle, ticket and reason trimmed', () => {
    expect(changeBody(form(), current)).toMatchObject({ plan: 'pedagang', cycle: 'bulanan', ticketNumber: 'TKT-9', reason: 'Perpanjangan atas permintaan' });
  });

  it('for a paid plan sends the paid period and never a trial; a blank period clears one that was there', () => {
    const body = changeBody(form({ periodDate: '2027-02-28' }), current);
    expect(body.periodEndsAt).toBe('2027-02-28T16:59:59.000Z');
    expect('trialEndsAt' in body).toBe(false);
    const had = { ...current, plan: 'pedagang' as const, trialEndsAt: null, periodEndsAt: '2027-01-31T16:59:59.000Z' };
    expect(changeBody(form({ periodDate: '' }), had).periodEndsAt).toBeNull();
    expect('periodEndsAt' in changeBody(form({ periodDate: '' }), { ...had, periodEndsAt: null })).toBe(false);
  });

  it('for Pemula sends the trial and never a paid period; a blank trial clears one that was there', () => {
    const body = changeBody(form({ plan: 'pemula', trialDate: '2027-02-10' }), current);
    expect(body.trialEndsAt).toBe('2027-02-10T16:59:59.000Z');
    expect('periodEndsAt' in body).toBe(false);
    expect(changeBody(form({ plan: 'pemula', trialDate: '' }), current).trialEndsAt).toBeNull();
    expect('trialEndsAt' in changeBody(form({ plan: 'pemula', trialDate: '' }), { ...current, trialEndsAt: null })).toBe(false);
  });
});

describe('the sentence before saving', () => {
  it('says from what to what, in plain words', () => {
    expect(summaryOfChange(form(), current)).toBe('Paket Pemula (Bulanan) menjadi Pedagang (Bulanan).');
    expect(summaryOfChange(form({ plan: 'juragan', cycle: 'tahunan' }), { ...current, plan: 'juragan', cycle: 'tahunan' }))
      .toBe('Paket tetap Juragan (Tahunan); hanya tanggal yang berubah.');
  });
});

describe('planLine (the plan line of the store summary)', () => {
  const when = (iso: string) => `<${iso.slice(0, 10)}>`;
  it('names the plan that applies, not only the stored one', () => {
    expect(planLine({ plan: 'pedagang', effectivePlan: 'pemula', trialEndsAt: null }, when)).toBe('Pemula (masa berlaku habis)');
    expect(planLine({ plan: 'pemula', effectivePlan: 'pedagang', trialEndsAt: '2026-12-30T00:00:00.000Z' }, when)).toBe('Pedagang (masa coba), masa coba sampai <2026-12-30>');
    expect(planLine({ plan: 'juragan', effectivePlan: 'juragan', trialEndsAt: null }, when)).toBe('Juragan');
  });
  it('falls back to the stored plan when the server did not say', () => {
    expect(planLine({ plan: 'pedagang', trialEndsAt: null }, when)).toBe('Pedagang');
  });
});
