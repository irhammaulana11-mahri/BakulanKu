import Link from 'next/link';
import { BrandLogo } from '@/components/brand-logo';
import { ThemeToggle } from '@/components/theme-toggle';
import { Button } from '@/components/ui/button';

/**
 * The top bar of the public pages that are not the landing page (sign-up, sign-in, help, terms, privacy):
 * the logo back home, and the way to the other side. It is as wide as the pages are.
 */
export function PublicHeader({ offer }: { offer: 'login' | 'register' | 'both' }) {
  return (
    <header className="sticky top-0 z-20 border-b bg-card/95 backdrop-blur-xs">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-3 py-2 sm:gap-4 sm:px-6 lg:px-10">
        <Link
          href="/"
          aria-label="BakulanKu — Beranda"
          className="flex min-h-12 shrink-0 items-center rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <BrandLogo />
        </Link>
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <ThemeToggle />
          {offer !== 'both' && (
            <Button asChild variant="ghost" className="hidden sm:inline-flex">
              <Link href="/lacak">Lacak pesanan</Link>
            </Button>
          )}
          {offer !== 'both' && (
            <Button asChild variant="ghost" className="hidden sm:inline-flex">
              <Link href="/bantuan">Bantuan</Link>
            </Button>
          )}
          {offer !== 'register' && (
            <Button asChild variant="ghost" className="px-2.5 sm:px-4">
              <Link href="/masuk" prefetch={false}>Masuk</Link>
            </Button>
          )}
          {offer !== 'login' && (
            <Button asChild className="px-3 sm:px-4">
              <Link href="/daftar">
                <span className="sm:hidden">Daftar</span>
                <span className="hidden sm:inline">Daftar Gratis</span>
              </Link>
            </Button>
          )}
        </div>
      </div>
    </header>
  );
}
