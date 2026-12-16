'use client';

import type { REGISTRATION_STATUSES } from '@bakulanku/shared';
import {
  CheckCircle2,
  ChevronRight,
  KeyRound,
  Search,
  UserCheck,
  X,
  XCircle,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAdminRefresh } from '@/components/admin/admin-shell';
import { RegistrationTable } from '@/components/admin/registration-table';
import { RegistrationWarnings } from '@/components/admin/registration-warnings';
import { AdminStatCard } from '@/components/admin/stat-card';
import { TablePagination, useClientPagination } from '@/components/admin/table-pagination';
import { AdminTabs } from '@/components/admin/tabs';
import { useWide } from '@/components/admin/use-wide';
import { ErrorBlock } from '@/components/error-block';
import { Badge } from '@/components/ui/badge';
import { NoticeBadge } from '@/components/ui/notice-badge';
import { StatusBlock } from '@/components/ui/status-block';
import { api, type ResponseOf } from '@/lib/api';
import { GOODS_LABELS } from '@/lib/goods';
import { isAccessLost } from './access';
import { STATUS_LABELS, formatTime } from './labels';
import { RegistrationSheet } from './registration-sheet';

export type Registration = ResponseOf<'listRegistrations'>['items'][number];
type Status = (typeof REGISTRATION_STATUSES)[number];
type SummaryData = ResponseOf<'getAdminSummary'>;

const FILTERS: Status[] = ['menunggu_verifikasi', 'menunggu_otp', 'disetujui', 'ditolak'];

