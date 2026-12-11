import type { Metadata } from 'next';
import { buttonVariants } from '@/components/ui/button';
import { StatusBlock } from '@/components/ui/status-block';

export const metadata: Metadata = { title: 'Tidak ada sinyal' };

// Served by the service worker when a page cannot load without a connection. Only this HTML and its stylesheet are kept
// offline, no JavaScript, so "Coba lagi" is a plain link to the address already in the bar (href="" reloads it).
export default function Page() {
  return (
    <main className="mx-auto max-w-md px-4 pt-8 pb-24">
      <h1 className="sr-only">Tidak ada sinyal</h1>
      <StatusBlock
        kind="offline"
        title="Tidak ada sinyal"
        description="Halaman ini butuh internet. Periksa sinyal Anda, lalu buka lagi."
        action={
          // eslint-disable-next-line @next/next/no-html-link-for-pages -- must reload the current URL without client JS
          <a href="" className={buttonVariants()}>
            Coba lagi
          </a>
        }
      />
    </main>
  );
}
