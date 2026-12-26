'use client';

import { formatRupiah } from '@bakulanku/shared';
import { CircleCheck } from 'lucide-react';
import Link from 'next/link';
import { FormError } from '@/components/form-error';
import { Button } from '@/components/ui/button';
import { itemsSummary, type Order } from '@/lib/orders/board';
import { BACK } from './pickup-shared';

export function PickupResultCard({ result, selectedId, onNext }: { result: Order; selectedId: string | undefined; onNext: () => void }) {
  return (
    <div className="flex flex-col gap-4">
      {selectedId && result.id !== selectedId && (
        <FormError message={`Kode itu milik pesanan ${result.buyerName}, bukan pesanan yang Anda pilih. Pastikan barang yang diserahkan benar.`} />
      )}
      <div className="flex items-start gap-3 rounded-2xl border border-success/25 bg-success-soft/70 p-4">
        <CircleCheck aria-hidden className="mt-0.5 size-5 shrink-0 text-success-strong" />
        <div>
          <p className="text-sm font-extrabold text-success-strong">
            Pesanan {result.code} (#{result.number}) selesai &amp; lunas
          </p>
          <p className="mt-0.5 text-xs text-foreground/85">
            Stok berkurang dan penjualan otomatis dicatat ke buku kas.
          </p>
        </div>
      </div>

      <dl className="divide-y rounded-2xl border bg-surface/50 px-4 text-sm">
        <div className="flex items-center justify-between gap-3 py-2.5">
          <dt className="text-muted-foreground">Pembeli</dt>
          <dd className="font-bold">{result.buyerName}</dd>
        </div>
        <div className="flex items-center justify-between gap-3 py-2.5">
          <dt className="text-muted-foreground">Barang</dt>
          <dd className="text-right text-xs text-foreground">{itemsSummary(result.items)}</dd>
        </div>
        <div className="flex items-center justify-between gap-3 py-2.5">
          <dt className="font-semibold text-foreground">Total lunas</dt>
          <dd className="text-base font-extrabold tabular-nums text-primary-strong">
            {formatRupiah(result.finalTotal ?? 0)}
          </dd>
        </div>
      </dl>

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        <Button asChild variant="ghost" className="border border-border bg-card text-foreground hover:bg-surface">
          <Link href={BACK}>Kembali ke pesanan</Link>
        </Button>
        <Button onClick={onNext}>Kode berikutnya</Button>
      </div>
    </div>
  );
}