export function RegistrationQueue({ onAccessLost }: { onAccessLost: (error: unknown) => void }) {
  const [status, setStatus] = useState<Status>('menunggu_verifikasi');
  const [items, setItems] = useState<Registration[]>([]);
  const [summary, setSummary] = useState<SummaryData>();
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>();
  const [selected, setSelected] = useState<Registration>();
  const [search, setSearch] = useState('');
  const [goodsFilter, setGoodsFilter] = useState<string>('semua');
  const [notice, setNotice] = useState('');
  const wide = useWide();
  // Only the answer to the latest request may change the list (the filter can be tapped quickly).
  const latest = useRef(0);

  const loadSummary = useCallback(() => {
    api.request('getAdminSummary').then((data) => {
      setSummary(data);
    }).catch(() => {});
  }, []);

  const load = useCallback(async (filter: Status, after?: string) => {
    const ticket = ++latest.current;
    setLoading(true);
    setError(undefined);
    if (!after) {
      setItems([]);
      setCursor(null);
    }
    try {
      const page = await api.request('listRegistrations', { query: { status: filter, cursor: after } });
      if (ticket !== latest.current) return;
      setItems((current) => (after ? [...current, ...page.items] : page.items));
      setCursor(page.nextCursor);
    } catch (failure) {
      if (ticket !== latest.current) return;
      if (isAccessLost(failure)) onAccessLost(failure);
      else setError(failure);
    } finally {
      if (ticket === latest.current) setLoading(false);
    }
  }, [onAccessLost]);

  useEffect(() => {
    void load(status);
    loadSummary();
  }, [load, loadSummary, status]);

  /** The decision was made, here or elsewhere: say so and bring the list up to date. */
  function decided(message: string, id?: string) {
    setSelected(undefined);
    setNotice(message);
    loadSummary();
    if (id) setItems((current) => current.filter((item) => item.id !== id));
    else void load(status);
  }

  // The last item of a page was decided but more are waiting: fetch them.
  useEffect(() => {
    if (!loading && error === undefined && items.length === 0 && cursor) void load(status);
  }, [loading, error, items.length, cursor, load, status]);

  useAdminRefresh({
    onRefresh: () => {
      void load(status);
      loadSummary();
    },
    loading,
    note: summary
      ? `Diperbarui ${formatTime(summary.generatedAt)} · Tanda ini hanya petunjuk, keputusan tetap di tangan Anda`
      : 'Tanda ini hanya petunjuk. Keputusan tetap di tangan Anda.',
  });

  const stats = summary?.registrations;
  const filteredItems = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return items.filter((item) => {
      if (goodsFilter !== 'semua' && item.goodsCategory !== goodsFilter) return false;
      if (!needle) return true;
      return (
        item.storeName.toLowerCase().includes(needle)
        || item.name.toLowerCase().includes(needle)
        || item.marketName.toLowerCase().includes(needle)
        || (item.stall?.toLowerCase().includes(needle) ?? false)
      );
    });
  }, [items, search, goodsFilter]);
  const paged = useClientPagination(filteredItems, 10);

  const filterBadge = (filter: Status): number | undefined => {
    if (!stats) return undefined;
    if (filter === 'menunggu_verifikasi') return stats.waiting;
    if (filter === 'menunggu_otp') return stats.waitingForCode;
    return undefined;
  };

  return (
    <div className="space-y-6">
      {/* 4 KPI Metric Widgets */}
      {stats && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <AdminStatCard
            icon={UserCheck}
            label="Perlu diperiksa"
            value={stats.waiting}
            hint={stats.oldestWaitingAt ? `Tertua ${formatTime(stats.oldestWaitingAt)}` : 'Antrean kosong'}
            tone={stats.waiting > 0 ? 'warning' : 'success'}
          />
          <AdminStatCard
            icon={KeyRound}
            label="Belum isi kode"
            value={stats.waitingForCode}
            hint="Menunggu verifikasi WhatsApp"
            tone="neutral"
          />
          <AdminStatCard
            icon={CheckCircle2}
            label="Disetujui hari ini"
            value={stats.decidedToday.approved}
            hint="Lapak siap berjualan"
            tone="success"
          />
          <AdminStatCard
            icon={XCircle}
            label="Ditolak hari ini"
            value={stats.decidedToday.rejected}
            hint="Tidak memenuhi syarat"
            tone="primary"
          />
        </div>
      )}

      {/* Unified Queue Card */}
      <section aria-label="Daftar Pendaftaran Pedagang" className="space-y-4">
        <NoticeBadge message={notice} onDismiss={() => setNotice('')} />

        {(() => {
          const tableHeader = (
            <div className="flex flex-col gap-3 border-b bg-card p-4 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center lg:min-w-0 lg:flex-1">
                <div className="relative w-full sm:max-w-sm">
                  <label htmlFor="registration-search" className="sr-only">Cari pendaftaran</label>
                  <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" />
                  <input
                    id="registration-search"
                    type="search"
                    autoComplete="off"
                    placeholder="Cari nama toko, pendaftar, atau lokasi…"
                    title="Cari pendaftaran berdasarkan nama toko, nama pendaftar, lokasi, atau patokan lapak"
                    value={search}
                    onChange={(event) => {
                      setSearch(event.target.value);
                      paged.setPage(1);
                    }}
                    className="h-12 w-full rounded-xl border border-border bg-surface/70 pr-10 pl-10 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
                  />
                  {search && (
                    <button
                      type="button"
                      onClick={() => {
                        setSearch('');
                        paged.setPage(1);
                      }}
                      aria-label="Hapus pencarian"
                      className="absolute top-1/2 right-2 flex size-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg text-muted-foreground hover:bg-surface hover:text-foreground"
                    >
                      <X aria-hidden className="size-4" />
                    </button>
                  )}
                </div>

                <div className="sm:w-48">
                  <label htmlFor="registration-goods-filter" className="sr-only">Kategori dagangan</label>
                  <select
                    id="registration-goods-filter"
                    title="Saring pendaftaran berdasarkan kategori dagangan"
                    value={goodsFilter}
                    onChange={(event) => {
                      setGoodsFilter(event.target.value);
                      paged.setPage(1);
                    }}
                    className="h-12 w-full cursor-pointer rounded-xl border border-border bg-surface/70 px-3 text-sm text-foreground focus:border-primary focus:outline-none"
                  >
                    <option value="semua">Semua dagangan</option>
                    {Object.entries(GOODS_LABELS).map(([value, label]) => (
                      <option key={value} value={value}>{label}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="overflow-x-auto pb-1 lg:pb-0">
                <AdminTabs
                  ariaLabel="Saring menurut status"
                  value={status}
                  onChange={(next) => {
                    setNotice('');
                    setStatus(next);
                    paged.setPage(1);
                  }}
                  items={FILTERS.map((filter) => ({
                    id: filter,
                    label: STATUS_LABELS[filter],
                    badge: filterBadge(filter),
                  }))}
                />
              </div>
            </div>
          );

          const statusBlocks = (
            <>
              {loading && items.length === 0 && <div className="p-4"><StatusBlock kind="loading" title="Memuat pendaftaran…" /></div>}
              {!loading && error === undefined && items.length === 0 && !cursor && (
                <div className="p-4"><StatusBlock kind="empty" title="Belum ada pendaftaran di sini." /></div>
              )}
              {!loading && error === undefined && items.length > 0 && filteredItems.length === 0 && (
                <div className="p-4"><StatusBlock kind="empty" title="Pendaftaran tidak ditemukan" description="Coba kata pencarian yang lain." /></div>
              )}
              {error !== undefined && <div className="p-4"><ErrorBlock error={error} onRetry={() => load(status, cursor ?? undefined)} /></div>}
            </>
          );

          const pagination = (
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
              hasMoreServer={Boolean(cursor && error === undefined)}
              loadingMore={loading}
              onLoadMoreServer={() => cursor && void load(status, cursor)}
            />
          );

          if (wide) {
            return (
              <RegistrationTable
                items={paged.pageItems}
                statusLabels={STATUS_LABELS}
                formatTime={formatTime}
                onSelect={(item) => {
                  setNotice('');
                  setSelected(item);
                }}
                header={tableHeader}
                footer={
                  <>
                    {statusBlocks}
                    {pagination}
                  </>
                }
              />
            );
          }

          return (
            <div className="overflow-hidden rounded-2xl border bg-card shadow-card">
              {tableHeader}
              {paged.pageItems.length > 0 && (
                <ul className="divide-y">
                  {paged.pageItems.map((item) => (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => {
                          setNotice('');
                          setSelected(item);
                        }}
                        className="flex min-h-14 w-full cursor-pointer items-center gap-3 p-4 text-left transition-colors hover:bg-surface focus-visible:outline-2 focus-visible:outline-ring"
                      >
                        <span className="min-w-0 flex-1">
                          <span className="flex flex-wrap items-center gap-2">
                            <span className="truncate font-bold">{item.storeName}</span>
                            <Badge tone={item.status === 'disetujui' ? 'success' : item.status === 'menunggu_verifikasi' ? 'warning' : 'neutral'}>
                              {STATUS_LABELS[item.status]}
                            </Badge>
                            {item.isNewMarket && <Badge tone="outline">Lokasi baru</Badge>}
                          </span>
                          <span className="block truncate text-sm text-muted-foreground">
                            {item.name} · {item.marketName}{item.stall ? ` · ${item.stall}` : ''}
                          </span>
                          <span className="block text-xs text-muted-foreground">Daftar {formatTime(item.createdAt)}</span>
                          <RegistrationWarnings warnings={item.warnings} className="mt-2" />
                        </span>
                        <ChevronRight aria-hidden className="size-5 shrink-0 text-muted-foreground" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {statusBlocks}
              {pagination}
            </div>
          );
        })()}
      </section>

      {selected && (
        <RegistrationSheet
          key={selected.id}
          registration={selected}
          onClose={() => setSelected(undefined)}
          onDecided={decided}
          onAccessLost={onAccessLost}
        />
      )}
    </div>
  );
}
