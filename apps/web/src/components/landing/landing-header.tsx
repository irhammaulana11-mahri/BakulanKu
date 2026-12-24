import Link from 'next/link';
import { BrandLogo } from '@/components/brand-logo';
import { HeaderSession } from '@/components/landing/header-session';
import { ThemeToggle } from '@/components/theme-toggle';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export function LandingHeader({ activePath }: { activePath?: string }) {
  return (
    <header className="sticky top-0 z-20 border-b bg-card/95 backdrop-blur-xs">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-2.5 sm:px-6 lg:px-10">
        <Link
          href="/"
          aria-label="BakulanKu — Beranda"
          className="flex min-h-12 items-center rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <BrandLogo />
        </Link>
        <nav aria-label="Navigasi utama" className="hidden items-center gap-5 text-sm font-semibold text-muted-foreground lg:flex">
          <Link href="/#cara-kerja" className="inline-flex min-h-12 min-w-12 items-center justify-center transition-colors hover:text-foreground">
            Cara kerja
          </Link>
          <Link href="/#fitur" className="inline-flex min-h-12 min-w-12 items-center justify-center transition-colors hover:text-foreground">
            Fitur
          </Link>
          <Link href="/#harga" className="inline-flex min-h-12 min-w-12 items-center justify-center transition-colors hover:text-foreground">
            Harga
          </Link>
          <Link href="/#tanya-jawab" className="inline-flex min-h-12 min-w-12 items-center justify-center transition-colors hover:text-foreground">
            Tanya jawab
          </Link>
          <Link
            href="/cari"
            aria-current={activePath === '/cari' ? 'page' : undefined}
            className={cn(
              'inline-flex min-h-12 min-w-12 items-center justify-center transition-colors hover:text-foreground',
              activePath === '/cari' && 'font-bold text-primary-strong',
            )}
          >
            Cari lapak
          </Link>
          <Link
            href="/lacak"
            aria-current={activePath === '/lacak' ? 'page' : undefined}
            className={cn(
              'inline-flex min-h-12 min-w-12 items-center justify-center transition-colors hover:text-foreground',
              activePath === '/lacak' && 'font-bold text-primary-strong',
            )}
          >
            Lacak pesanan
          </Link>
          <Link
            href="/bantuan"
            aria-current={activePath === '/bantuan' ? 'page' : undefined}
            className={cn(
              'inline-flex min-h-12 min-w-12 items-center justify-center transition-colors hover:text-foreground',
              activePath === '/bantuan' && 'font-bold text-primary-strong',
            )}
          >
            Bantuan
          </Link>
        </nav>
        <div className="flex items-center gap-2">
          <ThemeToggle />
          <HeaderSession />
          <Button asChild className="hidden sm:inline-flex">
            <Link href="/daftar">Daftar Gratis</Link>
          </Button>
        </div>
      </div>
    </header>
  );
}
