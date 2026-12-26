import Link from 'next/link';
import { SignUpByWhatsApp } from '@/components/support/support-contact';
import { Button } from '@/components/ui/button';
import { SectionBand } from './section-band';

/** The closing call to sign up. */
export function LandingSignup() {
  return (
    <SectionBand id="daftar" title="Daftarkan lapak Anda" surface="card">
      {/* Full width: the text on the left and the buttons on the right from a laptop up; stacked below that. */}
      <div className="grid items-center gap-6 rounded-3xl border bg-surface p-6 sm:p-10 lg:grid-cols-12 lg:gap-12 lg:p-14">
        <div className="space-y-4 lg:col-span-7">
          <p className="inline-block rounded-full bg-success-soft px-3.5 py-1 text-xs font-bold text-success-strong">
            Pendaftaran 2 menit
          </p>
          <h3 className="text-2xl font-extrabold tracking-tight lg:text-3xl">Siap rapikan pesanan dan buku kas lapak Anda?</h3>
          <p className="text-base leading-relaxed text-muted-foreground lg:text-lg">
            Isi data lapak, lalu masukkan kode verifikasi yang dikirim ke WhatsApp Anda. Admin memeriksa paling lama 1 × 24 jam.
          </p>
        </div>
        <div className="flex flex-col gap-3 sm:flex-row lg:col-span-5 lg:flex-col lg:items-stretch">
          <Button asChild size="lg" className="w-full">
            <Link href="/daftar">Daftar Gratis</Link>
          </Button>
          <SignUpByWhatsApp className="w-full" />
        </div>
      </div>
    </SectionBand>
  );
}
