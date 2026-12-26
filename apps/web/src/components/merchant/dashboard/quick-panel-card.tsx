import { PLAN_LABELS, formatRupiah, type Plan } from '@bakulanku/shared';
import { ArrowRight, BookOpen, Scale, ShoppingBag, Store } from 'lucide-react';
import Link from 'next/link';
import type { CashSummary } from './dashboard-shared';

/** Today's cash summary, or the daily shortcuts when the cash book is not visible to this person. */
export function QuickPanelCard({ canSeeCash, cashSummary, plan }: { canSeeCash: boolean; cashSummary: CashSummary | null; plan: Plan }) {
  return (
    <section aria-labelledby="merchant-quick-panel" className="flex h-full flex-col justify-between rounded-2xl border bg-card p-5 shadow-card">
      <div>
        <h2 id="merchant-quick-panel" className="text-base font-extrabold sm:text-lg">
          {canSeeCash && cashSummary ? 'Ringkasan Kas Hari Ini' : 'Akses Cepat Lapak'}
        </h2>
        <p className="text-xs text-muted-foreground">
          {canSeeCash && cashSummary
            ? 'Catatan uang masuk dan keluar hari ini'
            : 'Pintasan menu harian untuk operasional lapak'}
        </p>

        {canSeeCash && cashSummary ? (
          <dl className="mt-4 space-y-2.5">
            <div className="flex items-center justify-between rounded-xl bg-surface px-3.5 py-2.5">
              <dt className="text-sm font-medium text-muted-foreground">Uang masuk</dt>
              <dd className="text-sm font-extrabold tabular-nums text-success-strong">
                {formatRupiah(cashSummary.moneyIn)}
              </dd>
            </div>
            <div className="flex items-center justify-between rounded-xl bg-surface px-3.5 py-2.5">
              <dt className="text-sm font-medium text-muted-foreground">Uang keluar</dt>
              <dd className="text-sm font-extrabold tabular-nums text-primary-strong">
                {formatRupiah(cashSummary.moneyOut)}
              </dd>
            </div>
            <div className="flex items-center justify-between rounded-xl border bg-card px-3.5 py-2.5">
              <dt className="text-sm font-bold">Selisih bersih</dt>
              <dd className="text-base font-extrabold tabular-nums">
                {formatRupiah(cashSummary.net)}
              </dd>
            </div>
          </dl>
        ) : (
          <ul className="mt-4 space-y-2">
            <li>
              <Link href="/pedagang/produk/harga" className="flex min-h-12 items-center justify-between rounded-xl bg-surface px-3.5 py-2 text-sm font-semibold hover:bg-primary-soft/50">
                <span className="inline-flex items-center gap-2.5"><Scale aria-hidden className="size-4 text-primary-strong" />Atur harga hari ini</span>
                <ArrowRight aria-hidden className="size-4 text-muted-foreground" />
              </Link>
            </li>
            <li>
              <Link href="/pedagang/pesanan/ambil" className="flex min-h-12 items-center justify-between rounded-xl bg-surface px-3.5 py-2 text-sm font-semibold hover:bg-primary-soft/50">
                <span className="inline-flex items-center gap-2.5"><ShoppingBag aria-hidden className="size-4 text-primary-strong" />Serahkan pesanan (kode ambil)</span>
                <ArrowRight aria-hidden className="size-4 text-muted-foreground" />
              </Link>
            </li>
            <li>
              <Link href="/pedagang/mulai" className="flex min-h-12 items-center justify-between rounded-xl bg-surface px-3.5 py-2 text-sm font-semibold hover:bg-primary-soft/50">
                <span className="inline-flex items-center gap-2.5"><BookOpen aria-hidden className="size-4 text-primary-strong" />Panduan mulai lapak</span>
                <ArrowRight aria-hidden className="size-4 text-muted-foreground" />
              </Link>
            </li>
          </ul>
        )}
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-xs">
        <span className="inline-flex items-center gap-1.5 font-semibold text-muted-foreground">
          <Store aria-hidden className="size-3.5 text-primary-strong" />
          Paket {PLAN_LABELS[plan]}
        </span>
        <Link
          href={canSeeCash ? '/pedagang/kas/laporan' : '/pedagang/lainnya'}
          className="font-bold text-primary-strong underline-offset-4 hover:underline"
        >
          {canSeeCash ? 'Laporan lengkap →' : 'Kelola lapak →'}
        </Link>
      </div>
    </section>
  );
}
