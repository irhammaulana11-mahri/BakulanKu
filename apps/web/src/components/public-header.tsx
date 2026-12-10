import { Store } from 'lucide-react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';

/**
 * The top bar of the public pages that are not the landing page (sign-up, sign-in, help, terms, privacy):
 * the logo back home, and the way to the other side. It is as wide as the pages are.
 */
export function PublicHeader({ offer }: { offer: 'login' | 'register' | 'both' }) {
  return (
    <header className="border-b bg-card">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-2 sm:px-6 lg:px-10">
        <Link href="/" className="flex min-h-12 items-center gap-2 text-lg font-extrabold text-primary-strong">
          <Store aria-hidden className="size-6" />
          BakulanKu
        </Link>
        <div className="flex items-center gap-2">
          {offer !== 'register' && (
            <Button asChild variant="ghost">
              <Link href="/masuk" prefetch={false}>Masuk</Link>
            </Button>
          )}
          {offer !== 'login' && (
            <Button asChild>
              <Link href="/daftar">Daftar Gratis</Link>
            </Button>
          )}
        </div>
      </div>
    </header>
  );
}
