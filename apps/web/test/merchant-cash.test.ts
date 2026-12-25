import { apiSchema } from '@bakulanku/shared';
import type { ResponseOf } from '@/lib/api';
import {
  CASH_CHANNEL_LABELS,
  CASH_SOURCE_LABELS,
  EXPENSE_CATEGORY_OPTIONS,
  buildExpenseBody,
  canCorrectCashEntry,
  expenseCategoryLabel,
  reversedEntryIds,
  shiftIsoDate,
  todayIsoDate,
  validateCashReason,
  validateExpenseForm,
} from '@/lib/merchant/cash';
import { describe, expect, it } from 'vitest';

type CashEntry = ResponseOf<'listCashEntries'>['items'][number];

const ID = {
  entry1: '00000000-0000-4000-8000-000000000101',
  entry2: '00000000-0000-4000-8000-000000000102',
  entry3: '00000000-0000-4000-8000-000000000103',
  order1: '00000000-0000-4000-8000-000000000201',
  expense1: '00000000-0000-4000-8000-000000000301',
};

describe('expense categories and labels', () => {
  it('covers every shared expense category in plain Indonesian', () => {
    expect(EXPENSE_CATEGORY_OPTIONS.map((c) => c.value)).toEqual([
      'kulakan',
      'transport',
      'retribusi',
      'sewa_lapak',
      'listrik_air',
      'kemasan',
      'perawatan',
      'pulsa_internet',
      'lainnya',
    ]);
    expect(expenseCategoryLabel('sewa_lapak')).toBe('Sewa lapak');
    expect(expenseCategoryLabel('listrik_air')).toBe('Listrik dan air');
    expect(CASH_SOURCE_LABELS.pesanan).toBe('Pesanan');
    expect(CASH_CHANNEL_LABELS.tunai).toBe('Tunai');
  });
});

describe('expense form validation and payload', () => {
  const today = '2026-12-08';

  it('rejects missing category, zero/empty amount, and future dates', () => {
    const empty = validateExpenseForm({ category: '', amount: null, note: '', date: today }, today);
    expect(empty.category).toBeDefined();
    expect(empty.amount).toBeDefined();

    const future = validateExpenseForm({ category: 'transport', amount: 15_000, note: '', date: '2026-12-09' }, today);
    expect(future.date).toBeDefined();
  });

  it('sends the channel only when the money did not come from the drawer', () => {
    const values = { category: 'listrik_air' as const, amount: 80_000, note: '', date: today };
    expect(apiSchema.expenseBody.parse(buildExpenseBody({ ...values, channel: 'tunai' }, today))).toEqual({ category: 'listrik_air', amount: 80_000 });
    expect(apiSchema.expenseBody.parse(buildExpenseBody({ ...values, channel: 'non_tunai' }, today))).toEqual({ category: 'listrik_air', amount: 80_000, channel: 'non_tunai' });
  });

  it('builds a strict createExpense payload and omits date when matching today', () => {
    const values = { category: 'retribusi' as const, amount: 5_000, note: '  Retribusi pasar  ', date: today };
    expect(validateExpenseForm(values, today)).toEqual({});
    const todayBody = buildExpenseBody(values, today);
    expect(apiSchema.expenseBody.parse(todayBody)).toEqual({
      category: 'retribusi',
      amount: 5_000,
      note: 'Retribusi pasar',
    });

    const pastBody = buildExpenseBody({ ...values, date: '2026-12-07' }, today);
    expect(apiSchema.expenseBody.parse(pastBody)).toEqual({
      category: 'retribusi',
      amount: 5_000,
      note: 'Retribusi pasar',
      date: '2026-12-07',
    });
  });
});

describe('cash entry correction rules', () => {
  const orderEntry: CashEntry = {
    id: ID.entry1, direction: 'masuk', amount: 45_000, source: 'pesanan', channel: 'tunai',
    orderId: ID.order1, expenseId: null, reversesId: null, description: 'Pesanan #1',
    date: '2026-12-08', createdAt: '2026-12-08T01:00:00.000Z',
  };
  const expenseEntry: CashEntry = {
    id: ID.entry2, direction: 'keluar', amount: 10_000, source: 'pengeluaran', channel: null,
    orderId: null, expenseId: ID.expense1, reversesId: null, description: 'Beli plastik',
    date: '2026-12-08', createdAt: '2026-12-08T01:05:00.000Z',
  };
  const reversalEntry: CashEntry = {
    id: ID.entry3, direction: 'keluar', amount: 45_000, source: 'koreksi', channel: 'tunai',
    orderId: ID.order1, expenseId: null, reversesId: ID.entry1, description: 'Salah input',
    date: '2026-12-08', createdAt: '2026-12-08T01:10:00.000Z',
  };

  it('tracks reversed entries and blocks correcting reversals, expenses, or already-reversed entries', () => {
    const reversed = reversedEntryIds([orderEntry, expenseEntry, reversalEntry]);
    expect(reversed.has(ID.entry1)).toBe(true);

    expect(canCorrectCashEntry(orderEntry, new Set())).toBe(true);
    expect(canCorrectCashEntry(orderEntry, reversed)).toBe(false);
    expect(canCorrectCashEntry(expenseEntry, new Set())).toBe(false);
    expect(canCorrectCashEntry(reversalEntry, new Set())).toBe(false);
  });

  it('validates correction/void reasons', () => {
    expect(validateCashReason('ab')).toBeDefined();
    expect(validateCashReason('Salah catat nominal')).toBeUndefined();
  });

  it('shifts ISO dates cleanly and uses Asia/Jakarta timezone for today', () => {
    expect(shiftIsoDate('2026-12-08', -1)).toBe('2026-12-07');
    expect(shiftIsoDate('2026-12-08', 1)).toBe('2026-12-09');
    // 2026-12-07T18:00:00Z is already 2026-12-08 01:00 in Asia/Jakarta.
    expect(todayIsoDate(new Date('2026-12-07T18:00:00.000Z'))).toBe('2026-12-08');
  });
});
