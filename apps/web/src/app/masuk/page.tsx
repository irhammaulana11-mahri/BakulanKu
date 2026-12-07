import type { Metadata } from 'next';
import Link from 'next/link';
import { SiteFooter } from '@/components/site-footer';
import { LoginScreen } from './login-screen';

export const metadata: Metadata = { title: 'Masuk', robots: { index: false, follow: true } };

export default function LoginPage() {
  return (
    <>
      <main className="mx-auto max-w-md px-4 py-8">
        <h1 className="mb-4 text-2xl font-extrabold">Masuk ke BakulanKu</h1>
        <LoginScreen />
        <p className="mt-6 text-muted-foreground">Belum punya toko di BakulanKu?</p>
        <Link href="/daftar" className="inline-flex min-h-12 items-center font-bold text-primary-strong underline underline-offset-4">
          Daftarkan lapak Anda
        </Link>
      </main>
      <SiteFooter />
    </>
  );
}
