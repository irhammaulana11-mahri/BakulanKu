import { formatRupiah, ORDER_STATUS_LABELS, type OrderStatus } from '@bakulanku/shared';
import { ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { StatusBlock } from '@/components/ui/status-block';
import type { ResponseOf } from '@/lib/api';
import { splitFoundOrders } from '@/lib/buyer/found-orders';
import { formatOrderDateTime } from '@/lib/buyer/order-status';

export type FoundOrder = ResponseOf<'verifyFindOrders'>['orders'][number];

function statusTone(status: OrderStatus): 'neutral' | 'warning' | 'success' {
  if (status === 'siap_diambil' || status === 'selesai') return 'success';
  if (status === 'konfirmasi_harga' || status === 'dibatalkan' || status === 'menunggu_bayar') return 'warning';
  return 'neutral';
}

function OrderRow({ order, history, onOpen }: { order: FoundOrder; history: boolean; onOpen: (order: FoundOrder) => void }) {
  return (
    <li className="flex items-center justify-between gap-3 p-3.5 sm:px-4">
      <div className="min-w-0 flex-1 space-y-1">
        <p className="truncate font-bold text-foreground">
          {order.storeName} · <span className="tabular-nums">{order.code}</span>
        </p>
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <Badge tone={statusTone(order.status)}>{ORDER_STATUS_LABELS[order.status]}</Badge>
          <span className="font-extrabold tabular-nums text-foreground">{formatRupiah(order.total)}</span>
          {history && <span>{formatOrderDateTime(order.createdAt)}</span>}
        </div>
      </div>
      <div className="flex shrink-0 flex-col gap-2 sm:flex-row">
        <Button type="button" variant="outline" onClick={() => onOpen(order)} className="gap-1">
          Buka
          <ChevronRight aria-hidden className="size-4" />
        </Button>
        {history && (
          <Button asChild variant="outline">
            <Link href={`/${order.storeSlug}`}>Pesan lagi</Link>
          </Button>
        )}
      </div>
    </li>
  );
}

function Group({ title, orders, history, onOpen, Heading }: {
  title: string; orders: FoundOrder[]; history: boolean; onOpen: (order: FoundOrder) => void; Heading: 'h2' | 'h3';
}) {
  if (orders.length === 0) return null;
  return (
    <section aria-label={title} className="space-y-2">
      <Heading className="text-sm font-extrabold text-foreground">{title}</Heading>
      <ul className="divide-y rounded-2xl border bg-surface/40">
        {orders.map((order) => <OrderRow key={order.orderId} order={order} history={history} onOpen={onOpen} />)}
      </ul>
    </section>
  );
}

/** The result of "Cari pesanan saya": the orders that are still running, then the finished and cancelled ones of the last 30 days. */
export function FoundOrderList({ orders, onOpen, headingLevel = 3 }: { orders: FoundOrder[]; onOpen: (order: FoundOrder) => void; headingLevel?: 2 | 3 }) {
  if (orders.length === 0) {
    return (
      <StatusBlock
        kind="empty"
        title="Belum ada pesanan"
        description="Tidak ada pesanan berjalan atau pesanan 30 hari terakhir untuk nomor ini. Pesanan yang lebih lama tidak muncul di sini."
      />
    );
  }
  const { running, history } = splitFoundOrders(orders);
  const Heading = headingLevel === 2 ? 'h2' : 'h3';
  return (
    <div className="space-y-4">
      <Group title="Sedang berjalan" orders={running} history={false} onOpen={onOpen} Heading={Heading} />
      <Group title="Riwayat 30 hari terakhir" orders={history} history onOpen={onOpen} Heading={Heading} />
    </div>
  );
}
