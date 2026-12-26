import { formatRupiah } from '@bakulanku/shared';
import { Info } from 'lucide-react';
import Link from 'next/link';
import { FormError } from '@/components/form-error';
import { Button } from '@/components/ui/button';
import { errorMessage } from '@/lib/api';

/** The number of items, the total, the error of the last try and the save button for wide screens. */
export function PurchaseSummaryCard({ lineCount, total, submitError, submitting, hydrated }: {
  lineCount: number; total: number; submitError: unknown; submitting: boolean; hydrated: boolean;
}) {
  return (
    <section aria-labelledby="ringkasan-kulakan" className="space-y-4 rounded-2xl border bg-card p-5 shadow-card">
      <h2 id="ringkasan-kulakan" className="text-base font-extrabold">Ringkasan Belanja</h2>
      <dl className="divide-y text-sm">
        <div className="flex items-center justify-between py-2 first:pt-0">
          <dt className="text-muted-foreground">Jumlah barang</dt>
          <dd className="font-bold tabular-nums">{lineCount} item</dd>
        </div>
        <div className="flex items-center justify-between py-2 last:pb-0">
          <dt className="font-bold text-foreground">Total kulakan</dt>
          <dd className="text-lg font-extrabold tabular-nums text-primary-strong">{formatRupiah(total)}</dd>
        </div>
      </dl>

      <div className="flex items-start gap-2 rounded-xl bg-surface p-3 text-xs leading-relaxed text-muted-foreground">
        <Info aria-hidden className="mt-0.5 size-4 shrink-0 text-primary-strong" />
        <span>Stok bertambah otomatis, harga modal dihitung ulang, dan uang keluar dicatat di buku kas.</span>
      </div>

      {submitError ? <FormError message={errorMessage(submitError)} /> : null}

      <div className="hidden grid-cols-2 gap-2.5 lg:grid">
        <Button type="button" variant="outline" asChild disabled={submitting}>
          <Link href="/pedagang/kulakan">Batal</Link>
        </Button>
        <Button type="submit" loading={submitting} disabled={!hydrated}>
          Simpan kulakan
        </Button>
      </div>
    </section>
  );
}
