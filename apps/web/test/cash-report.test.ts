import { describe, expect, it } from 'vitest';
import { formatReportRange, periodRange } from '@/lib/merchant/cash-report';

describe('periodRange', () => {
  it('this month runs from the first to today', () => expect(periodRange('bulan_ini', '2026-12-10')).toEqual({ from: '2026-12-01', to: '2026-12-10' }));
  it('the last 7 days include today', () => expect(periodRange('tujuh_hari', '2026-12-10')).toEqual({ from: '2026-12-04', to: '2026-12-10' }));
  it('the last 7 days cross a month and a year', () => expect(periodRange('tujuh_hari', '2027-01-03')).toEqual({ from: '2026-12-28', to: '2027-01-03' }));
  it('last month is the whole previous month, across a year and in February', () => {
    expect(periodRange('bulan_lalu', '2026-12-10')).toEqual({ from: '2026-11-01', to: '2026-11-30' });
    expect(periodRange('bulan_lalu', '2027-01-15')).toEqual({ from: '2026-12-01', to: '2026-12-31' });
    expect(periodRange('bulan_lalu', '2028-03-01')).toEqual({ from: '2028-02-01', to: '2028-02-29' });
  });
});

describe('formatReportRange', () => {
  it('names one day once and a span with sampai', () => {
    expect(formatReportRange('2026-12-01', '2026-12-01')).toBe('1 Des 2026');
    expect(formatReportRange('2026-12-01', '2026-12-10')).toBe('1 Des 2026 sampai 10 Des 2026');
  });
});
