'use client';

import { formatRupiah } from '@bakulanku/shared';
import { BookOpen, Plus, Receipt } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { TablePagination, useClientPagination } from '@/components/admin/table-pagination';
import { useWide } from '@/components/admin/use-wide';
import { ErrorBlock } from '@/components/error-block';
import { useMerchantStore } from '@/components/merchant/merchant-store';
import { PageHeader } from '@/components/merchant/page-header';
import { Button } from '@/components/ui/button';
import { NoticeBadge } from '@/components/ui/notice-badge';
import { StatusBlock } from '@/components/ui/status-block';
import { ApiError, api } from '@/lib/api';
import {
  CASH_SOURCE_LABELS,
  expenseCategoryLabel,
  reversedEntryIds,
  todayIsoDate,
  type CashEntry,
  type CashSummary,
  type Expense,
} from '@/lib/merchant/cash';
import { useLoad } from '@/lib/use-load';
import { CashEntryCards, CashEntryTable } from './cash-entry-list';
import { CashExpenseCards, CashExpenseTable } from './cash-expense-list';
import { CashSubnav } from './cash-subnav';
import { CashSummaryCards } from './cash-summary-cards';
import { CashToolbar, type CashTab } from './cash-toolbar';
import { ExpenseSheet } from './expense-sheet';
import { ReasonSheet } from './reason-sheet';

interface LoadedCashDay {
  key: string;
  summary: CashSummary | null;
  entries: CashEntry[];
  entriesCursor: string | null;
  expenses: Expense[];
  expensesCursor: string | null;
}

