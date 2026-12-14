import type { Metadata } from 'next';
import { LandingHeader } from '@/components/landing/landing-header';
import { SiteFooter } from '@/components/site-footer';
import { SearchStores } from './search-stores';

export const metadata: Metadata = {
  title: 'Cari lapak',
  description: 'Cari lapak pasar langganan Anda menurut nama, pasar, atau barang yang dijual, lalu pesan lewat link tokonya.',
};

export default function SearchPage() {
  return (
    <>
      <LandingHeader activePath="/cari" />
      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 md:py-12 lg:px-10">
        <div className="max-w-2xl space-y-2">
          <h1 className="text-3xl font-extrabold leading-tight tracking-tight sm:text-4xl">Cari lapak</h1>
          <p className="text-base text-muted-foreground sm:text-lg">
            Ketik nama lapak, nama pasar, atau barang yang dicari. Lalu pesan lewat link toko mereka.
          </p>
        </div>
        <div className="mt-6">
          <SearchStores />
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
