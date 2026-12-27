import { PLAN_LABELS } from '@bakulanku/shared';
import { ArrowRight, Search } from 'lucide-react';
import Link from 'next/link';
import { MarketIllustration } from '@/components/landing/market-illustration';
import { Button } from '@/components/ui/button';
import { STATS } from './landing-content';

/** The first screen: promise, sign-up buttons, store search and the four numbers. */
export function LandingHero() {
  return (
    <section className="overflow-hidden bg-background py-8 md:py-14 lg:py-16">
      <div className="mx-auto max-w-[90rem] px-4 sm:px-6 lg:px-10">
        <div className="grid items-stretch gap-8 lg:grid-cols-12 lg:gap-12">
          <div className="flex flex-col justify-between lg:col-span-6">
            <div>
              <p className="flex flex-wrap items-center gap-1.5" aria-label="Jenis usaha yang didukung">
                {(['Kelontong', 'Sayur & Pasar', 'Kuliner', 'Jasa Laundry'] as const).map((label) => (
                  <span
                    key={label}
                    className="inline-block rounded-full bg-primary-soft px-3 py-1 text-xs font-bold text-primary-strong"
                  >
                    {label}
                  </span>
                ))}
              </p>
              <h1 className="mt-4 text-balance text-3xl font-extrabold leading-[1.1] tracking-tight sm:text-4xl lg:text-[2.75rem] xl:text-5xl">
                Terima pesanan online,{' '}
                <span className="text-primary-strong">uang lapak tercatat rapi</span>
              </h1>
              <p className="mt-4 max-w-xl text-balance text-base leading-relaxed text-muted-foreground sm:text-lg">
                Pelanggan memesan lewat link toko Anda. Anda pastikan harganya, siapkan barangnya, dan penjualannya langsung masuk buku kas.
              </p>
              <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:items-center">
                <Button asChild size="lg" className="w-full whitespace-nowrap px-6 sm:w-auto">
                  <Link href="/daftar">
                    Daftar Gratis
                    <ArrowRight aria-hidden className="size-4 shrink-0" />
                  </Link>
                </Button>
                <Button
                  asChild
                  variant="ghost"
                  size="lg"
                  className="w-full whitespace-nowrap border border-border bg-card px-6 text-foreground hover:bg-surface sm:w-auto"
                >
                  <Link href="/masuk" prefetch={false}>Sudah punya toko? Masuk</Link>
                </Button>
              </div>
              <p className="mt-3 text-sm text-muted-foreground">
                Paket {PLAN_LABELS.pemula} gratis selamanya · Verifikasi admin maksimal 1 × 24 jam
              </p>
            </div>

            <form action="/cari" method="get" role="search" aria-label="Cari lapak" className="mt-8 w-full space-y-2">
              <label htmlFor="cari-lapak" className="block text-xs font-bold text-muted-foreground">
                Pembeli? Cari lapak langganan Anda:
              </label>
              <div className="flex flex-col gap-2 rounded-2xl border border-border bg-card p-1.5 shadow-card sm:flex-row sm:items-center">
                <div className="flex min-w-0 flex-1 items-center gap-2.5 px-2.5">
                  <Search aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                  <input
                    id="cari-lapak"
                    name="q"
                    type="search"
                    maxLength={60}
                    autoComplete="off"
                    placeholder="Nama lapak, lokasi, atau barang…"
                    className="min-h-12 w-full min-w-0 bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus:outline-none sm:text-base"
                  />
                </div>
                <Button
                  type="submit"
                  size="lg"
                  variant="outline"
                  className="w-full shrink-0 whitespace-nowrap border border-border bg-surface/70 px-6 text-foreground hover:bg-surface sm:w-auto"
                >
                  Cari lapak
                </Button>
              </div>
            </form>
          </div>

          <div className="flex lg:col-span-6">
            <MarketIllustration />
          </div>
        </div>

        <ul className="mt-12 grid grid-cols-1 divide-y rounded-3xl border bg-card shadow-card sm:grid-cols-2 sm:divide-x sm:divide-y-0 lg:mt-16 lg:grid-cols-4">
          {STATS.map(([value, label, detail]) => (
            <li key={label} className="p-5 lg:p-6">
              <p className="text-3xl font-extrabold tracking-tight tabular-nums text-primary-strong sm:text-4xl">
                {value}
              </p>
              <p className="mt-1.5 font-bold text-foreground">{label}</p>
              <p className="mt-1 text-sm leading-snug text-muted-foreground">{detail}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
