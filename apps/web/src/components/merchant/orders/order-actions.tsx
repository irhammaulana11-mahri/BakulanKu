'use client';

import { Check, ExternalLink, MessageCircle, PackageCheck, Play, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { IconTip } from '@/components/merchant/icon-tip';
import { Button } from '@/components/ui/button';
import { ApiError, errorMessage } from '@/lib/api';
import { isStep, runAction } from '@/lib/orders/actions';
import { nextAction, type Order } from '@/lib/orders/board';
import { pickupHref } from '@/lib/orders/pickup';
import { useMerchantStore } from '../merchant-store';

const STEP_ICONS: Partial<Record<string, LucideIcon>> = { terima: Check, siapkan: Play, siap: PackageCheck };

/** Direct icon shortcuts for order detail and WhatsApp chat. */
export function RowQuickActions({ order }: { order: Order }) {
  const hasPhone = order.source !== 'kasir' && order.buyerPhone && order.buyerPhone !== '-';
  return (
    <>
      {hasPhone && (
        <IconTip label="Chat WhatsApp">
          <Button
            asChild
            variant="ghost"
            size="icon"
            className="size-12 border border-border bg-card text-success-strong hover:bg-surface"
          >
            <a
              href={`https://wa.me/${order.buyerPhone.replace(/\D/g, '')}`}
              target="_blank"
              rel="noreferrer"
              aria-label={`Chat WhatsApp ${order.buyerName}`}
              title="Chat WhatsApp"
            >
              <MessageCircle aria-hidden className="size-4" />
            </a>
          </Button>
        </IconTip>
      )}
      <IconTip label="Lihat detail">
        <Button
          asChild
          variant="ghost"
          size="icon"
          className="size-12 border border-border bg-card text-foreground hover:bg-surface"
        >
          <Link
            href={`/pedagang/pesanan/${order.id}`}
            aria-label={`Lihat detail pesanan ${order.buyerName}`}
            title="Lihat detail"
          >
            <ExternalLink aria-hidden className="size-4 text-primary-strong" />
          </Link>
        </Button>
      </IconTip>
    </>
  );
}

export function OrderActionButton({
  order,
  onChanged,
  onError,
  compact = false,
}: {
  order: Order;
  onChanged: (result?: Order, message?: string) => void;
  onError: (message: string) => void;
  compact?: boolean;
}) {
  const { store } = useMerchantStore();
  const [busy, setBusy] = useState(false);
  const action = nextAction(order, store.permissions);
  const href = `/pedagang/pesanan/${order.id}`;

  if (!action) return null;

  async function act() {
    if (!action || !isStep(action.kind)) return;
    setBusy(true);
    onError('');
    try {
      const result = await runAction(store.storeId, order, action.kind);
      onChanged(result, `Pesanan ${order.buyerName} diperbarui.`);
    } catch (failure) {
      onError(errorMessage(failure));
      if (failure instanceof ApiError && failure.status === 409) onChanged();
    }
    setBusy(false);
  }

  const sizeClass = compact ? 'min-h-12 px-3.5 text-sm' : '';
  if (isStep(action.kind)) {
    const StepIcon = STEP_ICONS[action.kind];
    if (compact && StepIcon) {
      return (
        <IconTip label={action.label}>
          <Button
            type="button"
            size="icon"
            aria-label={action.label}
            title={action.label}
            onClick={act}
            loading={busy}
            className="size-12"
          >
            {!busy && <StepIcon aria-hidden className="size-4" />}
          </Button>
        </IconTip>
      );
    }
    return (
      <Button type="button" onClick={act} loading={busy} className={sizeClass}>
        {action.label}
      </Button>
    );
  }
  return (
    <Button asChild className={sizeClass}>
      <Link href={action.kind === 'serahkan' ? pickupHref(order.id) : href}>{action.label}</Link>
    </Button>
  );
}
