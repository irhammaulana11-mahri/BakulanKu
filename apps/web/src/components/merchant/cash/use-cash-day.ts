import { useEffect, useMemo, useState } from 'react';
import { useClientPagination } from '@/components/admin/table-pagination';
import { api } from '@/lib/api';
import { reversedEntryIds, type CashEntry, type CashSummary, type Expense } from '@/lib/merchant/cash';
import { useLoad } from '@/lib/use-load';

interface LoadedCashDay {
  key: string;
  summary: CashSummary | null;
  entries: CashEntry[];
  entriesCursor: string | null;
  expenses: Expense[];
  expensesCursor: string | null;
}

/** One day of the cash book and expenses, with "load more" for days that hold over 100 rows. */
export function useCashDay({ storeId, date, canSeeCash, canRecordExpense }: {
  storeId: string;
  date: string;
  canSeeCash: boolean;
  canRecordExpense: boolean;
}) {
  const loadKey = canSeeCash || canRecordExpense ? `${storeId}:${date}:${canSeeCash}:${canRecordExpense}` : null;
  const loaded = useLoad<LoadedCashDay>(
    async (signal) => {
      const [summaryRes, entriesRes, expensesRes] = await Promise.all([
        canSeeCash
          ? api.request('getCashSummary', { params: { storeId: storeId }, query: { date }, signal })
          : Promise.resolve(null),
        canSeeCash
          ? api.request('listCashEntries', {
              params: { storeId: storeId },
              query: { from: date, to: date, limit: 100 },
              signal,
            })
          : Promise.resolve(null),
        canRecordExpense
          ? api.request('listExpenses', {
              params: { storeId: storeId },
              query: { from: date, to: date, limit: 100 },
              signal,
            })
          : Promise.resolve(null),
      ]);
      return {
        key: loadKey!,
        summary: summaryRes,
        entries: entriesRes?.items ?? [],
        entriesCursor: entriesRes?.nextCursor ?? null,
        expenses: expensesRes?.items ?? [],
        expensesCursor: expensesRes?.nextCursor ?? null,
      };
    },
    loadKey,
  );

  const [extraEntries, setExtraEntries] = useState<CashEntry[]>([]);
  const [extraEntriesCursor, setExtraEntriesCursor] = useState<string | null | undefined>(undefined);
  const [loadingMoreEntries, setLoadingMoreEntries] = useState(false);

  const [extraExpenses, setExtraExpenses] = useState<Expense[]>([]);
  const [extraExpensesCursor, setExtraExpensesCursor] = useState<string | null | undefined>(undefined);
  const [loadingMoreExpenses, setLoadingMoreExpenses] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState<unknown>(null);

  useEffect(() => {
    setExtraEntries([]);
    setExtraEntriesCursor(undefined);
    setExtraExpenses([]);
    setExtraExpensesCursor(undefined);
    setLoadMoreError(null);
  }, [loaded.data, date]);

  const currentData = loaded.data?.key === loadKey ? loaded.data : undefined;
  const summary = currentData?.summary ?? null;
  const entries = useMemo(() => (currentData ? [...currentData.entries, ...extraEntries] : []), [currentData, extraEntries]);
  const expenses = useMemo(() => (currentData ? [...currentData.expenses, ...extraExpenses] : []), [currentData, extraExpenses]);
  const entriesCursor = extraEntriesCursor === undefined ? (currentData?.entriesCursor ?? null) : extraEntriesCursor;
  const expensesCursor = extraExpensesCursor === undefined ? (currentData?.expensesCursor ?? null) : extraExpensesCursor;
  const reversedIds = useMemo(() => reversedEntryIds(entries), [entries]);
  const pagedEntries = useClientPagination(entries, 10);
  const pagedExpenses = useClientPagination(expenses, 10);

  async function handleLoadMoreEntries() {
    if (!entriesCursor || loadingMoreEntries) return;
    setLoadingMoreEntries(true);
    setLoadMoreError(null);
    try {
      const page = await api.request('listCashEntries', {
        params: { storeId: storeId },
        query: { from: date, to: date, limit: 100, cursor: entriesCursor },
      });
      setExtraEntries((prev) => [...prev, ...page.items]);
      setExtraEntriesCursor(page.nextCursor);
    } catch (error) {
      setLoadMoreError(error);
    } finally {
      setLoadingMoreEntries(false);
    }
  }

  async function handleLoadMoreExpenses() {
    if (!expensesCursor || loadingMoreExpenses) return;
    setLoadingMoreExpenses(true);
    setLoadMoreError(null);
    try {
      const page = await api.request('listExpenses', {
        params: { storeId: storeId },
        query: { from: date, to: date, limit: 100, cursor: expensesCursor },
      });
      setExtraExpenses((prev) => [...prev, ...page.items]);
      setExtraExpensesCursor(page.nextCursor);
    } catch (error) {
      setLoadMoreError(error);
    } finally {
      setLoadingMoreExpenses(false);
    }
  }

  return {
    loaded, currentData, summary, entries, expenses, entriesCursor, expensesCursor, reversedIds, pagedEntries, pagedExpenses,
    loadingMoreEntries, loadingMoreExpenses, loadMoreError, handleLoadMoreEntries, handleLoadMoreExpenses,
  };
}
