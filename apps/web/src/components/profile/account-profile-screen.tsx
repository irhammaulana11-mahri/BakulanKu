'use client';

import { LogIn, ShoppingBag, Store } from 'lucide-react';
import Link from 'next/link';
import { ErrorBlock } from '@/components/error-block';
import { PublicHeader } from '@/components/public-header';
import { ProfileSection } from '@/components/profile/profile-section';
import { UserProfileCard } from '@/components/profile/user-profile-card';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { StatusBlock } from '@/components/ui/status-block';
import { api, isLoginRequired } from '@/lib/api';
import { useLoad } from '@/lib/use-load';

/** Account profile page for buyers / signed-in users (/akun). */
export function AccountProfileScreen() {
  const me = useLoad((signal) => api.request('getMe', { signal }), 'account-profile-me');

  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <PublicHeader offer="both" />
      <main className="mx-auto w-full max-w-5xl flex-1 space-y-8 px-4 py-8 sm:px-6">
        <div className="border-b pb-5">
          <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">Profil Akun</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Kelola nama tampilan akun Anda di BakulanKu. Nomor WhatsApp tidak dapat diubah di sini.
          </p>
        </div>

        {me.error ? (
          isLoginRequired(me.error) ? (
            <Card className="rounded-2xl p-6 text-center shadow-card sm:p-8">
              <p className="text-base font-extrabold">Anda belum masuk</p>
              <p className="mt-1 text-sm text-muted-foreground">
                Masuk dengan nomor WhatsApp Anda untuk melihat dan mengubah profil akun.
              </p>
              <div className="mt-5 flex justify-center">
                <Button asChild className="gap-2">
                  <Link href="/masuk?next=/akun">
                    <LogIn aria-hidden className="size-4" />
                    Masuk
                  </Link>
                </Button>
              </div>
            </Card>
          ) : (
            <ErrorBlock error={me.error} onRetry={me.reload} retrying={me.loading} />
          )
        ) : !me.data ? (
          <StatusBlock kind="loading" title="Memuat profil akun…" />
        ) : (
          <div className="space-y-8">
            <UserProfileCard
              user={me.data.user}
              roleLabel={me.data.user.isPlatformAdmin ? 'Admin Platform' : me.data.stores.length > 0 ? 'Pedagang' : 'Pembeli'}
              onUpdated={() => me.reload()}
            />

            <div className="border-t pt-8">
              <ProfileSection
                title="Pintasan Akun"
                description="Akses cepat ke riwayat pesanan Anda atau portal pengelolaan lapak."
              >
                <div className="flex flex-wrap gap-3">
                  <Button asChild variant="outline" className="w-full gap-2 border border-border bg-card text-foreground hover:bg-surface sm:w-auto">
                    <Link href="/pesanan">
                      <ShoppingBag aria-hidden className="size-4 text-primary-strong" />
                      Pesanan Saya
                    </Link>
                  </Button>
                  {me.data.stores.length > 0 && (
                    <Button asChild variant="outline" className="w-full gap-2 border border-border bg-card text-foreground hover:bg-surface sm:w-auto">
                      <Link href="/pedagang/profil">
                        <Store aria-hidden className="size-4 text-primary-strong" />
                        Profil &amp; Lokasi Lapak
                      </Link>
                    </Button>
                  )}
                </div>
              </ProfileSection>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
