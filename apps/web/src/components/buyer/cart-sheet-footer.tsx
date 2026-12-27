'use client';

import { formatRupiah } from '@bakulanku/shared';
import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { FormError } from '@/components/form-error';
import { Button } from '@/components/ui/button';
import { errorMessage, type ResponseOf } from '@/lib/api';
import type { CartSummary } from '@/lib/buyer/cart';
import { buildOrderStatusHref } from '@/lib/buyer/order-status';

/** The buttons at the bottom of the cart sheet for each of its three steps. */
export function CartSheetFooter({ step, summary, submitError, submitting, canCheckout, addTo, hydrated, outOfRange, createdOrder, onContinue, onBack, onClose }: {
  step: 'cart' | 'checkout' | 'done';
  summary: CartSummary;
  submitError: unknown;
  submitting: boolean;
  canCheckout: boolean;
  addTo: { orderId: string; token: string; code: string } | null | undefined;
  hydrated: boolean;
  outOfRange: boolean;
  createdOrder: ResponseOf<'createOrder'> | null;
  onContinue: () => void;
  onBack: () => void;
  onClose: () => void;
}) {
  return (
    step === 'cart' ? (
      <div className="w-full space-y-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm font-semibold text-muted-foreground">
            {summary.hasWeighedItems ? 'Perkiraan total' : 'Total belanja'}
          </span>
          <span className="text-lg font-extrabold tabular-nums text-primary-strong">
            {formatRupiah(summary.estimatedTotal)}
          </span>
        </div>
        {submitError ? <FormError message={errorMessage(submitError)} /> : null}
        <Button
          type="button"
          size="lg"
          className="w-full"
          loading={submitting}
          disabled={!canCheckout}
          onClick={onContinue}
        >
          {addTo ? `Tambahkan ke pesanan ${addTo.code}` : 'Lanjut isi data pemesan'}
        </Button>
      </div>
    ) : step === 'checkout' ? (
      <div className="grid w-full grid-cols-2 gap-2.5">
        <Button
          type="button"
          variant="ghost"
          disabled={submitting}
          onClick={onBack}
          className="gap-1.5 border border-border bg-card text-foreground hover:bg-surface"
        >
          <ArrowLeft aria-hidden className="size-4" />
          Kembali
        </Button>
        <Button
          type="submit"
          form="buyer-checkout-form"
          loading={submitting}
          disabled={!hydrated || !canCheckout || outOfRange}
        >
          Kirim pesanan
        </Button>
      </div>
    ) : (
      <div className="grid w-full grid-cols-1 gap-2.5 sm:grid-cols-2">
        <Button
          type="button"
          variant="ghost"
          onClick={onClose}
          className="border border-border bg-card text-foreground hover:bg-surface"
        >
          Kembali ke toko
        </Button>
        {createdOrder && (
          <Button asChild>
            <Link href={buildOrderStatusHref(createdOrder.order.id, createdOrder.trackingToken)}>
              Lihat status pesanan
            </Link>
          </Button>
        )}
      </div>
    )
  );
}
