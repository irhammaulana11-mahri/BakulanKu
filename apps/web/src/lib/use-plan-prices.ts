'use client';

import { formatRupiah, PLAN_LABELS, type Plan } from '@bakulanku/shared';
import { useEffect, useState } from 'react';
import { api, type ResponseOf } from '@/lib/api';

export type PublicPlanPriceItem = ResponseOf<'getPublicPlanPrices'>['items'][number];

export type PlanPriceLoadState =
  | { status: 'loading' }
  | { status: 'loaded'; items: PublicPlanPriceItem[] }
  | { status: 'error' };

export type ResolvedPlanPrice =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; primary: string; period: string | null; yearlyNote: string | null; isUnset: boolean };

let cachedState: PlanPriceLoadState | null = null;
let inFlight: Promise<PlanPriceLoadState> | null = null;

/** Clears the module-level price cache; intended for unit tests. */
export function resetPlanPricesCache(): void {
  cachedState = null;
  inFlight = null;
}

/** Loads public plan prices once and shares the settled result across all callers on the page. */
export function loadPlanPrices(
  fetcher: () => Promise<ResponseOf<'getPublicPlanPrices'>> = () => api.request('getPublicPlanPrices'),
): Promise<PlanPriceLoadState> {
  if (cachedState) return Promise.resolve(cachedState);
  if (inFlight) return inFlight;

  inFlight = fetcher()
    .then(
      (result): PlanPriceLoadState => ({ status: 'loaded', items: result.items }),
      (): PlanPriceLoadState => ({ status: 'error' }),
    )
    .then((settled) => {
      cachedState = settled;
      inFlight = null;
      return settled;
    });

  return inFlight;
}

/** Reads public plan prices once per page load, using the shared in-memory cache. */
export function usePlanPrices(): PlanPriceLoadState {
  const [state, setState] = useState<PlanPriceLoadState>(() => cachedState ?? { status: 'loading' });

  useEffect(() => {
    if (cachedState) {
      setState(cachedState);
      return;
    }
    let active = true;
    loadPlanPrices().then((next) => {
      if (active) setState(next);
    });
    return () => {
      active = false;
    };
  }, []);

  return state;
}

/** Maps a plan and the loaded price state into display strings. Pemula is always free forever. */
export function resolvePlanPrice(plan: Plan, state: PlanPriceLoadState): ResolvedPlanPrice {
  if (plan === 'pemula') {
    return { status: 'ready', primary: 'Gratis', period: 'selamanya', yearlyNote: null, isUnset: false };
  }
  if (state.status === 'loading') return { status: 'loading' };
  if (state.status === 'error') return { status: 'error', message: 'Hubungi bantuan untuk harga' };

  const monthly = state.items.find((item) => item.plan === plan && item.cycle === 'bulanan')?.amount ?? null;
  const yearly = state.items.find((item) => item.plan === plan && item.cycle === 'tahunan')?.amount ?? null;
  const yearlyNote = yearly !== null && yearly > 0 ? `atau ${formatRupiah(yearly)} per tahun` : null;

  if (monthly !== null && monthly > 0) {
    return { status: 'ready', primary: formatRupiah(monthly), period: 'per bulan', yearlyNote, isUnset: false };
  }
  if (monthly === 0) {
    return { status: 'ready', primary: 'Gratis', period: null, yearlyNote, isUnset: false };
  }
  return { status: 'ready', primary: 'Harga belum diumumkan', period: null, yearlyNote, isUnset: true };
}

/** Formats the paid-plan pricing sentence for the Help page FAQ. */
export function formatHelpPlanPrices(state: PlanPriceLoadState): string {
  if (state.status === 'loading') return 'Harga paket Pedagang dan Juragan sedang dimuat.';
  if (state.status === 'error') return 'Untuk paket Pedagang dan Juragan: Hubungi bantuan untuk harga.';

  let hasColon = false;
  const parts = (['pedagang', 'juragan'] as const).map((plan) => {
    const resolved = resolvePlanPrice(plan, state);
    if (resolved.status !== 'ready') return '';
    const label = PLAN_LABELS[plan];
    const yearlySuffix = resolved.yearlyNote ? ` (${resolved.yearlyNote})` : '';
    if (resolved.isUnset) {
      hasColon = true;
      return `Paket ${label}: ${resolved.primary}${yearlySuffix}`;
    }
    if (resolved.period) {
      return `Paket ${label} ${resolved.primary} ${resolved.period}${yearlySuffix}`;
    }
    return `Paket ${label} gratis${yearlySuffix}`;
  });

  return `${parts.join(hasColon ? '; ' : ' dan ')}.`;
}
