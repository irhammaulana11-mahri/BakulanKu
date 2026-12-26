'use client';

import { formatQuantity, formatRupiah } from '@bakulanku/shared';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import type { Order, OrderLine } from '@/lib/orders/board';

const ANSWERS = { menunggu: 'Menunggu jawaban pembeli', disetujui: 'Pembeli setuju', ditolak: 'Pembeli menolak' } as const;

export function OrderLines({ order, onWithdraw, sending }: {
  order: Order;
  onWithdraw: ((line: OrderLine) => void) | null;
  sending: boolean;
}) {
  return (
    <>
      <ul className="divide-y">
        {order.items.map((line) => {
          const replaced = order.items.find((i) => i.id === line.replacesItemId);
          const sold = line.status === 'tersedia';
          const initial = line.productName.trim().slice(0, 1).toUpperCase() || '?';
          return (
            <li key={line.id} className="flex items-start gap-3.5 px-5 py-4">
              <span
                aria-hidden
                className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-border/80 bg-surface text-sm font-extrabold text-primary-strong"
              >
                {initial}
              </span>
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="min-w-0 font-bold text-foreground break-words">{line.productName}</span>
                  <span className="shrink-0 font-extrabold tabular-nums">
                    {sold ? formatRupiah(line.finalSubtotal ?? line.estimatedSubtotal) : formatRupiah(0)}
                  </span>
                </div>
                <p className="text-xs text-muted-foreground">
                  {formatQuantity((sold && line.finalQuantity) || line.requestedQuantity, line.unit)}
                  {' · '}{formatRupiah(line.unitPrice)} / {line.unit}
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  {line.status === 'habis' && !replaced && <Badge tone="warning">Habis</Badge>}
                  {line.status === 'diganti' && <Badge tone="warning">Diganti</Badge>}
                  {replaced && line.approval && (
                    <span className="text-xs font-medium text-muted-foreground">
                      Pengganti {replaced.productName} · {ANSWERS[line.approval]}
                    </span>
                  )}
                </div>
                {line.approval === 'menunggu' && onWithdraw && (
                  <div className="pt-1">
                    <Button
                      variant="ghost"
                      loading={sending}
                      onClick={() => onWithdraw(line)}
                      className="border border-border bg-card text-xs text-foreground hover:bg-surface"
                    >
                      Tarik tawaran
                    </Button>
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      <div className="flex items-center justify-between gap-3 border-t bg-surface/60 px-5 py-4">
        <span className="text-sm font-bold text-muted-foreground">
          {order.status === 'dibatalkan' ? 'Total pesanan (dibatalkan)' : order.finalTotal === null ? 'Perkiraan total' : 'Total bayar'}
        </span>
        <span className="text-xl font-extrabold tabular-nums text-primary-strong">
          {formatRupiah(order.status === 'dibatalkan' ? order.estimatedTotal : order.finalTotal ?? order.estimatedTotal)}
        </span>
      </div>
    </>
  );
}
