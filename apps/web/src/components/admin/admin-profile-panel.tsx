'use client';

import { ShieldAlert } from 'lucide-react';
import Link from 'next/link';
import { ErrorBlock } from '@/components/error-block';
import { ProfileSection } from '@/components/profile/profile-section';
import { UserProfileCard } from '@/components/profile/user-profile-card';
import { Button } from '@/components/ui/button';
import { StatusBlock } from '@/components/ui/status-block';
import { api } from '@/lib/api';
import { useLoad } from '@/lib/use-load';

/** Admin profile view using proportional Settings Section rows. */
export function AdminProfilePanel() {
  const me = useLoad((signal) => api.request('getMe', { signal }), 'admin-profile-me');

  if (me.error) return <ErrorBlock error={me.error} onRetry={me.reload} retrying={me.loading} />;
  if (!me.data) return <StatusBlock kind="loading" title="Memuat profil admin…" />;

  return (
    <div className="space-y-8">
      <UserProfileCard
        user={me.data.user}
        roleLabel="Admin Platform"
        onUpdated={() => me.reload()}
      />

      <div className="border-t pt-8">
        <ProfileSection
          title="Keamanan & Sesi Admin"
          description="Sesi admin dibatasi 15 menit tidak aktif atau maksimal 8 jam, dan seluruh akses dicatat di Log Audit."
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              <p className="text-sm font-bold text-foreground">Autentikasi 2 Langkah Aktif</p>
              <p className="text-xs text-muted-foreground">
                Dilindungi kata sandi dan kode authenticator 6 angka.
              </p>
            </div>
            <Button asChild variant="outline" className="w-full gap-2 border border-border bg-card text-foreground hover:bg-surface sm:w-auto">
              <Link href="/admin/audit">
                <ShieldAlert aria-hidden className="size-4 text-primary-strong" />
                Lihat Catatan Audit
              </Link>
            </Button>
          </div>
        </ProfileSection>
      </div>
    </div>
  );
}
