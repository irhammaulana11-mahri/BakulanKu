import { BarChart3 } from 'lucide-react';
import Link from 'next/link';
import type { OrderItem } from './dashboard-shared';

export function OrderStatusChart({ orders }: { orders: OrderItem[] }) {
  const counts = {
    action: orders.filter((o) => o.status === 'baru' || o.status === 'konfirmasi_harga').length,
    preparing: orders.filter((o) => o.status === 'disiapkan').length,
    ready: orders.filter((o) => o.status === 'siap_diambil' || o.status === 'menunggu_bayar' || o.status === 'bayar_saat_ambil').length,
    done: orders.filter((o) => o.status === 'selesai').length,
  };
  const columns = [
    { label: 'Perlu Aksi', value: counts.action, fillClass: 'fill-primary' },
    { label: 'Disiapkan', value: counts.preparing, fillClass: 'fill-chip' },
    { label: 'Siap Diambil', value: counts.ready, fillClass: 'fill-primary-strong' },
    { label: 'Selesai', value: counts.done, fillClass: 'fill-success' },
  ];
  const max = Math.max(1, ...columns.map((c) => c.value));
  const chartHeight = 140;
  const topPad = 24;
  const barWidth = 38;
  const gap = 72;
  const startX = 72;

  return (
    <section aria-labelledby="merchant-orders-chart" className="flex h-full flex-col justify-between rounded-2xl border bg-card p-5 shadow-card">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="flex size-9 items-center justify-center rounded-xl bg-primary-soft text-primary-strong">
            <BarChart3 aria-hidden className="size-4" />
          </span>
          <div>
            <h2 id="merchant-orders-chart" className="text-base font-extrabold sm:text-lg">Grafik Status Pesanan</h2>
            <p className="text-xs text-muted-foreground">Distribusi pesanan aktif dan selesai terbaru</p>
          </div>
        </div>
        <Link href="/pedagang/pesanan" className="text-xs font-bold text-primary-strong underline-offset-4 hover:underline">
          Kelola pesanan →
        </Link>
      </div>

      <div className="mt-4 overflow-x-auto">
        <svg
          viewBox="0 0 500 205"
          preserveAspectRatio="xMidYMid meet"
          role="img"
          aria-label="Grafik status pesanan lapak"
          className="mx-auto h-52 w-full max-w-[500px]"
        >
          {[0, 0.5, 1].map((ratio) => {
            const y = topPad + chartHeight * (1 - ratio);
            return (
              <g key={ratio}>
                <line
                  x1="34"
                  y1={y}
                  x2="478"
                  y2={y}
                  className="stroke-border"
                  strokeDasharray={ratio === 0 ? undefined : '4 4'}
                  strokeWidth="1"
                />
                <text x="26" y={y + 4} textAnchor="end" className="fill-muted-foreground text-[11px] font-medium tabular-nums">
                  {Math.round(max * ratio)}
                </text>
              </g>
            );
          })}
          {columns.map((col, idx) => {
            const x = startX + idx * (barWidth + gap);
            const h = col.value === 0 ? 4 : Math.max(12, Math.round((col.value / max) * (chartHeight - 8)));
            const y = topPad + chartHeight - h;
            return (
              <g key={col.label}>
                <rect x={x} y={y} width={barWidth} height={h} rx="6" className={`${col.fillClass} transition-all duration-300`} />
                <text x={x + barWidth / 2} y={y - 7} textAnchor="middle" className="fill-foreground text-xs font-extrabold tabular-nums">
                  {col.value}
                </text>
                <text x={x + barWidth / 2} y={topPad + chartHeight + 22} textAnchor="middle" className="fill-muted-foreground text-xs font-semibold">
                  {col.label}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </section>
  );
}
