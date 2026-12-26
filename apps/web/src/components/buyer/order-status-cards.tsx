'use client';

import { ORDER_STATUS_LABELS, formatRupiah } from '@bakulanku/shared';
import { Clock, KeyRound, MapPin, Plus, Search, ShoppingBag, Store } from 'lucide-react';
import Link from 'next/link';
import { QrCode } from '@/components/qr-code';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { formatOrderDateTime, type BuyerOrder } from '@/lib/buyer/order-status';
import { statusTone } from './order-status-parts';

/** The code the buyer says when the order is picked up or handed over. */
export function PickupCodeCard({ code, isDelivery }: { code: string; isDelivery: boolean }) {
  return (
    <section className="rounded-2xl border border-success/40 bg-success-soft/50 p-5 text-center shadow-card">
      <div className="flex flex-col items-center gap-2">
        <span className="inline-flex size-10 items-center justify-center rounded-xl bg-success text-success-foreground">
          <KeyRound aria-hidden className="size-5" />
        </span>
        <p className="text-xs font-bold uppercase tracking-wider text-success-strong">
          {isDelivery ? 'Kode terima pesanan' : 'Kode ambil pesanan'}
        </p>
        <p className="text-4xl font-extrabold tracking-widest tabular-nums text-foreground">
          {code}
        </p>
        <p className="text-xs leading-relaxed text-muted-foreground">
          {isDelivery
            ? 'Sebutkan kode ini ke kurir saat pesanan tiba.'
            : 'Sebutkan kode ini ke pedagang saat mengambil pesanan di lapak.'}
        </p>
      </div>
    </section>
  );
}