export function CashScreen() {
  const { store } = useMerchantStore();
  const canSeeCash = store.permissions.includes('kas.lihat_laporan');
  const canRecordExpense = store.permissions.includes('pengeluaran.catat');
  const canCorrect = store.permissions.includes('kas.koreksi');

  const today = todayIsoDate();
  const [date, setDate] = useState(today);
  const [preferredTab, setPreferredTab] = useState<CashTab>('kas');
  const activeTab: CashTab = canSeeCash && (preferredTab === 'kas' || !canRecordExpense) ? 'kas' : 'pengeluaran';

  const loadKey = canSeeCash || canRecordExpense ? `${store.storeId}:${date}:${canSeeCash}:${canRecordExpense}` : null;
  const loaded = useLoad<LoadedCashDay>(
    async (signal) => {
      const [summaryRes, entriesRes, expensesRes] = await Promise.all([
        canSeeCash
          ? api.request('getCashSummary', { params: { storeId: store.storeId }, query: { date }, signal })
          : Promise.resolve(null),
        canSeeCash
          ? api.request('listCashEntries', {
              params: { storeId: store.storeId },
              query: { from: date, to: date, limit: 100 },
              signal,
            })
          : Promise.resolve(null),
        canRecordExpense
          ? api.request('listExpenses', {
              params: { storeId: store.storeId },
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

  const wide = useWide();
  const [expenseSheetOpen, setExpenseSheetOpen] = useState(false);
  const [reversingEntry, setReversingEntry] = useState<CashEntry | null>(null);
  const [voidingExpense, setVoidingExpense] = useState<Expense | null>(null);
  const [notice, setNotice] = useState('');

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

  if (!canSeeCash && !canRecordExpense) {
    return (
      <main className="w-full pb-24 lg:pb-4">
        <PageHeader title="Kas & Pengeluaran" subtitle={`Catatan uang masuk, keluar, dan pengeluaran harian ${store.name}.`} />
        <StatusBlock
          kind="empty"
          title="Akses kas dibatasi"
          description="Anda belum punya izin melihat kas atau mencatat pengeluaran. Hubungi pemilik lapak."
        />
      </main>
    );
  }

  async function handleLoadMoreEntries() {
    if (!entriesCursor || loadingMoreEntries) return;
    setLoadingMoreEntries(true);
    setLoadMoreError(null);
    try {
      const page = await api.request('listCashEntries', {
        params: { storeId: store.storeId },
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
        params: { storeId: store.storeId },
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

  const tabItems = [
    ...(canSeeCash ? [{ id: 'kas' as const, label: 'Buku kas', icon: BookOpen, badge: entries.length }] : []),
    ...(canRecordExpense ? [{ id: 'pengeluaran' as const, label: 'Pengeluaran', icon: Receipt, badge: expenses.length }] : []),
  ];

  const isToday = date === today;

  return (
    <>
      <main className="flex w-full flex-col gap-5 pb-24 lg:pb-4">
        <NoticeBadge message={notice} onDismiss={() => setNotice('')} />

        <PageHeader
          title="Kas & Pengeluaran"
          subtitle={`Catatan uang masuk, keluar, dan pengeluaran harian ${store.name}.`}
          action={canRecordExpense ? (
            <Button type="button" onClick={() => setExpenseSheetOpen(true)}>
              <Plus aria-hidden />
              Catat pengeluaran
            </Button>
          ) : undefined}
        />

        {canSeeCash && summary && <CashSummaryCards summary={summary} date={date} isToday={isToday} />}

        {canSeeCash && <CashSubnav current="harian" />}

        <div className="overflow-hidden rounded-2xl border bg-card shadow-card">
          <CashToolbar
            date={date}
            today={today}
            isToday={isToday}
            activeTab={activeTab}
            tabItems={tabItems}
            onDate={setDate}
            onTab={setPreferredTab}
          />

          {loaded.loading || (!currentData && !loaded.error) ? (
            <div className="p-4">
              <StatusBlock kind="loading" title="Memuat catatan kas..." />
            </div>
          ) : loaded.error ? (
            <div className="p-4">
              <ErrorBlock error={loaded.error} onRetry={loaded.reload} retrying={loaded.loading} />
            </div>
          ) : (
            <>
              {activeTab === 'kas' && canSeeCash && (
                entries.length === 0 ? (
                  <div className="p-4">
                    <StatusBlock
                      kind="empty"
                      title="Belum ada transaksi kas"
                      description={isToday ? 'Pesanan selesai dan pengeluaran hari ini akan muncul di sini.' : 'Tidak ada transaksi kas pada tanggal ini.'}
                    />
                  </div>
                ) : (
                  <>
                    {wide ? (
                      <CashEntryTable entries={pagedEntries.pageItems} reversedIds={reversedIds} canCorrect={canCorrect} onReverse={setReversingEntry} />
                    ) : (
                      <CashEntryCards entries={pagedEntries.pageItems} reversedIds={reversedIds} canCorrect={canCorrect} onReverse={setReversingEntry} />
                    )}

                    {loadMoreError ? (
                      <div className="border-t p-4">
                        <ErrorBlock error={loadMoreError} onRetry={handleLoadMoreEntries} retrying={loadingMoreEntries} />
                      </div>
                    ) : null}

                    <TablePagination
                      embedded
                      page={pagedEntries.page}
                      pageSize={pagedEntries.pageSize}
                      totalPages={pagedEntries.totalPages}
                      totalItems={pagedEntries.totalItems}
                      startIndex={pagedEntries.startIndex}
                      endIndex={pagedEntries.endIndex}
                      onPageChange={pagedEntries.setPage}
                      onPageSizeChange={pagedEntries.setPageSize}
                      hasMoreServer={Boolean(entriesCursor)}
                      loadingMore={loadingMoreEntries}
                      onLoadMoreServer={handleLoadMoreEntries}
                    />
                  </>
                )
              )}

              {activeTab === 'pengeluaran' && canRecordExpense && (
                expenses.length === 0 ? (
                  <div className="p-4">
                    <StatusBlock
                      kind="empty"
                      title="Belum ada pengeluaran"
                      description="Catat pengeluaran seperti kulakan, plastik, atau retribusi di sini."
                    />
                  </div>
                ) : (
                  <>
                    {wide ? (
                      <CashExpenseTable expenses={pagedExpenses.pageItems} canCorrect={canCorrect} onVoid={setVoidingExpense} />
                    ) : (
                      <CashExpenseCards expenses={pagedExpenses.pageItems} canCorrect={canCorrect} onVoid={setVoidingExpense} />
                    )}

                    {loadMoreError ? (
                      <div className="border-t p-4">
                        <ErrorBlock error={loadMoreError} onRetry={handleLoadMoreExpenses} retrying={loadingMoreExpenses} />
                      </div>
                    ) : null}

                    <TablePagination
                      embedded
                      page={pagedExpenses.page}
                      pageSize={pagedExpenses.pageSize}
                      totalPages={pagedExpenses.totalPages}
                      totalItems={pagedExpenses.totalItems}
                      startIndex={pagedExpenses.startIndex}
                      endIndex={pagedExpenses.endIndex}
                      onPageChange={pagedExpenses.setPage}
                      onPageSizeChange={pagedExpenses.setPageSize}
                      hasMoreServer={Boolean(expensesCursor)}
                      loadingMore={loadingMoreExpenses}
                      onLoadMoreServer={handleLoadMoreExpenses}
                    />
                  </>
                )
              )}
            </>
          )}
        </div>
      </main>

      <ExpenseSheet
        open={expenseSheetOpen}
        onOpenChange={setExpenseSheetOpen}
        storeId={store.storeId}
        defaultDate={date}
        onCreated={(savedDate) => {
          setNotice('Pengeluaran berhasil dicatat ke buku kas.');
          if (savedDate !== date) setDate(savedDate);
          else loaded.reload();
        }}
      />

      <ReasonSheet
        open={reversingEntry !== null}
        onOpenChange={(next) => !next && setReversingEntry(null)}
        title="Koreksi transaksi kas"
        description={
          reversingEntry
            ? `${CASH_SOURCE_LABELS[reversingEntry.source]} ${formatRupiah(reversingEntry.amount)}${reversingEntry.description ? ` (${reversingEntry.description})` : ''}. Sistem akan membuat baris pembalik baru.`
            : 'Sistem akan membuat baris pembalik baru.'
        }
        label="Alasan koreksi"
        placeholder="Contoh: Salah catat nominal"
        submitLabel="Buat transaksi pembalik"
        onSubmitReason={async (reason) => {
          if (!reversingEntry) return;
          try {
            await api.request('reverseCashEntry', {
              params: { storeId: store.storeId, entryId: reversingEntry.id },
              body: { reason },
            });
            setNotice('Transaksi pembalik kas berhasil disimpan.');
            loaded.reload();
          } catch (error) {
            if (error instanceof ApiError && error.status === 409) loaded.reload();
            throw error;
          }
        }}
      />

      <ReasonSheet
        open={voidingExpense !== null}
        onOpenChange={(next) => !next && setVoidingExpense(null)}
        title="Batalkan pengeluaran?"
        description={
          voidingExpense
            ? `${expenseCategoryLabel(voidingExpense.category)} ${formatRupiah(voidingExpense.amount)}${voidingExpense.note ? ` (${voidingExpense.note})` : ''}. Uang keluarnya akan dibalik di buku kas.`
            : 'Uang keluarnya akan dibalik di buku kas.'
        }
        label="Alasan pembatalan"
        placeholder="Contoh: Salah input pengeluaran"
        submitLabel="Ya, batalkan pengeluaran"
        onSubmitReason={async (reason) => {
          if (!voidingExpense) return;
          try {
            await api.request('voidExpense', {
              params: { storeId: store.storeId, expenseId: voidingExpense.id },
              body: { reason },
            });
            setNotice('Pengeluaran berhasil dibatalkan.');
            loaded.reload();
          } catch (error) {
            if (error instanceof ApiError && error.status === 409) loaded.reload();
            throw error;
          }
        }}
      />
    </>
  );
}
