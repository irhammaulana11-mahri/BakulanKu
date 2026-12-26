'use client';

import { formatRupiah } from '@bakulanku/shared';
import { RotateCcw } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { CASH_CHANNEL_LABELS, CASH_SOURCE_LABELS, canCorrectCashEntry, type CashEntry } from '@/lib/merchant/cash';

type Props = {
  entries: readonly CashEntry[];
  /** Entries that a later reversing entry already corrected. */
  reversedIds: ReadonlySet<string>;
  canCorrect: boolean;
  onReverse: (entry: CashEntry) => void;
};

/** The cash book as a table, for wide screens. */
export function CashEntryTable({ entries, reversedIds, canCorrect, onReverse }: Props) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left">
        <caption className="sr-only">Daftar transaksi buku kas</caption>
        <thead className="border-b bg-surface">
          <tr>
            <th scope="col" className="px-4 py-3 text-xs font-bold text-muted-foreground">Sumber</th>
            <th scope="col" className="px-4 py-3 text-xs font-bold text-muted-foreground">Keterangan</th>
            <th scope="col" className="px-4 py-3 text-right text-xs font-bold text-muted-foreground">Nominal</th>
            {canCorrect && (
              <th scope="col" className="px-4 py-3 text-right text-xs font-bold text-muted-foreground">Aksi</th>
            )}
          </tr>
        </thead>
        <tbody className="divide-y">
          {entries.map((entry) => {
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
                        onClick={() => onReverse(entry)}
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
  );
}

/** The cash book as cards, for phones. */
export function CashEntryCards({ entries, reversedIds, canCorrect, onReverse }: Props) {
  return (
    <ul className="divide-y">
      {entries.map((entry) => {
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
                  onClick={() => onReverse(entry)}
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
  );
}