/** The order this one was added to, or the orders added to it, and the way to add more. */
export function AddOnsCard({ order, orderToken }: { order: BuyerOrder; orderToken: string | undefined }) {
  return (
    <section aria-label="Tambahan pesanan" className="space-y-3.5 rounded-2xl border bg-card p-5 shadow-card">
      <div className="flex items-center gap-2 border-b pb-3">
        <ShoppingBag aria-hidden className="size-4 text-primary-strong" />
        <h2 className="text-base font-extrabold">Tambahan pesanan</h2>
      </div>

      {order.parent && (
        <p className="rounded-xl bg-surface/80 p-3 text-sm leading-relaxed text-foreground">
          Ini tambahan untuk pesanan <strong className="font-extrabold">{order.parent.code}</strong>. Ambil bersama pesanan itu.
        </p>
      )}

      {order.addOns.length > 0 && (
        <ul className="divide-y rounded-xl border bg-surface/50 px-3.5">
          {order.addOns.map((a) => (
            <li key={a.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
              <div className="min-w-0">
                <p className="font-bold text-foreground">Tambahan {a.code}</p>
                <Badge tone={statusTone(a.status)} className="mt-1">
                  {ORDER_STATUS_LABELS[a.status]}
                </Badge>
              </div>
              <span className="shrink-0 font-extrabold tabular-nums text-foreground">
                {formatRupiah(a.total)}
              </span>
            </li>
          ))}
        </ul>
      )}

      {order.canAddOn && (() => {
        const lockedByPaymentProof = order.proofs.some((p) => p.status === 'menunggu' || p.status === 'diterima');
        return (
          <div className="space-y-2">
            {lockedByPaymentProof ? (
              <Button type="button" variant="outline" disabled className="w-full gap-2">
                <Plus aria-hidden className="size-4" />
                Tambah barang
              </Button>
            ) : (
              <Button asChild variant="outline" className="w-full gap-2">
                <a href={`/${order.storeSlug}?tambah=${order.id}&kode=${order.code}#t=${orderToken ?? ''}`}>
                  <Plus aria-hidden className="size-4" />
                  Tambah barang
                </a>
              </Button>
            )}
            <p className="text-center text-xs text-muted-foreground">
              {lockedByPaymentProof
                ? 'Tambahan pesanan tidak tersedia setelah bukti pembayaran dikirim.'
                : 'Lupa barang lain? Tambahkan ke pesanan ini tanpa isi data ulang.'}
            </p>
          </div>
        );
      })()}
    </section>
  );
}

/** Where the order goes, how far, and the delivery fee. */
export function DeliveryCard({ order }: { order: BuyerOrder }) {
  return (
    <section aria-label="Informasi pengiriman" className="space-y-3 rounded-2xl border bg-card p-5 shadow-card">
      <div className="flex items-center gap-2 border-b pb-3">
        <MapPin aria-hidden className="size-4 text-primary-strong" />
        <h2 className="text-base font-extrabold">Pengiriman ke lokasi</h2>
      </div>
      <dl className="divide-y text-sm">
        <div className="py-2.5 first:pt-0">
          <dt className="text-xs font-semibold text-muted-foreground">Alamat kirim</dt>
          <dd className="mt-0.5 text-sm text-foreground">{order.delivery.address || '-'}</dd>
        </div>
        {order.delivery.distanceKm !== null && (
          <div className="flex items-center justify-between gap-3 py-2.5">
            <dt className="text-muted-foreground">Jarak</dt>
            <dd className="font-semibold tabular-nums">{order.delivery.distanceKm} km</dd>
          </div>
        )}
        <div className="flex items-center justify-between gap-3 py-2.5 last:pb-0">
          <dt className="text-muted-foreground">Ongkir</dt>
          <dd className="font-semibold tabular-nums">
            {order.delivery.fee === 0 ? 'Gratis' : formatRupiah(order.delivery.fee)}
          </dd>
        </div>
      </dl>
    </section>
  );
}

/** The total, the fee, when it is picked up or sent, and the buyer's note. */
export function PaymentSummaryCard({ order, isDelivery, pendingSubstitutions, shownTotal }: {
  order: BuyerOrder;
  isDelivery: boolean;
  pendingSubstitutions: number;
  shownTotal: number;
}) {
  return (
    <section className="space-y-3 rounded-2xl border bg-card p-5 shadow-card">
      <div className="flex items-center justify-between gap-2 border-b pb-3">
        <h2 className="text-base font-extrabold">Ringkasan Pembayaran</h2>
        <Badge tone="neutral">
          {order.paymentMethod === 'qris'
            ? 'Bayar di muka'
            : isDelivery
              ? 'Bayar saat sampai'
              : 'Bayar saat ambil'}
        </Badge>
      </div>

      <dl className="divide-y text-sm">
        <div className="flex items-center justify-between gap-3 py-2.5 first:pt-0">
          <dt className="text-muted-foreground">
            {order.status === 'dibatalkan'
              ? 'Total pesanan (dibatalkan)'
              : order.finalTotal === null
              ? 'Perkiraan total'
              : pendingSubstitutions > 0 && order.status === 'konfirmasi_harga'
                ? 'Total bila setuju ganti'
                : 'Total final'}
          </dt>
          <dd className="text-xl font-extrabold tabular-nums text-primary-strong">
            {formatRupiah(shownTotal)}
          </dd>
        </div>
        {isDelivery && (
          <div className="flex items-center justify-between gap-3 py-2.5">
            <dt className="text-muted-foreground">Ongkir</dt>
            <dd className="font-semibold tabular-nums">
              {order.delivery.fee === 0 ? 'Gratis' : formatRupiah(order.delivery.fee)}
            </dd>
          </div>
        )}
        <div className="flex items-center justify-between gap-3 py-2.5">
          <dt className="inline-flex items-center gap-1.5 text-muted-foreground">
            <Clock aria-hidden className="size-4 shrink-0" />
            {isDelivery ? 'Kirim' : 'Ambil'}
          </dt>
          <dd className="text-right font-semibold">
            {order.pickupAt ? formatOrderDateTime(order.pickupAt) : 'Secepatnya'}
          </dd>
        </div>
        {order.note && (
          <div className="py-2.5 last:pb-0">
            <dt className="text-xs font-semibold text-muted-foreground">Catatan Anda</dt>
            <dd className="mt-0.5 text-sm text-foreground">{order.note}</dd>
          </div>
        )}
      </dl>
    </section>
  );
}

/** The merchant's own QRIS, with the amount to type. */
export function QrisCard({ order, isDelivery, shownTotal }: { order: BuyerOrder; isDelivery: boolean; shownTotal: number }) {
  if (!order.qris) return null;
  return (
    <section className="space-y-3 rounded-2xl border bg-card p-5 shadow-card">
      <h2 className="border-b pb-3 text-base font-extrabold">QRIS Toko</h2>
      <div className="flex flex-col items-center gap-2 pt-1">
        <div className="rounded-xl border border-border bg-white p-3">
          <QrCode value={order.qris.payload} label={`QRIS ${order.qris.merchantName}`} />
        </div>
        <p className="text-sm font-bold">{order.qris.merchantName}</p>
      </div>
      <p className="text-xs leading-relaxed text-muted-foreground">
        Pindai dengan aplikasi bank atau e-wallet, lalu ketik nominal {formatRupiah(shownTotal)}. Ini QRIS milik pedagang, uang masuk langsung ke pedagang dan {order.status === 'menunggu_bayar' ? 'dicek pedagang setelah Anda mengirim bukti bayar' : isDelivery ? 'dikonfirmasi saat pesanan tiba' : 'dikonfirmasi saat ambil pesanan'}.
      </p>
    </section>
  );
}

/** Shown when the order is over: a way back to the store or to other stores. */
export function ShopAgainCard({ order }: { order: BuyerOrder }) {
  return (
    <section className="space-y-3 rounded-2xl border bg-card p-5 shadow-card">
      <h2 className="text-base font-extrabold">Mau belanja lagi?</h2>
      <p className="text-xs leading-relaxed text-muted-foreground sm:text-sm">
        Pesan kembali dari {order.storeName} atau jelajahi lapak lainnya di BakulanKu.
      </p>
      <div className="grid grid-cols-1 gap-2.5 pt-1 sm:grid-cols-2 lg:grid-cols-1">
        <Button asChild className="w-full gap-2">
          <Link href={`/${order.storeSlug}`}>
            <Store aria-hidden className="size-4" />
            Belanja lagi di {order.storeName}
          </Link>
        </Button>
        <Button asChild variant="outline" className="w-full gap-2 border border-border bg-card text-foreground hover:bg-surface">
          <Link href="/cari">
            <Search aria-hidden className="size-4 text-primary-strong" />
            Cari toko lain
          </Link>
        </Button>
      </div>
    </section>
  );
}
