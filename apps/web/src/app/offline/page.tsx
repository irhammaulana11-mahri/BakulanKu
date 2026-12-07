import type { Metadata } from 'next';
import { StatusBlock } from '@/components/ui/status-block';

export const metadata: Metadata = { title: 'Tidak ada sinyal' };

// Served by the service worker when a page cannot load without a connection.
export default function Page() {
  return (
    <main className="mx-auto max-w-md px-4 pt-8 pb-24">
      <h1 className="sr-only">Tidak ada sinyal</h1>
      <StatusBlock
        kind="offline"
        title="Tidak ada sinyal"
        description="Halaman ini butuh internet. Periksa sinyal Anda, lalu buka lagi."
      />
    </main>
  );
}
