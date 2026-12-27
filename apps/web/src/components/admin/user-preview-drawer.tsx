'use client';

import { ChevronRight, ExternalLink, Lock } from 'lucide-react';
import Link from 'next/link';
import { ErrorBlock } from '@/components/error-block';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { PreviewDrawer } from '@/components/ui/preview-drawer';
import { StatusBlock } from '@/components/ui/status-block';
import { api } from '@/lib/api';
import { formatTime } from '@/app/(admin)/admin/labels';
import { ROLE_LABEL, useDetail, initials } from './directory-shared';

/** Slide-over preview of one user in the admin directory. */
export function UserPreviewDrawer({
  userId,
  onClose,
  onAccessLost,
}: {
  userId: string | null;
  onClose: () => void;
  onAccessLost: (error: unknown) => void;
}) {
  return (
    <PreviewDrawer
      open={userId !== null}
      onOpenChange={(open) => { if (!open) onClose(); }}
      title="Pratinjau Pengguna"
      subtitle="Informasi akun dan daftar toko terhubung."
      footer={
        userId ? (
          <div className="grid w-full grid-cols-2 gap-2.5">
            <Button type="button" variant="outline" onClick={onClose}>
              Tutup
            </Button>
            <Button asChild className="gap-1.5 text-sm">
              <Link href={`/admin/pengguna/${userId}`}>
                <ExternalLink aria-hidden className="size-4" />
                Buka penuh
              </Link>
            </Button>
          </div>
        ) : undefined
      }
    >
      {userId && <UserPreviewBody userId={userId} onAccessLost={onAccessLost} />}
    </PreviewDrawer>
  );
}

function UserPreviewBody({
  userId,
  onAccessLost,
}: {
  userId: string;
  onAccessLost: (error: unknown) => void;
}) {
  const { data, error, loading, reload, lost } = useDetail(
    () => api.request('getAdminUser', { params: { userId } }),
    `user-${userId}`,
    onAccessLost,
  );

  if (data) {
    return (
      <div className="space-y-4">
        <div className="flex items-center gap-3 rounded-2xl border bg-surface/60 p-4">
          <span
            aria-hidden
            className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-primary-soft text-base font-extrabold text-primary-strong"
          >
            {initials(data.name)}
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-lg font-extrabold tracking-tight">{data.name}</h3>
              <Badge tone={data.isPlatformAdmin ? 'warning' : 'neutral'}>
                {data.isPlatformAdmin ? 'Admin BakulanKu' : 'Pengguna'}
              </Badge>
            </div>
            <p className="mt-0.5 text-sm text-muted-foreground">
              Terdaftar {formatTime(data.createdAt)} · {data.memberships.length} toko terhubung
            </p>
          </div>
        </div>

        <dl className="divide-y rounded-2xl border bg-card px-4">
          <div className="flex items-center justify-between gap-3 py-3">
            <dt className="text-sm text-muted-foreground">Nomor HP</dt>
            <dd className="font-bold tabular-nums">{data.phone}</dd>
          </div>
          <div className="flex items-center justify-between gap-3 py-3">
            <dt className="text-sm text-muted-foreground">Admin BakulanKu</dt>
            <dd className="font-bold">{data.isPlatformAdmin ? 'Ya' : 'Bukan'}</dd>
          </div>
          <div className="flex items-center justify-between gap-3 py-3">
            <dt className="text-sm text-muted-foreground">Terdaftar</dt>
            <dd className="text-right text-sm font-semibold tabular-nums">{formatTime(data.createdAt)}</dd>
          </div>
        </dl>

        <div className="rounded-2xl border bg-card p-4">
          <div className="flex items-center justify-between gap-2 border-b pb-3">
            <span className="text-sm font-extrabold">Toko Terhubung</span>
            <span className="rounded-full bg-chip px-2.5 py-0.5 text-xs font-extrabold tabular-nums text-foreground">
              {data.memberships.length}
            </span>
          </div>
          {data.memberships.length === 0 ? (
            <div className="mt-3">
              <StatusBlock kind="empty" title="Belum terhubung ke toko mana pun." />
            </div>
          ) : (
            <ul className="mt-2 divide-y">
              {data.memberships.map((m) => (
                <li key={`${m.storeId}-${m.role}`}>
                  <Link
                    href={`/admin/toko/${m.storeId}`}
                    className="flex min-h-12 items-center justify-between gap-3 rounded-xl px-2 py-2.5 transition-colors hover:bg-surface focus-visible:outline-2 focus-visible:outline-ring"
                  >
                    <span className="truncate font-bold">{m.storeName}</span>
                    <span className="flex shrink-0 items-center gap-2">
                      <Badge tone={m.role === 'pemilik' ? 'success' : 'neutral'}>{ROLE_LABEL[m.role]}</Badge>
                      <ChevronRight aria-hidden className="size-4 text-muted-foreground" />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="flex items-start gap-2.5 rounded-xl bg-surface p-3.5 text-xs leading-relaxed text-muted-foreground">
          <Lock aria-hidden className="mt-0.5 size-4 shrink-0 text-primary-strong" />
          <span>Nomor HP disamarkan demi privasi. Membuka pratinjau ini tercatat di catatan audit.</span>
        </div>
      </div>
    );
  }
  if (error && !lost) return <ErrorBlock error={error} onRetry={reload} retrying={loading} />;
  return <StatusBlock kind="loading" title="Memuat pengguna…" />;
}
