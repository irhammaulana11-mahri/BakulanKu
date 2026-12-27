import { Check, CheckCircle2, Package, ShoppingBag, Store, XCircle } from 'lucide-react';
import { buyerOrderStage, type BuyerOrder } from '@/lib/buyer/order-status';

export function BuyerOrderProgress({ order, isDelivery }: { order: BuyerOrder; isDelivery: boolean }) {
  const stage = buyerOrderStage(order.status);
  if (!stage) {
    return (
      <section aria-label="Status pesanan dibatalkan" className="flex items-center gap-3 rounded-2xl border border-destructive/30 bg-surface px-5 py-4 shadow-card">
        <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-full bg-card text-destructive">
          <XCircle className="size-5" />
        </span>
        <p className="text-sm font-extrabold text-foreground">Pesanan dibatalkan</p>
      </section>
    );
  }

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
          <div className="h-full bg-success transition-[width] duration-300" style={{ width: `${(stage.index / 3) * 100}%` }} />
        </div>
        <ol className="relative grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
          {stages.map((item, idx) => {
            const done = idx < stage.index || (idx === 3 && stage.index === 3);
            const current = idx === stage.index && stage.index < 3;
            const Icon = item.icon;
            return (
              <li
                key={item.label}
                aria-current={current ? 'step' : undefined}
                className="flex items-center gap-3 sm:flex-col sm:items-center sm:gap-1.5 sm:text-center"
              >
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
                    {item.label}
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    {done ? 'Selesai' : current ? stage.currentLabel : 'Menunggu'}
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
