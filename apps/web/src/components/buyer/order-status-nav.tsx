import { ArrowLeft, Search } from 'lucide-react';
import Link from 'next/link';

export function OrderStatusNav() {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <Link
        href="/pesanan"
        className="inline-flex min-h-12 items-center gap-1.5 rounded-xl px-2.5 text-sm font-bold text-muted-foreground transition-colors hover:bg-card hover:text-foreground"
      >
        <ArrowLeft aria-hidden className="size-4" />
        <span>Pesanan saya</span>
      </Link>
      <Link
        href="/cari"
        className="inline-flex min-h-12 items-center gap-1.5 rounded-xl border border-border bg-card px-3.5 text-xs font-bold text-foreground transition-colors hover:bg-surface sm:text-sm"
      >
        <Search aria-hidden className="size-3.5 text-primary-strong" />
        <span>Cari toko lain</span>
      </Link>
    </div>
  );
}
