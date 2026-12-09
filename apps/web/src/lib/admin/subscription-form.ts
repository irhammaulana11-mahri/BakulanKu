import { PLANS, PLAN_LABELS, type Plan } from '@bakulanku/shared';
import type { RequestInput, ResponseOf } from '@/lib/api';

export type CurrentPlan = Pick<ResponseOf<'getAdminSubscription'>, 'plan' | 'cycle' | 'trialEndsAt' | 'periodEndsAt'>;
type Cycle = CurrentPlan['cycle'];

export interface PlanForm {
  plan: Plan;
  cycle: Cycle;
  /** `YYYY-MM-DD`, the last day of the trial; only for Pemula. */
  trialDate: string;
  /** `YYYY-MM-DD`, the last day of the paid period; only for the paid plans. */
  periodDate: string;
  ticket: string;
  reason: string;
}

export const CYCLE_LABELS: Record<Cycle, string> = { bulanan: 'Bulanan', tahunan: 'Tahunan' };

const WIB_MS = 7 * 3_600_000;

/** The chosen day ends at its last second in WIB, so that day is the last day of the plan. */
export function endOfDayWib(date: string): string {
  return new Date(Date.parse(`${date}T23:59:59.000Z`) - WIB_MS).toISOString();
}

/** The WIB day a stored moment falls on, for a date input. */
export function dateInputOf(iso: string | null): string {
  return iso ? new Date(Date.parse(iso) + WIB_MS).toISOString().slice(0, 10) : '';
}

/**
 * Pemula has a trial and no paid period; the paid plans have a paid period and no trial. A date of the other kind is not
 * sent: the API clears it. A blank date is sent as `null` only when there was something to clear.
 */
export function changeBody(form: PlanForm, current: CurrentPlan): RequestInput<'changeSubscription'>['body'] {
  const body: RequestInput<'changeSubscription'>['body'] = {
    plan: form.plan, cycle: form.cycle, ticketNumber: form.ticket.trim(), reason: form.reason.trim(),
  };
  if (form.plan === 'pemula') {
    if (form.trialDate) body.trialEndsAt = endOfDayWib(form.trialDate);
    else if (current.trialEndsAt) body.trialEndsAt = null;
  } else if (form.periodDate) {
    body.periodEndsAt = endOfDayWib(form.periodDate);
  } else if (current.periodEndsAt) {
    body.periodEndsAt = null;
  }
  return body;
}

const named = (plan: Plan, cycle: Cycle) => `${PLAN_LABELS[plan]} (${CYCLE_LABELS[cycle]})`;

export function summaryOfChange(form: PlanForm, current: CurrentPlan): string {
  const now = named(current.plan, current.cycle);
  const next = named(form.plan, form.cycle);
  return now === next ? `Paket tetap ${next}; hanya tanggal yang berubah.` : `Paket ${now} menjadi ${next}.`;
}

/** Why the plan that applies differs from the one paid for: a higher one is the trial, a lower one is a lapsed period. */
export function planNote(paid: Plan, applies: Plan): string {
  if (applies === paid) return '';
  return PLANS.indexOf(applies) > PLANS.indexOf(paid) ? ' (masa coba)' : ' (masa berlaku habis)';
}

/** The plan line of the store summary: the plan that applies, with why it differs from the stored one, and any trial end. */
export function planLine(store: { plan: Plan; effectivePlan?: Plan; trialEndsAt: string | null }, formatTime: (iso: string) => string): string {
  const applies = store.effectivePlan ?? store.plan;
  const trial = store.trialEndsAt ? `, masa coba sampai ${formatTime(store.trialEndsAt)}` : '';
  return `${PLAN_LABELS[applies]}${planNote(store.plan, applies)}${trial}`;
}
