'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAdminRefresh } from '@/components/admin/admin-shell';
import { RegistrationTable } from '@/components/admin/registration-table';
import { TablePagination, useClientPagination } from '@/components/admin/table-pagination';
import { useWide } from '@/components/admin/use-wide';
import { NoticeBadge } from '@/components/ui/notice-badge';
import { api } from '@/lib/api';
import { isAccessLost } from './access';
import { STATUS_LABELS, formatTime } from './labels';
import { RegistrationFilters } from './registration-filters';
import { RegistrationListStatus } from './registration-list-status';
import { RegistrationMobileList } from './registration-mobile-list';
import type { Registration, Status, SummaryData } from './registration-queue-shared';
import { RegistrationSheet } from './registration-sheet';
import { RegistrationStatCards } from './registration-stat-cards';

export type { Registration } from './registration-queue-shared';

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

  return (
    <div className="space-y-6">
      {/* 4 KPI Metric Widgets */}
      {stats && (
        <RegistrationStatCards stats={stats} />
      )}

      {/* Unified Queue Card */}
      <section aria-label="Daftar Pendaftaran Pedagang" className="space-y-4">
        <NoticeBadge message={notice} onDismiss={() => setNotice('')} />

        {(() => {
          const tableHeader = (
            <RegistrationFilters
              search={search} onSearchChange={(value) => { setSearch(value); paged.setPage(1); }}
              goodsFilter={goodsFilter} onGoodsChange={(value) => { setGoodsFilter(value); paged.setPage(1); }}
              status={status} onStatusChange={(next) => { setNotice(''); setStatus(next); paged.setPage(1); }}
              stats={stats}
            />
          );

          const statusBlocks = (
            <RegistrationListStatus
              loading={loading} error={error} itemCount={items.length} filteredCount={filteredItems.length} hasMore={Boolean(cursor)}
              onRetry={() => load(status, cursor ?? undefined)}
            />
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
                <RegistrationMobileList items={paged.pageItems} onSelect={(item) => { setNotice(''); setSelected(item); }} />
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
