'use client';

import { formatRupiah } from '@bakulanku/shared';
import { CreditCard, MessageCircle, Printer } from 'lucide-react';
import Link from 'next/link';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { orderChip, type nextAction, type Order } from '@/lib/orders/board';
import { pickupHref } from '@/lib/orders/pickup';
import { useSay } from '../merchant-store';
import { PAYMENT_LABELS } from './order-progress';

/** How the order is paid, the total, the next step, and the receipt. The parent owns the order and sends the actions. */
export function OrderPaymentCard({
  order, action, step, canConfirm, canCancel, sending,
  onRunStep, onAdjust, onCancel, onOpenReceipt, receiptWhatsAppUrl,
}: {
  order: Order;
  action: ReturnType<typeof nextAction>;
  step: { kind: string; label: string } | null;
  canConfirm: boolean;
  canCancel: boolean;
  sending: boolean;
  onRunStep: () => void;
  onAdjust: () => void;
  onCancel: () => void;
  onOpenReceipt: () => void;
  receiptWhatsAppUrl: () => string;
}) {
  const say = useSay();
  const isDelivery = order.delivery.method === 'kirim';
  const chip = orderChip(order);
  return (
    <section aria-labelledby="ringkasan-bayar" className="space-y-4 rounded-2xl border bg-card p-5 shadow-card">
      <div className="flex items-center justify-between gap-2 border-b pb-3">
        <div className="flex items-center gap-2">
          <CreditCard aria-hidden className="size-4 text-primary-strong" />
          <h2 id="ringkasan-bayar" className="text-base font-extrabold">Ringkasan Pembayaran</h2>
        </div>
        <Badge tone={chip.tone}>{chip.label}</Badge>
      </div>

      <dl className="divide-y text-sm">
        <div className="flex items-center justify-between gap-3 py-2 first:pt-0">
          <dt className="text-muted-foreground">Cara bayar</dt>
          <dd className="font-semibold">
            {isDelivery && order.paymentMethod === 'bayar_saat_ambil'
              ? 'Bayar saat sampai'
              : PAYMENT_LABELS[order.paymentMethod]}
          </dd>
        </div>
        {isDelivery && (
          <div className="flex items-center justify-between gap-3 py-2">
            <dt className="text-muted-foreground">Ongkir</dt>
            <dd className="font-semibold tabular-nums">
              {order.delivery.fee === 0 ? 'Gratis' : formatRupiah(order.delivery.fee)}
            </dd>
          </div>
        )}
        <div className="flex items-center justify-between gap-3 py-2.5 last:pb-0">
          <dt className="font-bold text-foreground">{order.status === 'dibatalkan' ? 'Total pesanan (dibatalkan)' : order.finalTotal === null ? 'Perkiraan total' : 'Total bayar'}</dt>
          <dd className="text-2xl font-extrabold tabular-nums text-primary-strong">
            {formatRupiah(order.status === 'dibatalkan' ? order.estimatedTotal : order.finalTotal ?? order.estimatedTotal)}
          </dd>
        </div>
      </dl>

      {order.status === 'siap_diambil' && (
        <p className="rounded-xl bg-primary-soft/70 px-3.5 py-2.5 text-xs font-semibold text-primary-strong">
          {isDelivery
            ? say('Minta kode 4 angka dari pembeli saat kurir menyerahkan barang.')
            : say('Minta kode ambil 4 angka dari pembeli saat barang diambil.')}
        </p>
      )}

      {(action?.kind === 'serahkan' || step || (order.status === 'baru' && order.canAcceptDirectly && canConfirm) || canCancel) && (
        <div className="flex flex-col gap-2.5 border-t pt-3">
          {action?.kind === 'serahkan' && (
            <Button asChild size="lg" className="w-full"><Link href={pickupHref(order.id)}>{action.label}</Link></Button>
          )}
          {step && (
            <Button
              size="lg"
              className="w-full"
              loading={sending}
              onClick={onRunStep}
            >
              {step.label}
            </Button>
          )}
          {order.status === 'baru' && order.canAcceptDirectly && canConfirm && (
            <Button
              variant="ghost"
              onClick={onAdjust}
              className="w-full border border-border bg-card text-foreground hover:bg-surface"
            >
              {say('Ada barang habis? Ubah dulu')}
            </Button>
          )}
          {canCancel && (
            <Button
              variant="ghost"
              onClick={onCancel}
              className="w-full text-destructive hover:bg-surface"
            >
              Batalkan pesanan
            </Button>
          )}
        </div>
      )}

      {/* Receipt Actions */}
      {order.status !== 'dibatalkan' && (() => {
        const canPrintReceipt = order.status === 'siap_diambil' || order.status === 'selesai';
        return (
          <div className="space-y-2 border-t pt-3">
            <div className="grid grid-cols-1 gap-2 min-[400px]:grid-cols-2">
              <Button
                type="button"
                variant="outline"
                disabled={!canPrintReceipt}
                onClick={onOpenReceipt}
                className="gap-1.5 text-sm"
              >
                <Printer aria-hidden className="size-4" />
                Cetak struk
              </Button>
              {canPrintReceipt ? (
                <Button asChild variant="outline" className="gap-1.5 text-sm">
                  <a
                    href={receiptWhatsAppUrl()}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <MessageCircle aria-hidden className="size-4 text-success-strong" />
                    Kirim struk WA
                  </a>
                </Button>
              ) : (
                <Button type="button" variant="outline" disabled className="gap-1.5 text-sm">
                  <MessageCircle aria-hidden className="size-4" />
                  Kirim struk WA
                </Button>
              )}
            </div>
            {!canPrintReceipt && (
              <p className="text-center text-xs text-muted-foreground">
                Aktif setelah pesanan ditandai siap.
              </p>
            )}
          </div>
        );
      })()}
    </section>
  );
}
