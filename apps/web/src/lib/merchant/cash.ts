import { DEFAULT_TIMEZONE, type CASH_DIRECTIONS, type CASH_SOURCES, type EXPENSE_CATEGORIES, type MANUAL_EXPENSE_CATEGORIES, type PAYMENT_CHANNELS } from '@bakulanku/shared';
import type { RequestInput, ResponseOf } from '@/lib/api';

/** What an owner may pick when writing an expense; `gaji` is written only by payslips and advances. */
export type ExpenseCategory = (typeof MANUAL_EXPENSE_CATEGORIES)[number];
/** Any category a recorded expense can have, for showing it. */
export type AnyExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];
export type CashSource = (typeof CASH_SOURCES)[number];
export type CashDirection = (typeof CASH_DIRECTIONS)[number];
export type PaymentChannel = (typeof PAYMENT_CHANNELS)[number];

export type CashSummary = ResponseOf<'getCashSummary'>;
export type CashEntry = ResponseOf<'listCashEntries'>['items'][number];
export type Expense = ResponseOf<'listExpenses'>['items'][number];

export const EXPENSE_CATEGORY_OPTIONS: readonly { value: ExpenseCategory; label: string }[] = [
  { value: 'kulakan', label: 'Kulakan' },
  { value: 'transport', label: 'Transport' },
  { value: 'retribusi', label: 'Retribusi' },
  { value: 'sewa_lapak', label: 'Sewa lapak' },
  { value: 'listrik_air', label: 'Listrik dan air' },
  { value: 'kemasan', label: 'Kemasan' },
  { value: 'perawatan', label: 'Perawatan' },
  { value: 'pulsa_internet', label: 'Pulsa dan internet' },
  { value: 'lainnya', label: 'Lainnya' },
];

export const CASH_SOURCE_LABELS: Record<CashSource, string> = {
  pesanan: 'Pesanan',
  kasir: 'Kasir',
  pengeluaran: 'Pengeluaran',
  bayar_bon: 'Bayar bon',
  koreksi: 'Koreksi',
};

export const CASH_CHANNEL_LABELS: Record<PaymentChannel, string> = {
  tunai: 'Tunai',
  qris_di_lapak: 'QRIS di lapak',
  qris_online: 'QRIS',
  transfer: 'Transfer',
};

export function expenseCategoryLabel(category: AnyExpenseCategory): string {
  if (category === 'gaji') return 'Gaji';
  return EXPENSE_CATEGORY_OPTIONS.find((c) => c.value === category)?.label ?? category;
}

export function todayIsoDate(now: Date = new Date(), timeZone: string = DEFAULT_TIMEZONE): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone }).format(now);
}

export function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d! + deltaDays));
  return dt.toISOString().slice(0, 10);
}

export function formatCashDate(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Intl.DateTimeFormat('id-ID', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(y!, m! - 1, d!)));
}

export type ExpenseChannel = 'tunai' | 'non_tunai';
export const EXPENSE_CHANNEL_OPTIONS: readonly { value: ExpenseChannel; label: string; hint: string }[] = [
  { value: 'tunai', label: 'Uang tunai', hint: 'Diambil dari laci' },
  { value: 'non_tunai', label: 'Transfer atau QRIS', hint: 'Tidak mengurangi uang di laci' },
];

export interface ExpenseFormValues {
  category: ExpenseCategory | '';
  amount: number | null;
  note: string;
  date: string;
  /** Where the money came from; left out of the request when it is cash, the server's default. */
  channel?: ExpenseChannel;
}

export type ExpenseFormErrors = Partial<Record<'category' | 'amount' | 'note' | 'date', string>>;

export function validateExpenseForm(values: ExpenseFormValues, today: string = todayIsoDate()): ExpenseFormErrors {
  const errors: ExpenseFormErrors = {};
  if (!values.category) errors.category = 'Pilih jenis pengeluaran';
  if (values.amount === null || values.amount <= 0) errors.amount = 'Isi nominal pengeluaran';
  if (values.note.trim().length > 500) errors.note = 'Catatan paling banyak 500 huruf';
  if (values.date && values.date > today) errors.date = 'Tanggal tidak boleh lewat dari hari ini';
  return errors;
}

export function buildExpenseBody(values: ExpenseFormValues, today: string = todayIsoDate()): RequestInput<'createExpense'>['body'] {
  if (!values.category || values.amount === null || values.amount <= 0) {
    throw new Error('Invalid expense form');
  }
  const note = values.note.trim();
  const includeDate = Boolean(values.date && values.date !== today);
  return {
    category: values.category,
    amount: values.amount,
    ...(note ? { note } : {}),
    ...(includeDate ? { date: values.date } : {}),
    ...(values.channel === 'non_tunai' ? { channel: 'non_tunai' as const } : {}),
  };
}

export function reversedEntryIds(entries: readonly CashEntry[]): Set<string> {
  const set = new Set<string>();
  for (const entry of entries) {
    if (entry.reversesId) set.add(entry.reversesId);
  }
  return set;
}

/** Matches server rules: reversals cannot be reversed again, and expenses are voided from the expense list. */
export function canCorrectCashEntry(entry: CashEntry, reversedIds: ReadonlySet<string>): boolean {
  return !entry.reversesId && !entry.expenseId && !reversedIds.has(entry.id);
}

export function validateCashReason(reason: string): string | undefined {
  const trimmed = reason.trim();
  if (trimmed.length < 3) return 'Alasan minimal 3 huruf';
  if (trimmed.length > 300) return 'Alasan paling banyak 300 huruf';
  return undefined;
}
