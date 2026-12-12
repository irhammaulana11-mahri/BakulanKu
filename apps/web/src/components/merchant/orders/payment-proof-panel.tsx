'use client';

import { formatRupiah } from '@bakulanku/shared';
import { Check, ExternalLink, MessageCircle, X } from 'lucide-react';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { TextAreaField } from '@/components/ui/text-area-field';
import { api } from '@/lib/api';
import type { Order } from '@/lib/orders/board';

const STATUS_LABELS = { menunggu: 'Perlu dicek', diterima: 'Diterima', ditolak: 'Belum masuk' } as const;

/**
 * An order paid up front: the proof the buyer sent, and the store's answer. "Pembayaran masuk" books the money and starts the
 * preparing; "Belum masuk" tells the buyer to send proof again (the store can also write to the buyer by WhatsApp).
 */
export function PaymentProofPanel({ order, storeId, canAnswer, sending, onSend }: {
  order: Order;
  storeId: string;
  canAnswer: boolean;
  sending: boolean;
  onSend: (work: () => Promise<Order>, done: (result: Order) => string) => void;
}) {
  const [channel, setChannel] = useState<'transfer' | 'qris_di_lapak'>('transfer');
  const [refusing, setRefusing] = useState(false);
  const [reason, setReason] = useState('Uang belum masuk di rekening atau QRIS saya.');
  const params = { storeId, orderId: order.id };
  const waiting = order.proofs.some((p) => p.status === 'menunggu');
  const phone = order.buyerPhone.replace(/\D/g, '');

  return (
    <section className="space-y-3 rounded-2xl border bg-card p-5 shadow-card" aria-label="Bukti bayar">
      <div className="flex items-center justify-between gap-2 border-b pb-3">
        <h2 className="text-base font-extrabold">Bayar di muka · {formatRupiah(order.finalTotal ?? order.estimatedTotal)}</h2>
        {waiting && <Badge tone="outline">Perlu dicek</Badge>}
      </div>
      {order.proofs.length === 0 ? (
        <p className="text-sm text-muted-foreground">Pembeli belum mengirim bukti bayar. Pesanan disiapkan setelah uangnya masuk.</p>
      ) : (
        <ul className="space-y-1.5 text-sm">
          {order.proofs.map((proof, index) => (
            <li key={proof.id} className="flex items-center justify-between gap-2">
              <a
                href={`/api/v1/merchant/stores/${storeId}/orders/${order.id}/proof/${proof.id}`}
                target="_blank" rel="noopener noreferrer"
                className="inline-flex min-h-12 items-center gap-1.5 font-semibold text-primary-strong underline"
              >
                Lihat bukti {index + 1} <ExternalLink aria-hidden className="size-3.5" />
              </a>
              <span className="text-xs text-muted-foreground">
                {STATUS_LABELS[proof.status]}{proof.refusalReason ? `: ${proof.refusalReason}` : ''}
              </span>
            </li>
          ))}
        </ul>
      )}

      {canAnswer && waiting && !refusing && (
        <div className="space-y-3 border-t pt-3">
          <fieldset className="flex gap-2" aria-label="Uang masuk lewat">
            {([['transfer', 'Transfer'], ['qris_di_lapak', 'QRIS']] as const).map(([value, label]) => (
              <label key={value} className="relative flex min-h-14 flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl border px-3 text-sm font-semibold has-[:checked]:border-primary has-[:checked]:bg-primary-soft has-[:focus-visible]:outline-2">
                <input type="radio" name="channel" className="absolute inset-0 size-full cursor-pointer opacity-0" checked={channel === value} onChange={() => setChannel(value)} />
                {label}
              </label>
            ))}
          </fieldset>
          <Button
            type="button" loading={sending} className="w-full gap-1.5"
            onClick={() => onSend(() => api.request('acceptPayment', { params, body: { channel } }), () => 'Pembayaran dicatat. Pesanan siap disiapkan.')}
          >
            <Check aria-hidden className="size-4" /> Pembayaran masuk
          </Button>
          <Button type="button" variant="outline" disabled={sending} className="w-full gap-1.5" onClick={() => setRefusing(true)}>
            <X aria-hidden className="size-4" /> Belum masuk
          </Button>
        </div>
      )}
      {canAnswer && waiting && refusing && (
        <div className="space-y-3 border-t pt-3">
          <TextAreaField label="Catatan untuk pembeli" hint="Pembeli menerimanya lewat WhatsApp dan boleh mengirim bukti lagi." value={reason} onChange={(e) => setReason(e.target.value)} />
          <Button
            type="button" loading={sending} disabled={reason.trim().length < 3} className="w-full"
            onClick={() => onSend(() => api.request('refusePayment', { params, body: { reason: reason.trim() } }), () => 'Pembeli sudah dikabari dan boleh mengirim bukti lagi.')}
          >
            Kirim ke pembeli
          </Button>
          <Button type="button" variant="ghost" disabled={sending} className="w-full" onClick={() => setRefusing(false)}>Kembali</Button>
        </div>
      )}
      <a
        href={`https://wa.me/${phone}`} target="_blank" rel="noopener noreferrer"
        className="inline-flex min-h-12 w-full items-center justify-center gap-1.5 rounded-xl border text-sm font-semibold"
      >
        <MessageCircle aria-hidden className="size-4" /> Chat pembeli
      </a>
    </section>
  );
}
