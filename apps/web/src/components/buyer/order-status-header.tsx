import { RefreshCw, Store } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { type BuyerOrder } from '@/lib/buyer/order-status';
import { statusLabel, statusTone } from './order-status-parts';

export function OrderStatusHeader({ order, isDelivery, Heading, busy, refreshing, onRefresh }: {
  order: BuyerOrder;
  isDelivery: boolean;
  Heading: 'h1' | 'h2';
  busy: boolean;
  refreshing: boolean;
  onRefresh: () => void;
}) {
  return (
    <header className="rounded-2xl border bg-card p-5 shadow-card sm:p-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground sm:text-sm">
            <Store aria-hidden className="size-4 shrink-0 text-primary-strong" />
            <span>{order.storeName}</span>
          </p>
          <div className="mt-1 flex flex-wrap items-center gap-2.5">
            <Heading className="text-2xl font-extrabold tracking-tight">Pesanan {order.code}</Heading>
            <Badge tone={statusTone(order.status)}>{statusLabel(order.status, isDelivery)}</Badge>
          </div>
          <p className="mt-1 text-xs text-muted-foreground sm:text-sm">Pemesan: {order.buyerName}</p>
        </div>

        <Button
          type="button"
          variant="ghost"
          disabled={busy}
          loading={refreshing}
          onClick={onRefresh}
          className="gap-2 self-start border border-border bg-card text-sm text-foreground hover:bg-surface sm:self-auto"
        >
          {!refreshing && <RefreshCw aria-hidden className="size-4" />}
          Perbarui status
        </Button>
      </div>
      </header>
  );
}
