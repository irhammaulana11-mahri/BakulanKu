'use client';

import { formatRupiah } from '@bakulanku/shared';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import type { nextAction, Order } from '@/lib/orders/board';
import { pickupHref } from '@/lib/orders/pickup';

/** On phones: the sticky bar with the total and the next step of the order. */
export function OrderMobileActionBar({
  order, action, step, sending, onRunStep,
}: {
  order: Order;
  action: ReturnType<typeof nextAction>;
  step: { kind: string; label: string } | null;
  sending: boolean;
  onRunStep: () => void;
}) {
  return (
    <div className="fixed inset-x-0 bottom-16 z-20 flex items-center justify-between gap-3 border-t bg-card/95 px-4 py-3 shadow-md backdrop-blur-xs lg:hidden">
      <div className="min-w-0">
        <p className="text-[11px] font-semibold text-muted-foreground">
          {order.status === 'dibatalkan' ? 'Total pesanan (dibatalkan)' : order.finalTotal === null ? 'Perkiraan total' : 'Total bayar'}
        </p>
        <p className="truncate text-base font-extrabold tabular-nums text-foreground">
          {formatRupiah(order.status === 'dibatalkan' ? order.estimatedTotal : order.finalTotal ?? order.estimatedTotal)}
        </p>
      </div>
      {action?.kind === 'serahkan' ? (
        <Button asChild size="lg" className="shrink-0">
          <Link href={pickupHref(order.id)}>{action.label}</Link>
        </Button>
      ) : step ? (
        <Button
          size="lg"
          loading={sending}
          onClick={onRunStep}
          className="shrink-0"
        >
          {step.label}
        </Button>
      ) : null}
    </div>
  );
}
