'use client';

import { formatRupiah } from '@bakulanku/shared';
import { useSay } from '@/components/merchant/merchant-store';
import { hasTobacco, type PricedLine } from '@/lib/pos/sale';

/** The amount to pay, how many items it is, and the age reminder when the sale has tobacco. */
export function PosCheckoutSummary({ lines, total }: { lines: readonly PricedLine[]; total: number }) {
  const say = useSay();

  return (
    <>
      <div className="flex items-center justify-between gap-3 rounded-2xl border border-border bg-surface/80 px-4 py-4">
        <div>
          <p className="text-xs font-semibold text-muted-foreground">Total tagihan</p>
          <p className="mt-0.5 text-3xl font-extrabold tracking-tight tabular-nums text-foreground">{formatRupiah(total)}</p>
        </div>
        <span className="rounded-full border border-border bg-card px-3.5 py-1.5 text-xs font-bold text-foreground">
          {lines.length} {say('barang')}
        </span>
      </div>

      {hasTobacco(lines) && (
        <p className="rounded-xl bg-primary-soft p-3 text-sm font-semibold text-primary-strong">
          Ada rokok di penjualan ini. Pastikan pembeli sudah berumur 21 tahun atau lebih.
        </p>
      )}
    </>
  );
}
