'use client';

import { formatRupiah } from '@bakulanku/shared';
import { Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { expenseCategoryLabel, type Expense } from '@/lib/merchant/cash';

type Props = {
  expenses: readonly Expense[];
  canCorrect: boolean;
  onVoid: (expense: Expense) => void;
};

/** The day's expenses as a table, for wide screens. */
export function CashExpenseTable({ expenses, canCorrect, onVoid }: Props) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left">
        <caption className="sr-only">Daftar pengeluaran harian</caption>
        <thead className="border-b bg-surface">
          <tr>
            <th scope="col" className="px-4 py-3 text-xs font-bold text-muted-foreground">Kategori</th>
            <th scope="col" className="px-4 py-3 text-xs font-bold text-muted-foreground">Catatan</th>
            <th scope="col" className="px-4 py-3 text-right text-xs font-bold text-muted-foreground">Nominal</th>
            {canCorrect && (
              <th scope="col" className="px-4 py-3 text-right text-xs font-bold text-muted-foreground">Aksi</th>
            )}
          </tr>
        </thead>
        <tbody className="divide-y">
          {expenses.map((expense) => (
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
                      onClick={() => onVoid(expense)}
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
  );
}

/** The day's expenses as cards, for phones. */
export function CashExpenseCards({ expenses, canCorrect, onVoid }: Props) {
  return (
    <ul className="divide-y">
      {expenses.map((expense) => (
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
                onClick={() => onVoid(expense)}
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
  );
}
