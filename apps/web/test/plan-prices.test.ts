import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  formatHelpPlanPrices,
  loadPlanPrices,
  resetPlanPricesCache,
  resolvePlanPrice,
  type PlanPriceLoadState,
  type PublicPlanPriceItem,
} from '@/lib/use-plan-prices';

const loaded = (items: PublicPlanPriceItem[]): PlanPriceLoadState => ({ status: 'loaded', items });

describe('resolvePlanPrice', () => {
  it('keeps Pemula free forever in every load state', () => {
    for (const state of [
      { status: 'loading' },
      { status: 'error' },
      loaded([{ plan: 'pedagang', cycle: 'bulanan', amount: 29_000 }]),
    ] satisfies PlanPriceLoadState[]) {
      expect(resolvePlanPrice('pemula', state)).toEqual({
        status: 'ready',
        primary: 'Gratis',
        period: 'selamanya',
        yearlyNote: null,
        isUnset: false,
      });
    }
  });

  it('returns loading and error states for paid plans without hardcoded numbers', () => {
    expect(resolvePlanPrice('pedagang', { status: 'loading' })).toEqual({ status: 'loading' });
    expect(resolvePlanPrice('juragan', { status: 'error' })).toEqual({
      status: 'error',
      message: 'Hubungi bantuan untuk harga',
    });
  });

  it('formats positive monthly and yearly prices with formatRupiah', () => {
    const state = loaded([
      { plan: 'pedagang', cycle: 'bulanan', amount: 29_000 },
      { plan: 'pedagang', cycle: 'tahunan', amount: 290_000 },
      { plan: 'juragan', cycle: 'bulanan', amount: 59_000 },
      { plan: 'juragan', cycle: 'tahunan', amount: null },
    ]);

    expect(resolvePlanPrice('pedagang', state)).toEqual({
      status: 'ready',
      primary: 'Rp29.000',
      period: 'per bulan',
      yearlyNote: 'atau Rp290.000 per tahun',
      isUnset: false,
    });
    expect(resolvePlanPrice('juragan', state)).toEqual({
      status: 'ready',
      primary: 'Rp59.000',
      period: 'per bulan',
      yearlyNote: null,
      isUnset: false,
    });
  });

  it('shows Gratis for 0 and Harga belum diumumkan for null', () => {
    const state = loaded([
      { plan: 'pedagang', cycle: 'bulanan', amount: 0 },
      { plan: 'pedagang', cycle: 'tahunan', amount: 0 },
      { plan: 'juragan', cycle: 'bulanan', amount: null },
    ]);

    expect(resolvePlanPrice('pedagang', state)).toEqual({
      status: 'ready',
      primary: 'Gratis',
      period: null,
      yearlyNote: null,
      isUnset: false,
    });
    expect(resolvePlanPrice('juragan', state)).toEqual({
      status: 'ready',
      primary: 'Harga belum diumumkan',
      period: null,
      yearlyNote: null,
      isUnset: true,
    });
  });
});

describe('formatHelpPlanPrices', () => {
  it('formats loading, error, populated, and 0/null states', () => {
    expect(formatHelpPlanPrices({ status: 'loading' })).toBe('Harga paket Pedagang dan Juragan sedang dimuat.');
    expect(formatHelpPlanPrices({ status: 'error' })).toBe('Untuk paket Pedagang dan Juragan: Hubungi bantuan untuk harga.');

    expect(
      formatHelpPlanPrices(
        loaded([
          { plan: 'pedagang', cycle: 'bulanan', amount: 29_000 },
          { plan: 'pedagang', cycle: 'tahunan', amount: 290_000 },
          { plan: 'juragan', cycle: 'bulanan', amount: 59_000 },
        ]),
      ),
    ).toBe('Paket Pedagang Rp29.000 per bulan (atau Rp290.000 per tahun) dan Paket Juragan Rp59.000 per bulan.');

    expect(
      formatHelpPlanPrices(
        loaded([
          { plan: 'pedagang', cycle: 'bulanan', amount: 0 },
          { plan: 'juragan', cycle: 'bulanan', amount: null },
        ]),
      ),
    ).toBe('Paket Pedagang gratis; Paket Juragan: Harga belum diumumkan.');
  });
});

describe('loadPlanPrices', () => {
  beforeEach(() => {
    resetPlanPricesCache();
  });

  it('fetches once and caches the settled result across callers', async () => {
    const fetcher = vi.fn().mockResolvedValue({
      items: [{ plan: 'pedagang', cycle: 'bulanan', amount: 35_000 }],
    });

    const [first, second] = await Promise.all([loadPlanPrices(fetcher), loadPlanPrices(fetcher)]);
    const third = await loadPlanPrices(fetcher);

    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(first).toEqual({ status: 'loaded', items: [{ plan: 'pedagang', cycle: 'bulanan', amount: 35_000 }] });
    expect(second).toEqual(first);
    expect(third).toEqual(first);
  });

  it('caches error state until reset', async () => {
    const fetcher = vi.fn().mockRejectedValue(new Error('network'));

    const first = await loadPlanPrices(fetcher);
    const second = await loadPlanPrices(fetcher);

    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(first).toEqual({ status: 'error' });
    expect(second).toEqual({ status: 'error' });
  });
});
