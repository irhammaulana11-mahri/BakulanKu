import { formatRupiah, type OrderStatus } from '@bakulanku/shared';
import Link from 'next/link';
import { Badge } from '@/components/ui/badge';
import { StatusBlock } from '@/components/ui/status-block';
import type { OrderItem } from './dashboard-shared';

const STATUS_BADGE: Record<OrderStatus, { label: string; tone: 'warning' | 'neutral' | 'success' | 'outline' }> = {
  baru: { label: 'Baru', tone: 'warning' },
  // An open Kasir bill is not an online order; the dashboard order list never receives it, the entry only completes the map.
  bill_terbuka: { label: 'Bill terbuka', tone: 'neutral' },
  konfirmasi_harga: { label: 'Konfirmasi harga', tone: 'warning' },
  disiapkan: { label: 'Disiapkan', tone: 'neutral' },
  siap_diambil: { label: 'Siap diambil', tone: 'success' },
  menunggu_bayar: { label: 'Menunggu bayar', tone: 'warning' },
  bayar_saat_ambil: { label: 'Bayar saat ambil', tone: 'neutral' },
  selesai: { label: 'Selesai', tone: 'success' },
  dibatalkan: { label: 'Dibatalkan', tone: 'outline' },
};

/** The five latest orders of the store. */
export function RecentOrdersCard({ orders }: { orders: OrderItem[] }) {
  return (
    <section aria-labelledby="recent-orders-heading" className="overflow-hidden rounded-2xl border bg-card shadow-card">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-card p-4">
        <div>
          <h2 id="recent-orders-heading" className="text-base font-extrabold sm:text-lg">Pesanan Terbaru</h2>
          <p className="text-xs text-muted-foreground">5 pesanan terakhir yang masuk ke lapak Anda</p>
        </div>
        <Link href="/pedagang/pesanan" className="text-xs font-bold text-primary-strong underline-offset-4 hover:underline">
          Lihat semua pesanan →
        </Link>
      </div>

      {orders.length === 0 ? (
        <div className="p-4">
          <StatusBlock kind="empty" title="Belum ada pesanan masuk." description="Bagikan link toko Anda ke pelanggan lewat menu Lainnya." />
        </div>
      ) : (
        <div className="divide-y">
          {orders.map((order) => {
            const badge = STATUS_BADGE[order.status];
            return (
              <Link
                key={order.id}
                href={`/pedagang/pesanan/${order.id}`}
                className="flex min-h-14 flex-wrap items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-surface"
              >
                <div className="min-w-0">
                  <p className="truncate font-bold">{order.buyerName}</p>
                  <p className="text-xs text-muted-foreground">
                    {order.items.length} barang ·{' '}
                    {new Date(order.createdAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <Badge tone={badge.tone}>{badge.label}</Badge>
                  <span className="text-sm font-extrabold tabular-nums">
                    {formatRupiah(order.finalTotal ?? order.estimatedTotal)}
                  </span>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </section>
  );
}
