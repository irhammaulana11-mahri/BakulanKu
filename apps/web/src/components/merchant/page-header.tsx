import {
  ArrowLeft,
  BarChart3,
  BookOpen,
  ClipboardCheck,
  Hash,
  LayoutDashboard,
  Package,
  PackagePlus,
  Receipt,
  Settings,
  ShoppingBag,
  Store,
  Tags,
  TrendingUp,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';

function inferPageIcon(title: string): LucideIcon {
  const lower = title.toLowerCase();
  if (lower.includes('dashboard')) return LayoutDashboard;
  if (lower.includes('pesanan')) return ShoppingBag;
  if (lower.includes('kode ambil')) return Hash;
  if (lower.includes('harga')) return Tags;
  if (lower.includes('produk') || lower.includes('barang')) return Package;
  if (lower.includes('laporan kas')) return BarChart3;
  if (lower.includes('untung rugi')) return TrendingUp;
  if (lower.includes('kas')) return Wallet;
  if (lower.includes('bon')) return Receipt;
  if (lower.includes('kulakan')) return PackagePlus;
  if (lower.includes('opname')) return ClipboardCheck;
  if (lower.includes('pengaturan') || lower.includes('lainnya')) return Settings;
  if (lower.includes('panduan')) return BookOpen;
  return Store;
}

/** Marketplace-style unified card page header with icon, title, subtitle, optional back link, and actions. */
export function PageHeader({ title, titleExtra, subtitle, backHref, action, icon }: {
  title: string;
  titleExtra?: ReactNode;
  subtitle?: ReactNode;
  backHref?: string;
  action?: ReactNode;
  icon?: LucideIcon;
}) {
  const Icon = icon ?? inferPageIcon(title);
  return (
    <header className="mb-4 flex flex-col gap-4 rounded-2xl border bg-card p-4 shadow-card sm:flex-row sm:items-center sm:justify-between sm:px-5 sm:py-4">
      <div className="flex min-w-0 flex-1 items-start gap-3.5 sm:items-center">
        {backHref && (
          <Link
            href={backHref}
            aria-label="Kembali"
            className="inline-flex size-12 shrink-0 items-center justify-center rounded-xl border border-border bg-surface text-foreground transition-colors hover:bg-card focus-visible:outline-2 focus-visible:outline-ring"
          >
            <ArrowLeft aria-hidden className="size-5" />
          </Link>
        )}
        <span
          aria-hidden
          className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary-strong"
        >
          <Icon className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1">
            <h1 className="min-w-0 break-words text-xl font-bold leading-tight tracking-tight text-foreground sm:text-2xl">
              {title}
            </h1>
            {titleExtra}
          </div>
          {subtitle && (
            <div className="mt-1 text-xs leading-relaxed text-muted-foreground sm:text-sm">
              {subtitle}
            </div>
          )}
        </div>
      </div>
      {action && (
        <div className="flex w-full shrink-0 flex-wrap items-center gap-2 sm:w-auto">
          {action}
        </div>
      )}
    </header>
  );
}
