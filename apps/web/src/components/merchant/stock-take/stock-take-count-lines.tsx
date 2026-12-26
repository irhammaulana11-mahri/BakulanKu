'use client';

import { FormError } from '@/components/form-error';
import { Badge } from '@/components/ui/badge';
import { TextField } from '@/components/ui/text-field';
import { describeDifference, type CountDraft, type StockTake } from '@/lib/merchant/stock-take';
import { diffTone } from './stock-take-shared';

type Props = {
  lines: readonly StockTake['lines'][number][];
  draft: CountDraft;
  errors: Record<string, string>;
  onDraft: (productId: string, value: string) => void;
};

/** The count as a table with an input per line, for wide screens. */
export function StockTakeCountTable({ lines, draft, errors, onDraft }: Props) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left">
        <caption className="sr-only">Daftar hitung stok opname</caption>
        <thead className="border-b bg-surface">
          <tr>
            <th scope="col" className="px-4 py-3 text-xs font-bold text-muted-foreground">Barang</th>
            <th scope="col" className="px-4 py-3 text-xs font-bold text-muted-foreground">Di Catatan</th>
            <th scope="col" className="px-4 py-3 text-xs font-bold text-muted-foreground">Hasil Hitung</th>
            <th scope="col" className="px-4 py-3 text-right text-xs font-bold text-muted-foreground">Selisih</th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {lines.map((line) => (
            <tr key={line.productId} className="transition-colors hover:bg-surface/80">
              <td className="px-4 py-3 font-bold text-foreground">{line.productName}</td>
              <td className="px-4 py-3 text-sm tabular-nums text-muted-foreground whitespace-nowrap">
                {line.recorded.replace('.', ',')} {line.unit}
              </td>
              <td className="px-4 py-3">
                <div className="max-w-48 space-y-1">
                  <div className="relative flex items-center">
                    <input
                      type="text"
                      inputMode="decimal"
                      aria-label={`Jumlah ${line.productName} (${line.unit})`}
                      placeholder={line.counted === null ? '0' : line.counted.replace('.', ',')}
                      value={draft[line.productId] ?? ''}
                      onChange={(event) => onDraft(line.productId, event.target.value)}
                      className="min-h-10 w-full rounded-xl border border-border bg-card py-1.5 pl-3 pr-14 text-sm font-bold tabular-nums placeholder:text-muted-foreground focus-visible:border-ring focus-visible:outline-1 focus-visible:outline-ring"
                    />
                    <span className="pointer-events-none absolute right-3 text-xs font-semibold text-muted-foreground">
                      {line.unit}
                    </span>
                  </div>
                  {errors[line.productId] && <FormError message={errors[line.productId]} />}
                </div>
              </td>
              <td className="px-4 py-3 text-right whitespace-nowrap">
                <Badge tone={diffTone(line.difference)}>
                  {describeDifference(line.difference)}
                </Badge>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** The count as cards with an input per line, for phones. */
export function StockTakeCountCards({ lines, draft, errors, onDraft }: Props) {
  return (
    <ul className="divide-y">
      {lines.map((line) => (
        <li key={line.productId} className="flex flex-col gap-2.5 p-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="font-bold text-foreground">{line.productName}</p>
              <p className="text-xs tabular-nums text-muted-foreground">
                Di catatan: {line.recorded.replace('.', ',')} {line.unit}
              </p>
            </div>
            <Badge tone={diffTone(line.difference)}>
              {describeDifference(line.difference)}
            </Badge>
          </div>
          <TextField
            subtle
            label={`Hasil hitung (${line.unit})`}
            inputMode="decimal"
            placeholder={line.counted === null ? `Belum dihitung (${line.unit})` : line.counted.replace('.', ',')}
            value={draft[line.productId] ?? ''}
            error={errors[line.productId]}
            onChange={(event) => onDraft(line.productId, event.target.value)}
          />
        </li>
      ))}
    </ul>
  );
}
