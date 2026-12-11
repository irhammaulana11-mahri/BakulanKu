import { ArrowLeft, SearchX } from 'lucide-react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';

export default function NotFound() {
  return (
    <main className="flex min-h-[75vh] w-full items-center justify-center px-4 py-12">
      <section className="w-full max-w-md rounded-2xl border bg-card p-6 text-center shadow-card sm:p-8">
        <div className="mx-auto mb-4 flex size-12 items-center justify-center rounded-xl bg-primary-soft text-primary-strong">
          <SearchX aria-hidden className="size-6" />
        </div>
        <p className="text-xs font-extrabold uppercase tracking-widest text-muted-foreground">Halaman 404</p>
        <h1 className="mt-1.5 text-2xl font-extrabold tracking-tight">Halaman tidak ditemukan</h1>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          Alamat yang Anda buka tidak tersedia atau sudah dipindahkan. Periksa kembali tautan yang Anda tuju.
        </p>
        <div className="mt-6 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <Button asChild variant="ghost" className="border border-border bg-card text-foreground hover:bg-surface">
            <Link href="/bantuan">Pusat Bantuan</Link>
          </Button>
          <Button asChild className="gap-2">
            <Link href="/">
              <ArrowLeft aria-hidden className="size-4" />
              Ke Beranda
            </Link>
          </Button>
        </div>
      </section>
    </main>
  );
}
