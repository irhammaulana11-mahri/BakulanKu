import { KeyRound, MessageCircle, ShieldCheck } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { PublicHeader } from '@/components/public-header';
import { SiteFooter } from '@/components/site-footer';
import { Card } from '@/components/ui/card';
import { LoginScreen } from './login-screen';

export const metadata: Metadata = { title: 'Masuk', robots: { index: false, follow: true } };

const HOW = [
  [MessageCircle, 'Isi nomor WhatsApp Anda', 'Nomor yang dipakai saat mendaftar.'],
  [KeyRound, 'Masukkan kode 6 angka', 'Kode dikirim ke WhatsApp Anda, berlaku beberapa menit.'],
  [ShieldCheck, 'Tanpa kata sandi untuk diingat', 'Kode tidak boleh dibagikan ke siapa pun, termasuk ke kami.'],
] as const;

/**
 * Sign-in. A phone shows the title and the form first. From a laptop up the form sits beside a short explanation,
 * so the wide page is not an empty form in the middle.
 */
export default function LoginPage() {
  return (
    <>
      <PublicHeader offer="register" />
      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 md:py-12 lg:px-10 lg:py-20">
        <div className="grid gap-8 lg:grid-cols-12 lg:items-center lg:gap-14">
          <div className="space-y-6 lg:col-span-6">
            <div className="space-y-3">
              <h1 className="text-3xl font-extrabold leading-tight lg:text-4xl">Masuk ke BakulanKu</h1>
              <p className="text-lg text-muted-foreground">Kelola pesanan dan buku kas lapak Anda dari HP.</p>
            </div>
            <ol className="hidden space-y-3 lg:block">
              {HOW.map(([Icon, title, text]) => (
                <li key={title} className="flex items-start gap-4 rounded-2xl border bg-card p-4">
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary-strong">
                    <Icon aria-hidden className="size-5" />
                  </span>
                  <div>
                    <p className="font-bold">{title}</p>
                    <p className="text-muted-foreground">{text}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>

          <div className="lg:col-span-6">
            <Card className="mx-auto max-w-xl rounded-2xl p-5 shadow-sm sm:p-8 lg:max-w-none">
              <LoginScreen />
              <div className="mt-6 border-t pt-4">
                <p className="text-muted-foreground">Belum punya toko di BakulanKu?</p>
                <Link href="/daftar" className="inline-flex min-h-12 items-center font-bold text-primary-strong underline underline-offset-4">
                  Daftarkan lapak Anda
                </Link>
              </div>
            </Card>
          </div>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
