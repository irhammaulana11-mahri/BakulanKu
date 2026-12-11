'use client';

import { formatRupiah } from '@bakulanku/shared';
import {
  ArrowDownLeft,
  ArrowUpRight,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Clock,
  Plus,
  Receipt,
  RotateCcw,
  Trash2,
  Wallet,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { AdminStatCard } from '@/components/admin/stat-card';
import { TablePagination, useClientPagination } from '@/components/admin/table-pagination';
import { AdminTabs } from '@/components/admin/tabs';
import { useWide } from '@/components/admin/use-wide';
import { ErrorBlock } from '@/components/error-block';
import { useMerchantStore } from '@/components/merchant/merchant-store';
import { PageHeader } from '@/components/merchant/page-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { NoticeBadge } from '@/components/ui/notice-badge';
import { StatusBlock } from '@/components/ui/status-block';
import { ApiError, api } from '@/lib/api';
import {
  CASH_CHANNEL_LABELS,
  CASH_SOURCE_LABELS,
  canCorrectCashEntry,
  expenseCategoryLabel,
  formatCashDate,
  reversedEntryIds,
  shiftIsoDate,
  todayIsoDate,
  type CashEntry,
  type CashSummary,
  type Expense,
} from '@/lib/merchant/cash';
import { useLoad } from '@/lib/use-load';
import { CashSubnav } from './cash-subnav';
import { ExpenseSheet } from './expense-sheet';
import { ReasonSheet } from './reason-sheet';

type CashTab = 'kas' | 'pengeluaran';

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

        {canSeeCash && <CashSubnav current="harian" />}

        {canSeeCash && summary && (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <AdminStatCard
              icon={ArrowDownLeft}
              label="Uang masuk"
              value={formatRupiah(summary.moneyIn)}
              hint={formatCashDate(date)}
              tone="success"
            />
            <AdminStatCard
              icon={ArrowUpRight}
              label="Uang keluar"
              value={formatRupiah(summary.moneyOut)}
              hint="Termasuk pengeluaran tercatat"
              tone="warning"
            />
            <AdminStatCard
              icon={Wallet}
              label={isToday ? 'Bersih hari ini' : 'Bersih'}
              value={formatRupiah(summary.net)}
              hint="Uang masuk dikurangi keluar"
              tone="primary"
            />
            <AdminStatCard
              icon={Clock}
              label="Belum dibayar"
              value={formatRupiah(summary.unpaidOrders)}
              hint="Semua pesanan berjalan"
              tone="neutral"
            />
          </div>
        )}

        <div className="overflow-hidden rounded-2xl border bg-card shadow-card">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b bg-card p-4">
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center rounded-xl border border-border bg-surface/60 p-0.5">
                <button
                  type="button"
                  aria-label="Hari sebelumnya"
                  onClick={() => setDate((d) => shiftIsoDate(d, -1))}
                  className="inline-flex size-10 cursor-pointer items-center justify-center rounded-lg hover:bg-card focus-visible:outline-2 focus-visible:outline-ring"
                >
                  <ChevronLeft aria-hidden className="size-4" />
                </button>
                <span className="px-3 text-sm font-bold">
                  {isToday ? `Hari ini · ${formatCashDate(date)}` : formatCashDate(date)}
                </span>
                <button
                  type="button"
                  aria-label="Hari berikutnya"
                  disabled={date >= today}
                  onClick={() => setDate((d) => shiftIsoDate(d, 1))}
                  className="inline-flex size-10 cursor-pointer items-center justify-center rounded-lg hover:bg-card focus-visible:outline-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <ChevronRight aria-hidden className="size-4" />
                </button>
              </div>
              {!isToday && (
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => setDate(today)}
                  className="border border-border bg-card text-sm text-foreground hover:bg-surface"
                >
                  Hari ini
                </Button>
              )}
            </div>

            {tabItems.length > 1 && (
              <AdminTabs
                ariaLabel="Tampilan buku kas"
                value={activeTab}
                onChange={setPreferredTab}
                items={tabItems}
              />
            )}
          </div>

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
                      <div className="overflow-x-auto">
                        <table className="w-full text-left">
                          <caption className="sr-only">Daftar transaksi buku kas</caption>
                          <thead className="border-b bg-surface">
                            <tr>
                              <th scope="col" className="px-4 py-3 text-xs font-bold uppercase tracking-wider text-muted-foreground">Sumber</th>
                              <th scope="col" className="px-4 py-3 text-xs font-bold uppercase tracking-wider text-muted-foreground">Keterangan</th>
                              <th scope="col" className="px-4 py-3 text-right text-xs font-bold uppercase tracking-wider text-muted-foreground">Nominal</th>
                              {canCorrect && (
                                <th scope="col" className="px-4 py-3 text-right text-xs font-bold uppercase tracking-wider text-muted-foreground">Aksi</th>
                              )}
                            </tr>
                          </thead>
                          <tbody className="divide-y">
                            {pagedEntries.pageItems.map((entry) => {
                              const isIn = entry.direction === 'masuk';
                              const isCorrection = entry.reversesId !== null;
                              const isReversed = reversedIds.has(entry.id);
                              const correctable = canCorrect && canCorrectCashEntry(entry, reversedIds);
                              return (
                                <tr key={entry.id} className="transition-colors hover:bg-surface/80">
                                  <td className="px-4 py-3">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <Badge tone={isCorrection ? 'warning' : isIn ? 'success' : 'neutral'}>
                                        {CASH_SOURCE_LABELS[entry.source]}
                                      </Badge>
                                      {entry.channel && (
                                        <Badge tone="outline">{CASH_CHANNEL_LABELS[entry.channel]}</Badge>
                                      )}
                                      {isReversed && <Badge tone="neutral">Sudah dikoreksi</Badge>}
                                    </div>
                                  </td>
                                  <td className="px-4 py-3 text-sm font-medium text-foreground">
                                    {entry.description || <span className="text-muted-foreground">-</span>}
                                  </td>
                                  <td
                                    className={
                                      isCorrection
                                        ? 'px-4 py-3 text-right text-base font-extrabold tabular-nums text-muted-foreground whitespace-nowrap'
                                        : isIn
                                          ? 'px-4 py-3 text-right text-base font-extrabold tabular-nums text-success-strong whitespace-nowrap'
                                          : 'px-4 py-3 text-right text-base font-extrabold tabular-nums text-primary-strong whitespace-nowrap'
                                    }
                                  >
                                    {isIn ? '+' : '-'}
                                    {formatRupiah(entry.amount)}
                                  </td>
                                  {canCorrect && (
                                    <td className="px-4 py-3 text-right">
                                      {correctable ? (
                                        <Button
                                          type="button"
                                          variant="ghost"
                                          size="icon"
                                          aria-label="Koreksi transaksi"
                                          title="Koreksi transaksi"
                                          onClick={() => setReversingEntry(entry)}
                                        >
                                          <RotateCcw aria-hidden className="size-4" />
                                        </Button>
                                      ) : (
                                        <span className="text-xs text-muted-foreground">-</span>
                                      )}
                                    </td>
                                  )}
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <ul className="divide-y">
                        {pagedEntries.pageItems.map((entry) => {
                          const isIn = entry.direction === 'masuk';
                          const isCorrection = entry.reversesId !== null;
                          const isReversed = reversedIds.has(entry.id);
                          const correctable = canCorrect && canCorrectCashEntry(entry, reversedIds);
                          return (
                            <li key={entry.id} className="p-4">
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0 flex-1">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <Badge tone={isCorrection ? 'warning' : isIn ? 'success' : 'neutral'}>
                                      {CASH_SOURCE_LABELS[entry.source]}
                                    </Badge>
                                    {entry.channel && (
                                      <Badge tone="outline">{CASH_CHANNEL_LABELS[entry.channel]}</Badge>
                                    )}
                                    {isReversed && <Badge tone="neutral">Sudah dikoreksi</Badge>}
                                  </div>
                                  {entry.description && (
                                    <p className="mt-1.5 text-sm font-semibold text-foreground">{entry.description}</p>
                                  )}
                                </div>
                                <span
                                  className={
                                    isCorrection
                                      ? 'shrink-0 text-base font-extrabold tabular-nums text-muted-foreground'
                                      : isIn
                                        ? 'shrink-0 text-base font-extrabold tabular-nums text-success-strong'
                                        : 'shrink-0 text-base font-extrabold tabular-nums text-primary-strong'
                                  }
                                >
                                  {isIn ? '+' : '-'}
                                  {formatRupiah(entry.amount)}
                                </span>
                              </div>

                              {correctable && (
                                <div className="mt-3 flex justify-end border-t pt-2.5">
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    onClick={() => setReversingEntry(entry)}
                                    className="gap-1.5 border border-border bg-card text-sm text-foreground hover:bg-surface"
                                  >
                                    <RotateCcw aria-hidden className="size-4" />
                                    Koreksi
                                  </Button>
                                </div>
                              )}
                            </li>
                          );
                        })}
                      </ul>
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
                      <div className="overflow-x-auto">
                        <table className="w-full text-left">
                          <caption className="sr-only">Daftar pengeluaran harian</caption>
                          <thead className="border-b bg-surface">
                            <tr>
                              <th scope="col" className="px-4 py-3 text-xs font-bold uppercase tracking-wider text-muted-foreground">Kategori</th>
                              <th scope="col" className="px-4 py-3 text-xs font-bold uppercase tracking-wider text-muted-foreground">Catatan</th>
                              <th scope="col" className="px-4 py-3 text-right text-xs font-bold uppercase tracking-wider text-muted-foreground">Nominal</th>
                              {canCorrect && (
                                <th scope="col" className="px-4 py-3 text-right text-xs font-bold uppercase tracking-wider text-muted-foreground">Aksi</th>
                              )}
                            </tr>
                          </thead>
                          <tbody className="divide-y">
                            {pagedExpenses.pageItems.map((expense) => (
                              <tr key={expense.id} className="transition-colors hover:bg-surface/80">
                                <td className="px-4 py-3">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <Badge tone="neutral">{expenseCategoryLabel(expense.category)}</Badge>
                                    {expense.voidedAt && <Badge tone="warning">Dibatalkan</Badge>}
                                  </div>
                                </td>
                                <td className="px-4 py-3 text-sm font-medium text-foreground">
                                  {expense.note || <span className="text-muted-foreground">-</span>}
                                </td>
                                <td className="px-4 py-3 text-right text-base font-extrabold tabular-nums text-primary-strong whitespace-nowrap">
                                  -{formatRupiah(expense.amount)}
                                </td>
                                {canCorrect && (
                                  <td className="px-4 py-3 text-right">
                                    {!expense.voidedAt ? (
                                      <Button
                                        type="button"
                                        variant="ghost"
                                        size="icon"
                                        aria-label="Batalkan pengeluaran"
                                        title="Batalkan pengeluaran"
                                        onClick={() => setVoidingExpense(expense)}
                                        className="text-destructive"
                                      >
                                        <Trash2 aria-hidden className="size-4" />
                                      </Button>
                                    ) : (
                                      <span className="text-xs text-muted-foreground">-</span>
                                    )}
                                  </td>
                                )}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <ul className="divide-y">
                        {pagedExpenses.pageItems.map((expense) => (
                          <li key={expense.id} className="p-4">
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <Badge tone="neutral">{expenseCategoryLabel(expense.category)}</Badge>
                                  {expense.voidedAt && <Badge tone="warning">Dibatalkan</Badge>}
                                </div>
                                {expense.note && (
                                  <p className="mt-1.5 text-sm font-semibold text-foreground">{expense.note}</p>
                                )}
                              </div>
                              <span className="shrink-0 text-base font-extrabold tabular-nums text-primary-strong">
                                -{formatRupiah(expense.amount)}
                              </span>
                            </div>

                            {canCorrect && !expense.voidedAt && (
                              <div className="mt-3 flex justify-end border-t pt-2.5">
                                <Button
                                  type="button"
                                  variant="ghost"
                                  onClick={() => setVoidingExpense(expense)}
                                  className="gap-1.5 border border-border bg-card text-sm text-destructive hover:bg-surface"
                                >
                                  <Trash2 aria-hidden className="size-4" />
                                  Batalkan
                                </Button>
                              </div>
                            )}
                          </li>
                        ))}
                      </ul>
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
