import type { Metadata } from 'next';
import { PublicHeader } from '@/components/public-header';
import { SiteFooter } from '@/components/site-footer';
import { Card } from '@/components/ui/card';
import { TrackForm } from './track-form';

export const metadata: Metadata = { title: 'Lacak pesanan', robots: { index: false, follow: true } };

export default function TrackPage() {
  return (
    <>
      <PublicHeader offer="register" />
      <main className="mx-auto max-w-xl px-4 py-8 sm:px-6 md:py-12">
        <div className="space-y-3">
          <h1 className="text-3xl font-extrabold leading-tight tracking-tight">Lacak pesanan</h1>
          <p className="text-lg text-muted-foreground">
            Lihat sampai mana pesanan Anda: sedang ditimbang, siap diambil, atau sudah selesai. Tidak perlu masuk.
          </p>
        </div>
        <Card className="mt-6 p-5">
          <TrackForm />
        </Card>
        <p className="mt-4 text-sm text-muted-foreground">
          Kode pesanan dikirim lewat WhatsApp setelah Anda memesan. Pakai nomor WhatsApp yang sama dengan saat memesan.
        </p>
      </main>
      <SiteFooter />
    </>
  );
}
