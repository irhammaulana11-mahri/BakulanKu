import { Store } from 'lucide-react';
import Link from 'next/link';
import { SiteFooter } from '@/components/site-footer';
import { Button } from '@/components/ui/button';

export default function LandingPage() {
  return (
    <>
      <main className="mx-auto max-w-md px-4 py-16">
        <Store aria-hidden className="size-12 text-primary" />
        <h1 className="mt-4 text-3xl font-extrabold">BakulanKu</h1>
        <p className="mt-2 text-lg text-muted-foreground">Terima pesanan dari WhatsApp dan catat uang lapak tanpa buku tulis.</p>
        <Button asChild size="lg" className="mt-8 w-full">
          <Link href="/daftar">Daftar Gratis</Link>
        </Button>
      </main>
      <SiteFooter />
    </>
  );
}
