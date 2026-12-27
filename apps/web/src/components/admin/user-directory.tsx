'use client';

import { Eye, Search, ShieldCheck, Store as StoreIcon, Users, X } from 'lucide-react';
import { useState } from 'react';
import { ErrorBlock } from '@/components/error-block';
import { useAdminRefresh } from './admin-shell';
import { AdminStatCard } from './stat-card';
import { UserPreviewDrawer } from './user-preview-drawer';
import { TablePagination, useClientPagination } from './table-pagination';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { StatusBlock } from '@/components/ui/status-block';
import { api } from '@/lib/api';
import { formatTime } from '@/app/(admin)/admin/labels';
import { useWide } from './use-wide';
import { type User, type Props, useSearch, usePagedList, initials } from './directory-shared';

export function UserDirectory({ onAccessLost }: Props) {
  const wide = useWide();
  const search = useSearch();
  const list = usePagedList<User>(
    (cursor) => api.request('listAdminUsers', { query: { q: search.q, cursor } }),
    `${search.q}`,
    onAccessLost,
  );
  const paged = useClientPagination(list.items, 10);
  const [previewUserId, setPreviewUserId] = useState<string | null>(null);
  const adminCount = list.items.filter((u) => u.isPlatformAdmin).length;
  const withStoreCount = list.items.filter((u) => u.storeCount > 0).length;

  useAdminRefresh({
    onRefresh: list.reload,
    loading: list.loading,
  });

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <AdminStatCard icon={Users} label="Pengguna dimuat" value={list.items.length} hint="Sesuai pencarian" tone="primary" />
        <AdminStatCard icon={StoreIcon} label="Punya toko" value={withStoreCount} hint="Pemilik atau staf toko" tone="success" />
        <AdminStatCard icon={ShieldCheck} label="Admin platform" value={adminCount} hint="Dari daftar dimuat" tone="warning" />
      </div>

      <div className="overflow-hidden rounded-2xl border bg-card shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b bg-card p-4">
          <div className="relative w-full sm:max-w-sm">
            <label htmlFor="admin-user-search" className="sr-only">Cari pengguna</label>
            <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <input
              id="admin-user-search"
              type="search"
              autoComplete="off"
              placeholder="Cari nama atau nomor HP…"
              title="Cari pengguna berdasarkan nama atau nomor HP"
              value={search.text}
              onChange={(event) => {
                search.setText(event.target.value);
                paged.setPage(1);
              }}
              className="h-12 w-full rounded-xl border border-border bg-surface/70 pr-12 pl-10 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
            />
            {search.text && (
              <button
                type="button"
                onClick={() => {
                  search.setText('');
                  paged.setPage(1);
                }}
                aria-label="Hapus pencarian"
                className="absolute top-1/2 right-0 flex size-12 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg text-muted-foreground hover:bg-surface hover:text-foreground"
              >
                <X aria-hidden className="size-4" />
              </button>
            )}
          </div>
        </div>

        {wide ? paged.pageItems.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <caption className="sr-only">Daftar pengguna</caption>
              <thead className="border-b bg-surface"><tr>
                {['Nama', 'Nomor HP', 'Toko', 'Peran', 'Daftar', 'Aksi'].map((name) => (
                  <th
                    key={name}
                    scope="col"
                    className={`px-4 py-3 text-xs font-bold text-muted-foreground ${name === 'Aksi' ? 'text-right' : ''}`}
                  >
                    {name}
                  </th>
                ))}
              </tr></thead>
              <tbody className="divide-y">
                {paged.pageItems.map((user) => (
                  <tr key={user.id} className="transition-colors hover:bg-surface/80">
                    <td className="px-4 py-2.5">
                      <button
                        type="button"
                        onClick={() => setPreviewUserId(user.id)}
                        className="flex min-h-12 items-center gap-3 rounded-lg text-left font-bold underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring"
                      >
                        <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary-soft text-xs font-extrabold text-primary-strong">
                          {initials(user.name)}
                        </span>
                        <span>{user.name}</span>
                      </button>
                    </td>
                    <td className="px-4 py-2.5 text-sm tabular-nums">{user.phone}</td>
                    <td className="px-4 py-2.5 text-sm tabular-nums">{user.storeCount}</td>
                    <td className="px-4 py-2.5">{user.isPlatformAdmin ? <Badge tone="warning">Admin</Badge> : '-'}</td>
                    <td className="px-4 py-2.5 text-sm tabular-nums text-muted-foreground">{formatTime(user.createdAt)}</td>
                    <td className="px-4 py-2.5 text-right">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={`Lihat pratinjau ${user.name}`}
                        onClick={() => setPreviewUserId(user.id)}
                      >
                        <Eye aria-hidden className="size-4" />
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <ul className="divide-y">
            {paged.pageItems.map((user) => (
              <li key={user.id}>
                <button
                  type="button"
                  onClick={() => setPreviewUserId(user.id)}
                  className="block w-full min-h-14 p-4 text-left hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
                >
                  <span className="block truncate font-bold">{user.name}</span>
                  <span className="block text-sm text-muted-foreground">{user.phone} · {user.storeCount} toko</span>
                  {user.isPlatformAdmin && <Badge tone="warning" className="mt-1">Admin</Badge>}
                </button>
              </li>
            ))}
          </ul>
        )}

        {list.loading && list.items.length === 0 && <div className="p-4"><StatusBlock kind="loading" title="Memuat pengguna…" /></div>}
        {!list.loading && list.error === undefined && list.items.length === 0 && <div className="p-4"><StatusBlock kind="empty" title="Tidak ada pengguna yang cocok." /></div>}
        {list.error !== undefined && <div className="p-4"><ErrorBlock error={list.error} onRetry={list.retry} retrying={list.loading} /></div>}

        <TablePagination
          embedded
          page={paged.page}
          pageSize={paged.pageSize}
          totalPages={paged.totalPages}
          totalItems={paged.totalItems}
          startIndex={paged.startIndex}
          endIndex={paged.endIndex}
          onPageChange={paged.setPage}
          onPageSizeChange={paged.setPageSize}
          hasMoreServer={Boolean(list.cursor && list.error === undefined)}
          loadingMore={list.loading}
          onLoadMoreServer={list.more}
        />
      </div>

      <UserPreviewDrawer
        userId={previewUserId}
        onClose={() => setPreviewUserId(null)}
        onAccessLost={onAccessLost}
      />
    </div>
  );
}
