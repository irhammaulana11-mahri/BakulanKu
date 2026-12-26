'use client';

import { formatRupiah, ORDER_STATUS_LABELS } from '@bakulanku/shared';
import { Check, CheckCircle2, Clock, Package, ShoppingBag, Store, XCircle } from 'lucide-react';
import { sourceLabel, type Order } from '@/lib/orders/board';
import { useSay } from '../merchant-store';

export const PAYMENT_LABELS: Record<Order['paymentMethod'], string> = {
  bayar_saat_ambil: 'Bayar saat ambil',
  qris: 'QRIS',
};
const historyTime = new Intl.DateTimeFormat('id-ID', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

function stepContext(order: Order, status: Order['status'], say: (text: string) => string): string | null {
  if (status === 'baru') {
    return say(`Masuk via ${sourceLabel(order.source)} · ${order.items.length} barang · Perkiraan ${formatRupiah(order.estimatedTotal)}`);
  }
  if (status === 'konfirmasi_harga') {
    return say('Menunggu persetujuan perubahan atau pengganti barang dari pembeli.');
  }
  if (status === 'bayar_saat_ambil' || status === 'menunggu_bayar') {
    const total = order.finalTotal ?? order.estimatedTotal;
    return `${PAYMENT_LABELS[order.paymentMethod]} · Total ${formatRupiah(total)}`;
  }
  if (status === 'disiapkan') {
    return `Jadwal ambil: ${pickupText(order)}`;
  }
  if (status === 'siap_diambil') {
    return order.delivery.method === 'kirim'
      ? 'Pesanan siap diantar ke alamat pembeli.'
      : 'Pesanan siap diserahkan kepada pembeli di lapak.';
  }
  if (status === 'selesai') {
    return `Transaksi selesai · Total ${formatRupiah(order.finalTotal ?? order.estimatedTotal)}`;
  }
  if (status === 'dibatalkan') {
    return 'Pesanan dibatalkan dan stok dikembalikan.';
  }
  return null;
}

export function OrderProgressStepper({ order }: { order: Order }) {
  const say = useSay();
  if (order.status === 'dibatalkan') {
    const cancelDetail = stepContext(order, 'dibatalkan', say);
    return (
      <section aria-label="Status pesanan dibatalkan" className="flex items-start gap-3 rounded-2xl border border-destructive/30 bg-surface px-5 py-4 shadow-card">
        <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-full bg-card text-destructive">
          <XCircle className="size-5" />
        </span>
        <div className="min-w-0">
          <p className="text-sm font-extrabold text-foreground">Pesanan dibatalkan</p>
          {cancelDetail && <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{cancelDetail}</p>}
        </div>
      </section>
    );
  }

  const stageIndex = (() => {
    if (order.status === 'selesai') return 3;
    if (order.status === 'siap_diambil') return 2;
    if (order.status === 'disiapkan' || order.status === 'bayar_saat_ambil' || order.status === 'menunggu_bayar') return 1;
    return 0;
  })();

  const isDelivery = order.delivery.method === 'kirim';
  const stages = [
    { label: 'Pesanan Masuk', icon: ShoppingBag },
    { label: 'Disiapkan', icon: Package },
    { label: isDelivery ? 'Siap Dikirim' : 'Siap Diambil', icon: Store },
    { label: 'Selesai', icon: CheckCircle2 },
  ];

  return (
    <section aria-label="Progres pesanan" className="rounded-2xl border bg-card px-5 py-4 shadow-card">
      <div className="relative">
        <div aria-hidden className="absolute top-[17px] right-10 left-10 hidden h-0.5 bg-border sm:block">
          <div
            className="h-full bg-success transition-[width] duration-300"
            style={{ width: `${(stageIndex / 3) * 100}%` }}
          />
        </div>
        <ol className="relative grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
          {stages.map((stage, idx) => {
            const done = idx < stageIndex || (idx === 3 && stageIndex === 3);
            const current = idx === stageIndex && stageIndex < 3;
            const Icon = stage.icon;
            return (
              <li key={stage.label} className="flex items-center gap-3 sm:flex-col sm:items-center sm:gap-1.5 sm:text-center">
                <span
                  aria-hidden
                  className={
                    done
                      ? 'flex size-9 shrink-0 items-center justify-center rounded-full bg-success-soft text-success-strong ring-4 ring-card'
                      : current
                        ? 'flex size-9 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground ring-4 ring-card'
                        : 'flex size-9 shrink-0 items-center justify-center rounded-full border border-border bg-surface text-muted-foreground ring-4 ring-card'
                  }
                >
                  {done ? <Check className="size-4" /> : <Icon className="size-4" />}
                </span>
                <div className="min-w-0">
                  <p className={done || current ? 'truncate text-xs font-extrabold text-foreground' : 'truncate text-xs font-semibold text-muted-foreground'}>
                    {stage.label}
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    {done ? 'Selesai' : current ? 'Tahap saat ini' : 'Menunggu'}
                  </p>
                </div>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}

function StepIcon({ status }: { status: Order['status'] }) {
  if (status === 'dibatalkan') return <XCircle className="size-4" />;
  if (status === 'selesai') return <CheckCircle2 className="size-4" />;
  if (status === 'siap_diambil') return <Store className="size-4" />;
  if (status === 'disiapkan' || status === 'bayar_saat_ambil' || status === 'menunggu_bayar') return <Package className="size-4" />;
  return <ShoppingBag className="size-4" />;
}

export function OrderHistoryCard({ order }: { order: Order }) {
  const say = useSay();
  const steps = order.history.length > 0
    ? [...order.history].sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime())
    : [{ status: order.status, at: order.createdAt }];

  return (
    <section aria-labelledby="histori-pesanan" className="rounded-2xl border bg-card p-5 shadow-card">
      <div className="mb-4 flex items-center justify-between gap-2 border-b pb-3">
        <div className="flex items-center gap-2">
          <Clock aria-hidden className="size-4 text-primary-strong" />
          <h2 id="histori-pesanan" className="text-base font-extrabold">Histori Pesanan</h2>
        </div>
        <span className="text-xs font-semibold text-muted-foreground">{steps.length} tahap</span>
      </div>

      <ol className="space-y-4">
        {steps.map((step, idx) => {
          const isLast = idx === steps.length - 1;
          const isCancelled = step.status === 'dibatalkan';
          const isDone = step.status === 'selesai';
          const detail = stepContext(order, step.status, say);

          return (
            <li key={`${step.status}-${step.at}-${idx}`} className="relative flex gap-3.5">
              {!isLast && (
                <span
                  aria-hidden
                  className="absolute top-8 bottom-[-18px] left-[15px] w-0.5 bg-border"
                />
              )}
              <span
                aria-hidden
                className={
                  isCancelled
                    ? 'mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary-strong'
                    : isDone || isLast
                      ? 'mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-success-soft text-success-strong'
                      : 'mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full border border-border bg-surface text-muted-foreground'
                }
              >
                <StepIcon status={step.status} />
              </span>
              <div className="min-w-0 flex-1 pt-0.5">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="text-sm font-bold text-foreground">
                    {order.delivery.method === 'kirim' && step.status === 'siap_diambil'
                      ? 'Siap dikirim'
                      : ORDER_STATUS_LABELS[step.status]}
                  </p>
                  <time dateTime={step.at} className="text-xs tabular-nums text-muted-foreground">
                    {historyTime.format(new Date(step.at))}
                  </time>
                </div>
                {detail ? (
                  <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{detail}</p>
                ) : null}
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

export function pickupText(order: Order) {
  const verb = order.delivery.method === 'kirim' ? 'kirim' : 'ambil';
  if (!order.pickupAt) return `${verb} secepatnya`;
  return `${verb} ${new Date(order.pickupAt).toLocaleString('id-ID', { weekday: 'short', hour: '2-digit', minute: '2-digit' })}`;
}
