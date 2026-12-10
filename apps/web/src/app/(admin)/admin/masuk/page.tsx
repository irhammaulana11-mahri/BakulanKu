import { ShieldCheck } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { BrandLogo } from '@/components/brand-logo';
import { Card } from '@/components/ui/card';
import { AdminLoginScreen } from './admin-login-screen';

// Not linked from anywhere public. Hiding the address is no protection: the password, the authenticator code and the lock after
// five failures are. This page only keeps the admin's sign-in apart from the public one.
export const metadata: Metadata = { title: 'Masuk admin', robots: { index: false, follow: false } };

export default function AdminLoginPage() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-background px-4 py-10 sm:px-6">
      <div className="w-full max-w-md space-y-6">
        <div className="flex flex-col items-center gap-3 text-center">
          <BrandLogo size="lg" />
          <p className="inline-flex items-center gap-1.5 rounded-full border bg-card px-3 py-1 text-xs font-bold text-primary-strong shadow-xs">
            <ShieldCheck aria-hidden className="size-3.5" />
            Portal Pengelola Platform
          </p>
        </div>

        <Card className="rounded-2xl p-6 shadow-sm sm:p-8">
          <div className="mb-5 space-y-1.5">
            <h1 className="text-2xl font-extrabold leading-tight tracking-tight">Masuk admin BakulanKu</h1>
            <p className="text-sm leading-relaxed text-muted-foreground">
              Khusus pengelola platform. Masuk dengan surel, kata sandi, dan kode 6 angka dari aplikasi authenticator.
            </p>
          </div>
          <AdminLoginScreen />
        </Card>

        <div className="flex flex-col items-center gap-1 text-center text-xs text-muted-foreground">
          <p>Setiap akses dan aktivitas admin tercatat di log audit.</p>
          <Link
            href="/"
            className="inline-flex min-h-12 items-center font-semibold text-primary-strong underline-offset-4 hover:underline"
          >
            Kembali ke beranda
          </Link>
        </div>
      </div>
    </main>
  );
}
