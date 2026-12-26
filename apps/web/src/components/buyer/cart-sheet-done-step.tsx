'use client';

import { formatRupiah } from '@bakulanku/shared';
import { CircleCheck, MessageCircle } from 'lucide-react';
import type { ResponseOf } from '@/lib/api';
import type { PublicStore } from '@/lib/buyer/catalog';
import type { wordsFor } from '@/lib/terms';

/** The last step: the order is sent, what happens next, and its code and total. */
export function CartSheetDoneStep({ createdOrder, store, say }: {
  createdOrder: ResponseOf<'createOrder'>;
  store: PublicStore;
  say: ReturnType<typeof wordsFor>;
}) {
  return (
    <div className="space-y-4">
      <div className="flex items-start gap-3 rounded-2xl border border-success/25 bg-success-soft/70 p-4">
        <CircleCheck aria-hidden className="mt-0.5 size-5 shrink-0 text-success-strong" />
        <div>
          <p className="text-sm font-extrabold text-success-strong">
            Pesanan {createdOrder.order.code} berhasil dikirim
          </p>
          <p className="mt-0.5 text-xs leading-relaxed text-foreground/85">
            {!createdOrder.order.phoneConfirmed
              ? 'Satu langkah lagi sebelum pesanan diproses pedagang.'
              : createdOrder.order.status === 'menunggu_bayar'
              ? 'Pesanan diterima. Bayar lewat QRIS atau transfer ke pedagang, lalu kirim bukti bayar di halaman pesanan (link dikirim ke WhatsApp Anda).'
              : createdOrder.order.status === 'bayar_saat_ambil'
                ? say('Pesanan langsung diterima. Pedagang akan segera menyiapkan barang Anda.')
                : createdOrder.order.paymentMethod === 'qris'
                  ? 'Pesanan masuk ke pedagang untuk dicek harga akhirnya. Setelah itu Anda bayar dan kirim bukti bayar di halaman pesanan.'
                  : 'Pesanan masuk ke pedagang untuk dicek ketersediaan dan harga akhirnya.'}
          </p>
        </div>
      </div>

      {!createdOrder.order.phoneConfirmed && (
        <div className="flex items-start gap-3 rounded-2xl border border-primary/35 bg-primary-soft/60 p-4">
          <MessageCircle aria-hidden className="mt-0.5 size-5 shrink-0 text-primary-strong" />
          <div className="text-xs leading-relaxed text-foreground">
            <p className="text-sm font-extrabold text-primary-strong">Satu langkah lagi: konfirmasi nomor Anda</p>
            <p className="mt-1">
              Buka WhatsApp Anda, lalu buka link pesanan dan tekan <strong>&quot;Ya, ini pesanan saya&quot;</strong>. Tanpa itu pesanan batal sendiri dalam 60 menit.
            </p>
          </div>
        </div>
      )}

      <dl className="divide-y rounded-2xl border bg-card px-4">
        <div className="flex items-center justify-between gap-3 py-3">
          <dt className="text-sm text-muted-foreground">Kode pesanan</dt>
          <dd className="text-sm font-extrabold tabular-nums">{createdOrder.order.code}</dd>
        </div>
        <div className="flex items-center justify-between gap-3 py-3">
          <dt className="text-sm text-muted-foreground">Toko</dt>
          <dd className="text-sm font-bold">{store.name}</dd>
        </div>
        <div className="flex items-center justify-between gap-3 py-3">
          <dt className="text-sm text-muted-foreground">Pembayaran</dt>
          <dd className="text-sm font-semibold">
            {createdOrder.order.paymentMethod === 'qris' ? 'Bayar di muka (QRIS atau transfer)' : 'Bayar saat ambil (Tunai / QRIS)'}
          </dd>
        </div>
        <div className="flex items-center justify-between gap-3 py-3">
          <dt className="text-sm font-semibold text-foreground">
            {createdOrder.order.finalTotal !== null ? 'Total final' : 'Perkiraan total'}
          </dt>
          <dd className="text-lg font-extrabold tabular-nums text-primary-strong">
            {formatRupiah(createdOrder.order.finalTotal ?? createdOrder.order.estimatedTotal)}
          </dd>
        </div>
      </dl>

      <p className="rounded-xl bg-surface/70 px-3.5 py-2.5 text-xs leading-relaxed text-muted-foreground">
        Kabar selanjutnya dan kode ambil akan dikirim ke nomor WhatsApp yang Anda daftarkan.
      </p>
    </div>
  );
}
