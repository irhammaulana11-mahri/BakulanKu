'use client';

import { formatRupiah } from '@bakulanku/shared';
import { Check, CreditCard, ExternalLink, Eye, FileText, X } from 'lucide-react';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { PreviewDrawer } from '@/components/ui/preview-drawer';
import { TextAreaField } from '@/components/ui/text-area-field';
import { api } from '@/lib/api';
import type { Order } from '@/lib/orders/board';
import { cn } from '@/lib/utils';

const STATUS_LABELS = { menunggu: 'Perlu dicek', diterima: 'Diterima', ditolak: 'Belum masuk' } as const;
const STATUS_TONES = { menunggu: 'warning', diterima: 'success', ditolak: 'neutral' } as const;

const REFUSAL_PRESETS = [
  'Uang belum masuk di rekening atau QRIS saya.',
  'Nominal transfer belum sesuai total pesanan.',
  'Foto bukti bayar kurang jelas.',
];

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
  const [reason, setReason] = useState(REFUSAL_PRESETS[0]!);
  const [previewIndex, setPreviewIndex] = useState<number | null>(null);
  const [imgFailed, setImgFailed] = useState(false);

  const params = { storeId, orderId: order.id };
  const waiting = order.proofs.some((p) => p.status === 'menunggu');
  const proofHref = (proofId: string) => `/api/v1/merchant/stores/${storeId}/orders/${order.id}/proof/${proofId}`;
  const activeProof = previewIndex !== null ? order.proofs[previewIndex] : undefined;

  return (
    <>
      <section className="space-y-4 rounded-2xl border bg-card p-5 shadow-card" aria-label="Bukti bayar">
        <div className="flex items-start justify-between gap-2 border-b pb-3">
          <div className="flex items-center gap-2">
            <CreditCard aria-hidden className="size-4 text-primary-strong" />
            <div>
              <h2 className="text-base font-extrabold leading-snug">Pembayaran di Muka</h2>
              <p className="text-sm font-extrabold tabular-nums text-primary-strong">
                {formatRupiah(order.finalTotal ?? order.estimatedTotal)}
              </p>
            </div>
          </div>
          {waiting && <Badge tone="warning">Perlu dicek</Badge>}
        </div>

        {order.proofs.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border bg-surface/50 p-3.5 text-xs leading-relaxed text-muted-foreground">
            Pembeli belum mengirim bukti bayar. Pesanan disiapkan setelah uangnya masuk.
          </p>
        ) : (
          <ul className="divide-y rounded-xl border border-border bg-surface/40 text-sm">
            {order.proofs.map((proof, index) => (
              <li key={proof.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-foreground">Bukti {index + 1}</span>
                    <Badge tone={STATUS_TONES[proof.status]}>{STATUS_LABELS[proof.status]}</Badge>
                  </div>
                  {proof.refusalReason && (
                    <p className="text-xs text-muted-foreground">{proof.refusalReason}</p>
                  )}
                </div>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setImgFailed(false);
                    setPreviewIndex(index);
                  }}
                  className="gap-1.5 border border-border bg-card text-xs text-foreground hover:bg-surface"
                >
                  <Eye aria-hidden className="size-3.5 text-primary-strong" />
                  Lihat bukti
                </Button>
              </li>
            ))}
          </ul>
        )}

        {canAnswer && waiting && !refusing && (
          <div className="space-y-3 border-t pt-3">
            <div className="space-y-1.5">
              <p className="text-xs font-bold text-muted-foreground">Uang masuk lewat</p>
              <div className="grid grid-cols-2 rounded-xl border border-border bg-surface/60 p-1" role="radiogroup" aria-label="Uang masuk lewat">
                {([['transfer', 'Transfer'], ['qris_di_lapak', 'QRIS']] as const).map(([value, label]) => {
                  const selected = channel === value;
                  return (
                    <button
                      key={value}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => setChannel(value)}
                      className={cn(
                        'min-h-12 min-w-12 cursor-pointer rounded-lg text-sm font-bold transition-colors',
                        selected ? 'bg-card text-primary-strong shadow-xs' : 'text-muted-foreground hover:text-foreground',
                      )}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <Button
                type="button"
                variant="outline"
                disabled={sending}
                className="w-full gap-1.5 border border-border bg-card text-foreground hover:bg-surface"
                onClick={() => setRefusing(true)}
              >
                <X aria-hidden className="size-4" /> Belum masuk
              </Button>
              <Button
                type="button"
                loading={sending}
                className="w-full gap-1.5"
                onClick={() => onSend(() => api.request('acceptPayment', { params, body: { channel } }), () => 'Pembayaran dicatat. Pesanan siap disiapkan.')}
              >
                <Check aria-hidden className="size-4" /> Pembayaran masuk
              </Button>
            </div>
          </div>
        )}

        {canAnswer && waiting && refusing && (
          <div className="space-y-3 border-t pt-3">
            <div className="flex flex-wrap gap-1.5">
              {REFUSAL_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setReason(preset)}
                  className="min-h-9 cursor-pointer rounded-lg border border-border bg-surface/60 px-2.5 py-1 text-left text-xs font-semibold text-foreground hover:bg-surface"
                >
                  {preset}
                </button>
              ))}
            </div>
            <TextAreaField
              label="Catatan untuk pembeli"
              hint="Pembeli menerimanya lewat WhatsApp dan boleh mengirim bukti lagi."
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
            <div className="grid grid-cols-2 gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={sending}
                className="border border-border bg-card text-foreground hover:bg-surface"
                onClick={() => setRefusing(false)}
              >
                Kembali
              </Button>
              <Button
                type="button"
                loading={sending}
                disabled={reason.trim().length < 3}
                onClick={() => onSend(() => api.request('refusePayment', { params, body: { reason: reason.trim() } }), () => 'Pembeli sudah dikabari dan boleh mengirim bukti lagi.')}
              >
                Kirim ke pembeli
              </Button>
            </div>
          </div>
        )}
      </section>

      <PreviewDrawer
        open={activeProof !== undefined}
        onOpenChange={(open) => !open && setPreviewIndex(null)}
        title={previewIndex !== null ? `Bukti Pembayaran ${previewIndex + 1}` : 'Bukti Pembayaran'}
        subtitle={`Pesanan #${order.number} · ${formatRupiah(order.finalTotal ?? order.estimatedTotal)}`}
        footer={activeProof ? (
          <div className="flex w-full flex-col gap-2 sm:flex-row sm:justify-between">
            <Button asChild variant="outline" className="w-full border border-border bg-card text-foreground hover:bg-surface sm:w-auto">
              <a href={proofHref(activeProof.id)} target="_blank" rel="noopener noreferrer">
                <ExternalLink aria-hidden className="size-4" />
                Buka ukuran penuh
              </a>
            </Button>
            <Button
              type="button"
              className="w-full sm:w-auto"
              onClick={() => setPreviewIndex(null)}
            >
              Tutup
            </Button>
          </div>
        ) : undefined}
      >
        {activeProof && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-muted-foreground">Status bukti</span>
              <Badge tone={STATUS_TONES[activeProof.status]}>{STATUS_LABELS[activeProof.status]}</Badge>
            </div>
            <div className="overflow-hidden rounded-2xl border bg-surface/50 p-2">
              {imgFailed ? (
                <div className="flex flex-col items-center gap-3 p-6 text-center">
                  <FileText className="size-10 text-primary-strong" aria-hidden="true" />
                  <p className="text-sm font-bold text-foreground">Berkas bukti pembayaran</p>
                  <p className="text-xs text-muted-foreground">Pratinjau tidak tersedia di sini. Silakan buka ukuran penuh.</p>
                </div>
              ) : (
                // eslint-disable-next-line @next/next/no-img-element -- authenticated merchant proof endpoint
                <img
                  src={proofHref(activeProof.id)}
                  alt={`Bukti bayar pesanan #${order.number}`}
                  onError={() => setImgFailed(true)}
                  className="max-h-[60vh] w-full rounded-xl object-contain"
                />
              )}
            </div>
          </div>
        )}
      </PreviewDrawer>
    </>
  );
}
