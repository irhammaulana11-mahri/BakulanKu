import type { Metadata } from 'next';
import { LandingHeader } from '@/components/landing/landing-header';
import { SearchStores } from './search-stores';

export const metadata: Metadata = {
  title: 'Cari lapak',
  description: 'Cari lapak pasar langganan Anda lewat peta atau kata kunci, lalu pesan lewat link tokonya.',
};

export default function SearchPage() {
  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <LandingHeader activePath="/cari" />
      <SearchStores />
    </div>
  );
}
