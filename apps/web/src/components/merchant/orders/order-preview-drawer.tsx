'use client';

import { formatQuantity, formatRupiah, ORDER_STATUS_LABELS } from '@bakulanku/shared';
import { ExternalLink, MessageCircle, Phone } from 'lucide-react';
import Link from 'next/link';
import { FormError } from '@/components/form-error';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { PreviewDrawer } from '@/components/ui/preview-drawer';
import { orderChip, sourceLabel, type Order } from '@/lib/orders/board';
import { OrderActionButton } from './order-actions';

/** One order at a glance, with its next step as a button. Closed while `previewOrder` is null. */
export function OrderPreviewDrawer({ previewOrder, error, onClose, onChanged, onError }: {
  previewOrder: Order | null;
  error: string;
  onClose: () => void;
  onChanged: (result?: Order, message?: string) => void;
  onError: (message: string) => void;
}) {
  return (
    <PreviewDrawer
      open={previewOrder !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={previewOrder?.buyerName ?? ''}
      subtitle={previewOrder ? `${sourceLabel(previewOrder.source)} · ${new Date(previewOrder.createdAt).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })}` : undefined}
      footer={
        previewOrder ? (
          <>
            <Button asChild variant="ghost" size="icon" className="border border-border bg-card text-foreground hover:bg-surface">
              <Link href={`/pedagang/pesanan/${previewOrder.id}`} aria-label="Buka halaman detail pesanan" title="Buka halaman detail">
                <ExternalLink aria-hidden className="size-4" />
              </Link>
            </Button>
            <OrderActionButton
              order={previewOrder}
              onChanged={(res, msg) => {
                onClose();
                onChanged(res, msg);
              }}
              onError={onError}
            />
          </>
        ) : undefined
      }
    >
      {previewOrder && (
        <div className="space-y-4">
          <FormError message={error} />
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-primary/20 bg-primary-soft px-4 py-3">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-primary-strong">Kode booking</p>
              <p className="text-xl font-extrabold tracking-wider tabular-nums text-primary-strong">{previewOrder.code}</p>
            </div>
            <Badge tone={orderChip(previewOrder).tone} className="shrink-0 bg-card">{orderChip(previewOrder).label}</Badge>
          </div>

          <div className="flex items-center justify-between gap-3 rounded-2xl border bg-surface/60 px-4 py-3">
            <div className="min-w-0">
              <p className="truncate font-bold text-foreground">{previewOrder.buyerName}</p>
              {previewOrder.buyerPhone && previewOrder.buyerPhone !== '-' && (
                <p className="mt-0.5 inline-flex items-center gap-1 text-sm font-semibold tabular-nums text-muted-foreground">
                  <Phone aria-hidden className="size-3.5 text-primary-strong" />
                  {previewOrder.buyerPhone}
                </p>
              )}
            </div>
            {previewOrder.source !== 'kasir' && previewOrder.buyerPhone && previewOrder.buyerPhone !== '-' && (
              <Button asChild variant="ghost" size="icon" className="shrink-0 border border-border bg-card text-success-strong hover:bg-surface">
                <a
                  href={`https://wa.me/${previewOrder.buyerPhone.replace(/\D/g, '')}`}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={`Chat WhatsApp ${previewOrder.buyerName}`}
                  title="Chat WhatsApp"
                >
                  <MessageCircle aria-hidden className="size-4" />
                </a>
              </Button>
            )}
          </div>

          {(previewOrder.parent || previewOrder.addOns.length > 0) && (
            <section className="space-y-2 rounded-2xl border bg-surface p-4 text-sm">
              <h3 className="text-sm font-bold text-foreground">
                Tambahan pesanan
              </h3>
              {previewOrder.parent && (
                <p className="text-foreground">
                  Tambahan untuk{' '}
                  <Link
                    href={`/pedagang/pesanan/${previewOrder.parent.id}`}
                    className="font-bold text-primary-strong underline-offset-4 hover:underline"
                  >
                    {previewOrder.parent.code}
                  </Link>
                </p>
              )}
              {previewOrder.addOns.length > 0 && (
                <ul className="divide-y">
                  {previewOrder.addOns.map((a) => (
                    <li key={a.id} className="flex items-center justify-between gap-2 py-2 first:pt-0 last:pb-0">
                      <Link
                        href={`/pedagang/pesanan/${a.id}`}
                        className="font-bold text-primary-strong underline-offset-4 hover:underline"
                      >
                        Tambahan {a.code} ({ORDER_STATUS_LABELS[a.status]})
                      </Link>
                      <span className="font-extrabold tabular-nums">{formatRupiah(a.total)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}

          <section className="rounded-2xl border bg-surface p-4">
            <h3 className="mb-3 text-sm font-bold text-foreground">
              Daftar barang ({previewOrder.items.length})
            </h3>
            <ul className="divide-y">
              {previewOrder.items.map((item) => (
                <li key={item.id} className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                  <div className="min-w-0">
                    <p className="font-bold">{item.productName}</p>
                    <p className="text-xs text-muted-foreground tabular-nums">
                      {formatQuantity(item.finalQuantity ?? item.requestedQuantity, item.unit)}
                    </p>
                  </div>
                  <span className="text-sm font-extrabold tabular-nums">
                    {formatRupiah(item.finalSubtotal ?? item.estimatedSubtotal)}
                  </span>
                </li>
              ))}
            </ul>
            <div className="mt-3 flex items-center justify-between border-t pt-3">
              <span className="text-sm font-semibold text-muted-foreground">Total</span>
              <span className="text-lg font-extrabold tabular-nums text-foreground">
                {formatRupiah(previewOrder.finalTotal ?? previewOrder.estimatedTotal)}
              </span>
            </div>
          </section>
        </div>
      )}
    </PreviewDrawer>
  );
}
