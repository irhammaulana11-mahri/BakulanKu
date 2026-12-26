'use client';

import { formatRupiah, ORDER_STATUS_LABELS } from '@bakulanku/shared';
import { ChevronRight, Clock, MapPin, MessageCircle, RefreshCw, ShoppingBag, User } from 'lucide-react';
import Link from 'next/link';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { deliveryMapUrl, sourceLabel, type Order } from '@/lib/orders/board';
import { BlockNumberButton } from './block-number-button';
import { pickupText } from './order-progress';

/** The last WhatsApp message to the buyer did not go out: offer to send it again. */
export function MessageFailedCard({ sending, onResend }: { sending: boolean; onResend: () => void }) {
  return (
    <section aria-label="Pesan belum terkirim" className="space-y-3.5 rounded-2xl border border-destructive/40 bg-surface p-5 shadow-card">
      <div className="flex items-start gap-3">
        <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-surface text-destructive">
          <MessageCircle className="size-5" />
        </span>
        <div className="min-w-0">
          <h2 className="text-base font-extrabold text-foreground">Pesan belum sampai ke pembeli</h2>
          <p className="mt-1 text-sm leading-relaxed text-foreground/85">
            WhatsApp sempat terputus, jadi pesan terakhir untuk pembeli belum terkirim. Kirim ulang, atau hubungi pembeli langsung.
          </p>
        </div>
      </div>
      <Button
        type="button" variant="outline" loading={sending} className="w-full gap-2"
        onClick={onResend}
      >
        <RefreshCw aria-hidden className="size-4" />
        Kirim ulang pesan
      </Button>
    </section>
  );
}

/** The buyer has not yet tapped the confirm button in WhatsApp, so the order cannot be accepted. */
export function WaitingBuyerCard({ canBlockNumber, storeId, phone }: { canBlockNumber: boolean; storeId: string; phone: string }) {
  return (
    <section
      aria-label="Nomor belum dikonfirmasi"
      className="space-y-3.5 rounded-2xl border border-primary/40 bg-primary-soft/35 p-5 shadow-card"
    >
      <div className="flex items-start gap-3">
        <span
          aria-hidden
          className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary-strong"
        >
          <Clock className="size-5" />
        </span>
        <div className="min-w-0">
          <h2 className="text-base font-extrabold text-foreground">Menunggu pembeli</h2>
          <p className="mt-1 text-sm leading-relaxed text-foreground/85">
            Pembeli belum menekan &quot;Ya, ini pesanan saya&quot; di WhatsApp-nya. Pesanan belum bisa diterima, dan batal sendiri bila sampai satu jam tidak dikonfirmasi.
          </p>
        </div>
      </div>
      {canBlockNumber && <BlockNumberButton storeId={storeId} phone={phone} />}
    </section>
  );
}

