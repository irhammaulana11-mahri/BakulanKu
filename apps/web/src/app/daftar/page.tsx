import { PLAN_LABELS, TRIAL_DAYS } from '@bakulanku/shared';
import { Check } from 'lucide-react';
import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { PublicHeader } from '@/components/public-header';
import { SignUpFlow } from '@/components/signup/sign-up-flow';
import { SiteFooter } from '@/components/site-footer';
import { SignUpByWhatsApp } from '@/components/support/support-contact';
import { Card } from '@/components/ui/card';
import { SIGNUP_STEPS } from '@/content/signup-steps';

export const metadata: Metadata = {
  title: 'Daftarkan lapak Anda',
  description: 'Daftar gratis dalam 3 langkah: isi data lapak, masukkan kode WhatsApp, tunggu verifikasi.',
};

const BENEFITS = [
  `Paket ${PLAN_LABELS.pemula} gratis selamanya, tanpa biaya langganan bulanan.`,
  `Uji coba paket ${PLAN_LABELS.pedagang} selama ${TRIAL_DAYS} hari untuk pedagang baru.`,
  'Pembeli cukup membuka link toko Anda, tanpa memasang aplikasi.',
];

/**
 * The sign-up page. On a phone: title, the form, then the steps. From a laptop up the title and steps sit on the left
 * and the form fills the right, so the form is in view next to what the reader is about to do.
 */
export default function Page() {
  return (
    <>
      <PublicHeader offer="login" />

      <main className="bg-background">
        <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 md:py-12 lg:px-10 lg:py-20">
          <div className="grid gap-8 lg:grid-cols-12 lg:gap-x-14 lg:gap-y-8">
            <div className="space-y-4 lg:col-span-5 lg:col-start-1 lg:row-start-1">
              <p className="inline-flex items-center gap-2 rounded-full bg-success-soft px-3 py-1 text-xs font-bold text-success-strong">
                <Image src="/images/bakulanku-icon.png" alt="" width={16} height={16} className="shrink-0 rounded-xs" />
                Pendaftaran 2 menit
              </p>
              <h1 className="text-3xl font-extrabold leading-tight tracking-tight lg:text-4xl">Daftarkan lapak Anda</h1>
              <p className="text-lg text-muted-foreground">
                Isi data lapak, lalu masukkan kode verifikasi yang dikirim ke WhatsApp Anda. Admin memeriksa paling lama 1 × 24 jam.
              </p>
            </div>

            <Card className="rounded-2xl p-5 shadow-sm sm:p-8 lg:col-span-7 lg:col-start-6 lg:row-span-2 lg:row-start-1">
              <SignUpFlow heading="h2" />
              <div className="mt-6 flex flex-wrap items-center justify-between gap-2 border-t pt-4">
                <div>
                  <p className="text-sm text-muted-foreground">Sudah mendaftar sebelumnya?</p>
                  <Link href="/masuk" prefetch={false} className="inline-flex min-h-12 items-center font-bold text-primary-strong underline underline-offset-4">
                    Masuk ke toko Anda
                  </Link>
                </div>
                <Link href="/bantuan" className="inline-flex min-h-12 items-center text-sm font-semibold text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">
                  Lihat panduan
                </Link>
              </div>
            </Card>

            <div className="space-y-6 lg:col-span-5 lg:col-start-1 lg:row-start-2">
              <ol className="space-y-3">
                {SIGNUP_STEPS.map(([title, text], index) => (
                  <li key={title} className="flex gap-4 rounded-2xl border bg-card p-4">
                    <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary text-lg font-extrabold text-primary-foreground">
                      {index + 1}
                    </span>
                    <div>
                      <h2 className="font-bold">{title}</h2>
                      <p className="mt-0.5 text-muted-foreground">{text}</p>
                    </div>
                  </li>
                ))}
              </ol>
              <ul className="space-y-2">
                {BENEFITS.map((text) => (
                  <li key={text} className="flex items-start gap-2">
                    <Check aria-hidden className="mt-1 size-4 shrink-0 text-success-strong" />
                    <span>{text}</span>
                  </li>
                ))}
              </ul>
              <SignUpByWhatsApp className="w-full sm:w-auto" />
            </div>
          </div>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
