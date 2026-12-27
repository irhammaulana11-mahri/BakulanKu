import type { Metadata } from 'next';
import { LandingHeader } from '@/components/landing/landing-header';
import { SiteFooter } from '@/components/site-footer';
import { TrackForm } from './track-form';

export const metadata: Metadata = { title: 'Lacak pesanan', robots: { index: false, follow: true } };

export default function TrackPage() {
  return (
    <>
      <LandingHeader activePath="/lacak" />
      <main className="mx-auto max-w-[90rem] px-4 py-8 sm:px-6 md:py-12 lg:px-10">
        <div className="max-w-2xl space-y-2">
          <h1 className="text-3xl font-extrabold leading-tight tracking-tight sm:text-4xl">Lacak pesanan</h1>
          <p className="text-base text-muted-foreground sm:text-lg">
            Pantau status pesanan Anda — sedang disiapkan, siap diambil, atau selesai — tanpa perlu masuk.
          </p>
        </div>

        <div className="mt-6">
          <TrackForm />
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