/** The order this one adds to, and the orders added to it. */
export function AddOnOrdersCard({ order }: { order: Order }) {
  return (
    <section aria-label="Tambahan pesanan" className="space-y-3.5 rounded-2xl border bg-card p-5 shadow-card">
      <div className="flex items-center gap-2 border-b pb-3">
        <ShoppingBag aria-hidden className="size-4 text-primary-strong" />
        <h2 className="text-base font-extrabold">Pesanan Tambahan</h2>
      </div>

      {order.parent && (
        <div className="space-y-2 rounded-xl bg-surface/80 p-3.5 text-sm">
          <p className="leading-relaxed text-foreground">
            Tambahan untuk <strong className="font-extrabold">{order.parent.code}</strong>
          </p>
          <Button asChild variant="outline" className="w-full justify-between">
            <Link href={`/pedagang/pesanan/${order.parent.id}`}>
              <span>Buka pesanan {order.parent.code}</span>
              <ChevronRight aria-hidden className="size-4" />
            </Link>
          </Button>
        </div>
      )}

      {order.addOns.length > 0 && (
        <ul className="divide-y rounded-xl border bg-surface/50">
          {order.addOns.map((a) => (
            <li key={a.id}>
              <Link
                href={`/pedagang/pesanan/${a.id}`}
                className="flex min-h-12 items-center justify-between gap-3 px-3.5 py-2.5 transition-colors hover:bg-surface focus-visible:outline-2 focus-visible:outline-ring"
              >
                <div className="min-w-0">
                  <p className="text-sm font-bold text-foreground">Tambahan {a.code}</p>
                  <Badge
                    tone={a.status === 'siap_diambil' || a.status === 'selesai' ? 'success' : a.status === 'dibatalkan' || a.status === 'konfirmasi_harga' || a.status === 'menunggu_bayar' ? 'warning' : 'neutral'}
                    className="mt-1"
                  >
                    {ORDER_STATUS_LABELS[a.status]}
                  </Badge>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <span className="text-sm font-extrabold tabular-nums text-foreground">
                    {formatRupiah(a.total)}
                  </span>
                  <ChevronRight aria-hidden className="size-4 text-muted-foreground" />
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Who bought, how it is picked up or delivered, the buyer's note, and the block-number button. */
export function BuyerInfoCard({ order, storeId, showBlockNumber }: { order: Order; storeId: string; showBlockNumber: boolean }) {
  const isDelivery = order.delivery.method === 'kirim';
  return (
    <section aria-labelledby="info-pembeli" className="space-y-3 rounded-2xl border bg-card p-5 shadow-card">
      <div className="flex items-center gap-2 border-b pb-3">
        <User aria-hidden className="size-4 text-primary-strong" />
        <h2 id="info-pembeli" className="text-base font-extrabold">
          {isDelivery ? 'Pembeli & Pengiriman' : 'Pembeli & Pengambilan'}
        </h2>
      </div>
      <dl className="divide-y text-sm">
        <div className="flex items-center justify-between gap-3 py-2 first:pt-0">
          <dt className="text-muted-foreground">Kanal pesanan</dt>
          <dd className="font-semibold">{sourceLabel(order.source)}</dd>
        </div>
        <div className="flex items-center justify-between gap-3 py-2 last:pb-0">
          <dt className="text-muted-foreground">{isDelivery ? 'Jadwal kirim' : 'Jadwal ambil'}</dt>
          <dd className="font-semibold capitalize">{pickupText(order)}</dd>
        </div>
        {isDelivery && (
          <>
            <div className="py-2">
              <dt className="text-xs font-semibold text-muted-foreground">Alamat kirim</dt>
              <dd className="mt-0.5 text-sm text-foreground">{order.delivery.address || '-'}</dd>
              {deliveryMapUrl(order) && (
                <dd className="mt-1">
                  <a
                    href={deliveryMapUrl(order)!}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-12 items-center gap-1.5 text-sm font-bold text-primary-strong underline-offset-2 hover:underline"
                  >
                    <MapPin aria-hidden className="size-4" />
                    Buka di peta
                  </a>
                </dd>
              )}
            </div>
            {order.delivery.distanceKm !== null && (
              <div className="flex items-center justify-between gap-3 py-2">
                <dt className="text-muted-foreground">Jarak</dt>
                <dd className="font-semibold tabular-nums">{order.delivery.distanceKm} km</dd>
              </div>
            )}
            <div className="flex items-center justify-between gap-3 py-2 last:pb-0">
              <dt className="text-muted-foreground">Ongkir</dt>
              <dd className="font-semibold tabular-nums">
                {order.delivery.fee === 0 ? 'Gratis' : formatRupiah(order.delivery.fee)}
              </dd>
            </div>
          </>
        )}
      </dl>
      {order.note && (
        <div className="rounded-xl bg-surface/80 p-3 text-xs leading-relaxed text-foreground">
          <span className="font-bold text-muted-foreground">Catatan pembeli: </span>
          “{order.note}”
        </div>
      )}
      {showBlockNumber && (
        <div className="border-t pt-3">
          <BlockNumberButton storeId={storeId} phone={order.buyerPhone} />
        </div>
      )}
    </section>
  );
}
