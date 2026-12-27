import { MessageCircle, Phone, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { sourceLabel, type Order } from '@/lib/orders/board';
import { PageHeader } from '../page-header';
import { pickupText } from './order-progress';

/** Buyer name and phone, order code, refresh and WhatsApp actions. */
export function OrderDetailHeader({ order, backHref, loading, onReload }: {
  order: Order;
  backHref: string;
  loading: boolean;
  onReload: () => void;
}) {
  return (
  <PageHeader
    title={order.buyerName}
    titleExtra={order.buyerPhone && order.buyerPhone !== '-' ? (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-2.5 py-0.5 text-xs font-bold tabular-nums text-foreground sm:text-sm">
        <Phone aria-hidden className="size-3.5 text-primary-strong" />
        {order.buyerPhone}
      </span>
    ) : undefined}
    backHref={backHref}
    subtitle={(
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
        <span className="inline-flex items-center rounded-xl border border-primary/20 bg-primary-soft px-3 py-1 text-base font-extrabold tracking-wider tabular-nums text-primary-strong sm:text-lg">
          {order.code}
        </span>
        <span className="text-xs text-muted-foreground sm:text-sm">
          Pesanan #{order.number} · via {sourceLabel(order.source)} · {pickupText(order)}
        </span>
      </div>
    )}
    action={(
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="icon"
          loading={loading}
          aria-label="Segarkan pesanan"
          title="Segarkan"
          onClick={() => onReload()}
          className="border border-border bg-card text-foreground hover:bg-surface"
        >
          {!loading && <RefreshCw aria-hidden className="size-4 text-primary-strong" />}
        </Button>
        {order.source !== 'kasir' && (
          <Button
            asChild
            variant="ghost"
            className="gap-2 border border-border bg-card px-3.5 text-foreground hover:bg-surface whitespace-nowrap"
          >
            <a
              href={`https://wa.me/${order.buyerPhone.replace(/\D/g, '')}`}
              target="_blank"
              rel="noreferrer"
              aria-label="Chat WhatsApp pembeli"
            >
              <MessageCircle aria-hidden className="size-4 text-success-strong" />
              <span>Chat WhatsApp</span>
            </a>
          </Button>
        )}
      </div>
    )}
  />
  );
}
