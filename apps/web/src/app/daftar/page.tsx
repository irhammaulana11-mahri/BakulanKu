import type { Metadata } from 'next';
import { SignUpFlow } from '@/components/signup/sign-up-flow';
import { SiteFooter } from '@/components/site-footer';
import { SignUpByWhatsApp } from '@/components/support/support-contact';

export const metadata: Metadata = {
  title: 'Daftarkan lapak Anda',
  description: 'Daftar gratis dalam 3 langkah: isi data lapak, masukkan kode WhatsApp, tunggu verifikasi.',
};

export default function Page() {
  return (
    <>
      <main className="mx-auto max-w-md px-4 py-8">
        <h1 className="mb-4 text-2xl font-extrabold">Daftarkan lapak Anda</h1>
        <SignUpFlow heading="h2" />
        <SignUpByWhatsApp className="mt-3 w-full" />
      </main>
      <SiteFooter />
    </>
  );
}
