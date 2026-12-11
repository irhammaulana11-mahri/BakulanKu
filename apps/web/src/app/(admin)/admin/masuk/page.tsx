import { ArrowLeft, Clock, ScrollText, ShieldCheck } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { BrandLogo } from '@/components/brand-logo';
import { AdminLoginScreen } from './admin-login-screen';

// Not linked from anywhere public. Hiding the address is no protection: the password, the authenticator code and the lock after
// five failures are. This page only keeps the admin's sign-in apart from the public one.
export const metadata: Metadata = { title: 'Masuk admin', robots: { index: false, follow: false } };

const SECURITY_NOTES = [
  {
    icon: ShieldCheck,
    title: 'Autentikasi 2 Langkah',
    text: 'Dilindungi kata sandi dan kode 6 angka dari aplikasi authenticator.',
  },
  {
    icon: Clock,
    title: 'Batas Sesi Ketat',
    text: 'Sesi otomatis berakhir setelah 15 menit tidak aktif atau maksimal 8 jam.',
  },
  {
    icon: ScrollText,
    title: 'Tercatat di Log Audit',
    text: 'Setiap akses dan perubahan data platform tercatat secara otomatis.',
  },
];

export default function AdminLoginPage() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-background px-4 py-8 sm:px-6">
      <div className="w-full max-w-4xl overflow-hidden rounded-3xl border bg-card shadow-card lg:grid lg:grid-cols-12">
        {/* Left Panel: Brand & Security Overview */}
        <aside className="flex flex-col justify-between gap-6 bg-foreground p-6 text-background sm:p-8 lg:col-span-5">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 lg:flex-col lg:items-start">
              <BrandLogo tone="dark" size="lg" />
              <span className="inline-flex items-center gap-1.5 rounded-full bg-background/15 px-3 py-1 text-xs font-bold text-background">
                <ShieldCheck aria-hidden className="size-3.5" />
                Portal Pengelola Platform
              </span>
            </div>

            <div className="hidden space-y-3 pt-4 lg:block">
              {SECURITY_NOTES.map(({ icon: Icon, title, text }) => (
                <div key={title} className="flex items-start gap-3 rounded-2xl bg-background/10 p-3.5">
                  <Icon aria-hidden className="mt-0.5 size-4 shrink-0 text-primary-soft" />
                  <div className="space-y-0.5">
                    <p className="text-xs font-extrabold text-background">{title}</p>
                    <p className="text-xs leading-relaxed text-background/75">{text}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <Link
            href="/"
            className="hidden min-h-11 items-center gap-1.5 text-xs font-semibold text-background/80 underline-offset-4 transition-colors hover:text-background hover:underline lg:inline-flex"
          >
            <ArrowLeft aria-hidden className="size-3.5" />
            Kembali ke beranda
          </Link>
        </aside>

        {/* Right Panel: Sign-in Form */}
        <div className="flex flex-col justify-center p-6 sm:p-8 lg:col-span-7 lg:p-10">
          <div className="mb-6 space-y-1.5">
            <h1 className="text-2xl font-extrabold leading-tight tracking-tight text-foreground">
              Masuk admin BakulanKu
            </h1>
            <p className="text-sm leading-relaxed text-muted-foreground">
              Masukkan surel, kata sandi, dan kode 6 angka dari aplikasi authenticator Anda.
            </p>
          </div>

          <AdminLoginScreen />

          <div className="mt-5 flex flex-col items-center gap-1 border-t pt-4 text-center text-xs text-muted-foreground lg:hidden">
            <p>Setiap akses dan aktivitas admin tercatat di log audit.</p>
            <Link
              href="/"
              className="inline-flex min-h-11 items-center gap-1 font-semibold text-primary-strong underline-offset-4 hover:underline"
            >
              <ArrowLeft aria-hidden className="size-3.5" />
              Kembali ke beranda
            </Link>
          </div>
        </div>
      </div>
    </main>
  );
}
