'use client';

import { Calendar, ChevronRight, Lock, Phone, ShieldCheck, Store as StoreIcon } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { ErrorBlock } from '@/components/error-block';
import { Badge } from '@/components/ui/badge';
import { StatusBlock } from '@/components/ui/status-block';
import { TextField } from '@/components/ui/text-field';
import { api } from '@/lib/api';
import { formatTime } from '@/app/(admin)/admin/labels';
import { type Props, ROLE_LABEL, useDetail, initials } from './directory-shared';

export function UserDetail({ userId, onAccessLost }: Props & { userId: string }) {
  const { data, error, loading, reload, lost } = useDetail(
    () => api.request('getAdminUser', { params: { userId } }), `user-${userId}`, onAccessLost);
  const [storeSearch, setStoreSearch] = useState('');

  if (data) {
    const needle = storeSearch.trim().toLowerCase();
    const visibleMemberships = needle
      ? data.memberships.filter((m) => m.storeName.toLowerCase().includes(needle))
      : data.memberships;

    return (
      <div className="space-y-5">
        {/* Profile Header Card */}
        <section aria-label="Profil pengguna" className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border bg-card p-5 shadow-card sm:p-6">
          <div className="flex min-w-0 items-center gap-4">
            <span
              aria-hidden
              className="flex size-14 shrink-0 items-center justify-center rounded-2xl bg-primary-soft text-lg font-extrabold text-primary-strong"
            >
              {initials(data.name)}
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-xl font-extrabold tracking-tight break-words sm:text-2xl">{data.name}</h2>
                <Badge tone={data.isPlatformAdmin ? 'warning' : 'neutral'}>
                  {data.isPlatformAdmin ? 'Admin BakulanKu' : 'Pengguna'}
                </Badge>
              </div>
              <p className="mt-1 text-sm text-muted-foreground">
                Terdaftar sejak {formatTime(data.createdAt)}
              </p>
            </div>
          </div>

          <div className="grid w-full grid-cols-2 divide-x rounded-xl border bg-surface/60 text-center sm:w-auto">
            <div className="px-4 py-2.5">
              <p className="text-xs text-muted-foreground">Toko terhubung</p>
              <p className="mt-0.5 text-sm font-extrabold tabular-nums">{data.memberships.length} lapak</p>
            </div>
            <div className="px-4 py-2.5">
              <p className="text-xs text-muted-foreground">Peran sistem</p>
              <p className="mt-0.5 text-sm font-extrabold">{data.isPlatformAdmin ? 'Admin' : 'Pengguna'}</p>
            </div>
          </div>
        </section>

        {/* 2-Column Detail Grid */}
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
          <section aria-labelledby="user-account-heading" className="flex flex-col justify-between rounded-2xl border bg-card p-5 shadow-card lg:col-span-5">
            <div>
              <h3 id="user-account-heading" className="border-b pb-3 text-base font-extrabold">Informasi Akun</h3>
              <dl className="mt-2 divide-y">
                <div className="flex items-center justify-between gap-3 py-3">
                  <dt className="inline-flex items-center gap-2 text-sm text-muted-foreground">
                    <Phone aria-hidden className="size-4 shrink-0 text-primary-strong" />
                    Nomor HP
                  </dt>
                  <dd className="font-bold tabular-nums">{data.phone}</dd>
                </div>
                <div className="flex items-center justify-between gap-3 py-3">
                  <dt className="inline-flex items-center gap-2 text-sm text-muted-foreground">
                    <ShieldCheck aria-hidden className="size-4 shrink-0 text-primary-strong" />
                    Admin BakulanKu
                  </dt>
                  <dd className="font-bold">{data.isPlatformAdmin ? 'Ya' : 'Bukan'}</dd>
                </div>
                <div className="flex items-center justify-between gap-3 py-3 last:pb-0">
                  <dt className="inline-flex items-center gap-2 text-sm text-muted-foreground">
                    <Calendar aria-hidden className="size-4 shrink-0 text-primary-strong" />
                    Terdaftar
                  </dt>
                  <dd className="text-right text-sm font-semibold tabular-nums">{formatTime(data.createdAt)}</dd>
                </div>
              </dl>
            </div>

            <div className="mt-5 flex items-start gap-2.5 rounded-xl bg-surface p-3.5 text-xs leading-relaxed text-muted-foreground">
              <Lock aria-hidden className="mt-0.5 size-4 shrink-0 text-primary-strong" />
              <span>Nomor HP disamarkan demi privasi. Membuka halaman ini tercatat di catatan audit.</span>
            </div>
          </section>

          <section aria-labelledby="user-stores-heading" className="overflow-hidden rounded-2xl border bg-card shadow-card lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b bg-card px-5 py-4">
              <div className="flex items-center gap-2">
                <StoreIcon aria-hidden className="size-4 text-primary-strong" />
                <h3 id="user-stores-heading" className="text-base font-extrabold">Toko Terhubung</h3>
              </div>
              <span className="rounded-full bg-chip px-2.5 py-0.5 text-xs font-extrabold tabular-nums text-foreground">
                {data.memberships.length} lapak
              </span>
            </div>

            {data.memberships.length > 5 && (
              <div className="border-b bg-surface/50 px-5 py-3">
                <TextField
                  subtle
                  label="Cari toko"
                  type="search"
                  placeholder="Nama lapak…"
                  value={storeSearch}
                  onChange={(e) => setStoreSearch(e.target.value)}
                />
              </div>
            )}

            {data.memberships.length === 0 ? (
              <div className="p-5">
                <StatusBlock kind="empty" title="Belum terhubung ke toko mana pun." />
              </div>
            ) : visibleMemberships.length === 0 ? (
              <div className="p-5">
                <StatusBlock kind="empty" title="Toko tidak ditemukan" description="Coba kata pencarian yang lain." />
              </div>
            ) : (
              <ul className="divide-y">
                {visibleMemberships.map((m) => (
                  <li key={`${m.storeId}-${m.role}`}>
                    <Link
                      href={`/admin/toko/${m.storeId}`}
                      className="flex min-h-14 items-center justify-between gap-3 px-5 py-3.5 transition-colors hover:bg-surface/80 focus-visible:outline-2 focus-visible:outline-ring"
                    >
                      <span className="flex min-w-0 items-center gap-3">
                        <span
                          aria-hidden
                          className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary-strong"
                        >
                          <StoreIcon className="size-4" />
                        </span>
                        <span className="min-w-0">
                          <span className="block truncate font-bold text-foreground">{m.storeName}</span>
                          <span className="block text-xs text-muted-foreground">Ketuk untuk membuka detail lapak</span>
                        </span>
                      </span>
                      <span className="flex shrink-0 items-center gap-2">
                        <Badge tone={m.role === 'pemilik' ? 'success' : 'neutral'}>{ROLE_LABEL[m.role]}</Badge>
                        <ChevronRight aria-hidden className="size-4 text-muted-foreground" />
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    );
  }
  if (error && !lost) return <ErrorBlock error={error} onRetry={reload} retrying={loading} />;
  return <StatusBlock kind="loading" title="Memuat pengguna…" />;
}
