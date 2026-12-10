'use client';

import { formatRupiah } from '@bakulanku/shared';
import { ChevronLeft, ChevronRight, Plus, RotateCcw, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { ErrorBlock } from '@/components/error-block';
import { useMerchantStore } from '@/components/merchant/merchant-store';
import { PageHeader } from '@/components/merchant/page-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ChoiceChips } from '@/components/ui/form-controls';
import { RupiahAmount } from '@/components/ui/rupiah-amount';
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

  const [expenseSheetOpen, setExpenseSheetOpen] = useState(false);
  const [reversingEntry, setReversingEntry] = useState<CashEntry | null>(null);
  const [voidingExpense, setVoidingExpense] = useState<Expense | null>(null);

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

  if (!canSeeCash && !canRecordExpense) {
    return (
      <main className="mx-auto max-w-md px-4 pb-24">
        <PageHeader title="Kas" subtitle={store.name} />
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

  const tabs: { value: CashTab; label: string }[] = [
    ...(canSeeCash ? [{ value: 'kas' as const, label: 'Buku kas' }] : []),
    ...(canRecordExpense ? [{ value: 'pengeluaran' as const, label: 'Pengeluaran' }] : []),
  ];

  const isToday = date === today;

  return (
    <>
      <main className="mx-auto flex max-w-md flex-col gap-4 px-4 pb-28">
        <PageHeader
          title="Kas"
          subtitle={store.name}
          action={canRecordExpense ? (
            <Button type="button" onClick={() => setExpenseSheetOpen(true)}>
              <Plus aria-hidden />
              Catat pengeluaran
            </Button>
          ) : undefined}
        />

        <div className="flex items-center justify-between gap-2 rounded-lg border bg-card px-2 py-1.5">
          <button
            type="button"
            aria-label="Hari sebelumnya"
            onClick={() => setDate((d) => shiftIsoDate(d, -1))}
            className="inline-flex size-12 shrink-0 items-center justify-center rounded-lg hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
          >
            <ChevronLeft aria-hidden className="size-5" />
          </button>
          <span className="text-center text-base font-bold">
            {isToday ? `Hari ini · ${formatCashDate(date)}` : formatCashDate(date)}
          </span>
          <button
            type="button"
            aria-label="Hari berikutnya"
            disabled={date >= today}
            onClick={() => setDate((d) => shiftIsoDate(d, 1))}
            className="inline-flex size-12 shrink-0 items-center justify-center rounded-lg hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-40"
          >
            <ChevronRight aria-hidden className="size-5" />
          </button>
        </div>

        {loaded.loading || (!currentData && !loaded.error) ? (
          <StatusBlock kind="loading" title="Memuat catatan kas..." />
        ) : loaded.error ? (
          <ErrorBlock error={loaded.error} onRetry={loaded.reload} retrying={loaded.loading} />
        ) : (
          <>
            {canSeeCash && summary && (
              <Card className="flex flex-col gap-3">
                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-lg bg-success-soft/50 p-3">
                    <RupiahAmount label="Uang masuk" amount={summary.moneyIn} size="md" tone="success" />
                  </div>
                  <div className="rounded-lg bg-primary-soft/60 p-3">
                    <RupiahAmount label="Uang keluar" amount={summary.moneyOut} size="md" tone="accent" />
                  </div>
                </div>
                <div className="flex items-center justify-between border-t pt-3">
                  <RupiahAmount label={isToday ? 'Bersih hari ini' : 'Bersih'} amount={summary.net} size="lg" />
                  <div className="text-right">
                    <p className="text-xs font-semibold text-muted-foreground">Belum dibayar (semua pesanan)</p>
                    <p className="text-base font-extrabold tabular-nums text-foreground">
                      {formatRupiah(summary.unpaidOrders)}
                    </p>
                  </div>
                </div>
              </Card>
            )}

            {canSeeCash && (
              <Link href="/pedagang/kas/laporan" className="flex min-h-14 items-center justify-between rounded-lg border bg-card px-3 font-bold focus-visible:outline-2 focus-visible:outline-ring">
                Laporan bulanan<ChevronRight aria-hidden className="size-5 text-muted-foreground" />
              </Link>
            )}

            {tabs.length > 1 && (
              <ChoiceChips
                legend="Tampilan"
                name="cash-tab"
                options={tabs}
                value={activeTab}
                onChange={setPreferredTab}
              />
            )}

            {activeTab === 'kas' && canSeeCash && (
              entries.length === 0 ? (
                <StatusBlock
                  kind="empty"
                  title="Belum ada transaksi kas"
                  description={isToday ? 'Pesanan selesai dan pengeluaran hari ini akan muncul di sini.' : 'Tidak ada transaksi kas pada tanggal ini.'}
                />
              ) : (
                <div className="flex flex-col gap-2.5">
                  <ul className="flex flex-col gap-2.5">
                    {entries.map((entry) => {
                      const isIn = entry.direction === 'masuk';
                      const isCorrection = entry.reversesId !== null;
                      const isReversed = reversedIds.has(entry.id);
                      const correctable = canCorrect && canCorrectCashEntry(entry, reversedIds);
                      return (
                        <li key={entry.id} className="rounded-lg border bg-card p-3.5">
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
                                  ? 'shrink-0 text-lg font-extrabold tabular-nums text-muted-foreground'
                                  : isIn
                                    ? 'shrink-0 text-lg font-extrabold tabular-nums text-success-strong'
                                    : 'shrink-0 text-lg font-extrabold tabular-nums text-primary-strong'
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
                                variant="outline"
                                className="px-3 text-sm"
                                onClick={() => setReversingEntry(entry)}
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
                  {loadMoreError ? <ErrorBlock error={loadMoreError} onRetry={handleLoadMoreEntries} retrying={loadingMoreEntries} /> : null}
                  {entriesCursor && (
                    <Button type="button" variant="outline" loading={loadingMoreEntries} onClick={handleLoadMoreEntries}>
                      Muat lagi
                    </Button>
                  )}
                </div>
              )
            )}

            {activeTab === 'pengeluaran' && canRecordExpense && (
              expenses.length === 0 ? (
                <StatusBlock
                  kind="empty"
                  title="Belum ada pengeluaran"
                  description="Catat pengeluaran seperti kulakan, plastik, atau retribusi di sini."
                />
              ) : (
                <div className="flex flex-col gap-2.5">
                  <ul className="flex flex-col gap-2.5">
                    {expenses.map((expense) => (
                      <li key={expense.id} className="rounded-lg border bg-card p-3.5">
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
                          <span className="shrink-0 text-lg font-extrabold tabular-nums text-primary-strong">
                            -{formatRupiah(expense.amount)}
                          </span>
                        </div>

                        {canCorrect && !expense.voidedAt && (
                          <div className="mt-3 flex justify-end border-t pt-2.5">
                            <Button
                              type="button"
                              variant="outline"
                              className="px-3 text-sm text-destructive"
                              onClick={() => setVoidingExpense(expense)}
                            >
                              <Trash2 aria-hidden className="size-4" />
                              Batalkan
                            </Button>
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>
                  {loadMoreError ? <ErrorBlock error={loadMoreError} onRetry={handleLoadMoreExpenses} retrying={loadingMoreExpenses} /> : null}
                  {expensesCursor && (
                    <Button type="button" variant="outline" loading={loadingMoreExpenses} onClick={handleLoadMoreExpenses}>
                      Muat lagi
                    </Button>
                  )}
                </div>
              )
            )}
          </>
        )}
      </main>

      <ExpenseSheet
        open={expenseSheetOpen}
        onOpenChange={setExpenseSheetOpen}
        storeId={store.storeId}
        defaultDate={date}
        onCreated={(savedDate) => {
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
