'use client';

import { CalendarDays, CheckCircle2, ChevronRight, ClipboardCheck, Clock, Eye, Package } from 'lucide-react';
import { AdminStatCard } from '@/components/admin/stat-card';
import { TablePagination, type useClientPagination } from '@/components/admin/table-pagination';
import { AdminTabs } from '@/components/admin/tabs';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { StatusBlock } from '@/components/ui/status-block';
import type { ResponseOf } from '@/lib/api';
import { formatCashDate } from '@/lib/merchant/cash';
import type { HistoryFilter } from './stock-take-shared';

type Item = ResponseOf<'listStockTakes'>['items'][number];

/** The past counts: three summary cards and the list. A running count opens to continue, a finished one to read. */
export function StockTakeHistory({ items, filteredHistory, paged, wide, historyFilter, onFilter, onOpen }: {
  items: readonly Item[];
  filteredHistory: readonly Item[];
  paged: ReturnType<typeof useClientPagination<Item>>;
  wide: boolean;
  historyFilter: HistoryFilter;
  onFilter: (filter: HistoryFilter) => void;
  onOpen: (item: Item) => void;
}) {
  const finishedCount = items.filter((item) => item.status === 'selesai').length;
  const latestItem = items[0];

  return (
    <>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <AdminStatCard
          icon={ClipboardCheck}
          label="Total sesi"
          value={items.length}
          hint="Riwayat pemeriksaan stok"
          tone="primary"
          active={historyFilter === 'semua'}
          onClick={() => onFilter('semua')}
        />
        <AdminStatCard
          icon={CheckCircle2}
          label="Opname selesai"
          value={finishedCount}
          hint="Stok sudah disesuaikan"
          tone="success"
          active={historyFilter === 'selesai'}
          onClick={() => onFilter('selesai')}
        />
        <AdminStatCard
          icon={latestItem ? CalendarDays : Clock}
          label="Terakhir opname"
          value={latestItem ? formatCashDate(latestItem.date) : 'Belum ada'}
          hint={latestItem ? `${latestItem.countedCount} dari ${latestItem.lineCount} barang` : 'Mulai sesi pertama Anda'}
          tone="neutral"
        />
      </div>

      <section aria-labelledby="riwayat-opname" className="overflow-hidden rounded-2xl border bg-card shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b bg-card px-5 py-4">
          <div>
            <h2 id="riwayat-opname" className="text-base font-extrabold">Riwayat Stok Opname</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Pilih sesi untuk melihat hasil penyesuaian stok atau melanjutkan hitungan.
            </p>
          </div>
          <AdminTabs<HistoryFilter>
            ariaLabel="Filter riwayat stok opname"
            value={historyFilter}
            onChange={onFilter}
            items={[
              { id: 'semua', label: 'Semua', badge: items.length },
              { id: 'selesai', label: 'Selesai', badge: finishedCount },
              { id: 'berjalan', label: 'Berjalan', badge: items.length - finishedCount },
            ]}
          />
        </div>

        {filteredHistory.length === 0 ? (
          <div className="p-5">
            <StatusBlock
              kind="empty"
              title="Belum ada stok opname"
              description="Hitung barang di lapak dan cocokkan dengan catatan. Selisihnya mengoreksi stok."
            />
          </div>
        ) : wide ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <caption className="sr-only">Riwayat stok opname</caption>
              <thead className="border-b bg-surface">
                <tr>
                  <th scope="col" className="px-5 py-3 text-xs font-bold text-muted-foreground">Tanggal</th>
                  <th scope="col" className="px-5 py-3 text-xs font-bold text-muted-foreground">Progres Hitung</th>
                  <th scope="col" className="px-5 py-3 text-xs font-bold text-muted-foreground">Status</th>
                  <th scope="col" className="px-5 py-3 text-right text-xs font-bold text-muted-foreground">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {paged.pageItems.map((item) => {
                  const pct = item.lineCount > 0 ? Math.round((item.countedCount / item.lineCount) * 100) : 0;
                  return (
                    <tr key={item.id} className="transition-colors hover:bg-surface/80">
                      <td className="px-5 py-3 font-bold text-foreground">{formatCashDate(item.date)}</td>
                      <td className="px-5 py-3">
                        <div className="flex max-w-56 items-center gap-3">
                          <div className="h-2 flex-1 overflow-hidden rounded-full bg-surface" aria-hidden>
                            <div
                              className={item.status === 'selesai' ? 'h-full rounded-full bg-success' : 'h-full rounded-full bg-primary'}
                              style={{ width: `${Math.max(pct > 0 ? 6 : 0, pct)}%` }}
                            />
                          </div>
                          <span className="text-xs font-semibold tabular-nums text-muted-foreground whitespace-nowrap">
                            {item.countedCount}/{item.lineCount}
                          </span>
                        </div>
                      </td>
                      <td className="px-5 py-3">
                        <Badge tone={item.status === 'selesai' ? 'success' : 'warning'}>
                          {item.status === 'selesai' ? 'Selesai' : 'Berjalan'}
                        </Badge>
                      </td>
                      <td className="px-5 py-3 text-right">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={`Lihat stok opname ${formatCashDate(item.date)}`}
                          title={item.status === 'selesai' ? 'Lihat hasil' : 'Lanjutkan hitung'}
                          onClick={() => onOpen(item)}
                        >
                          <Eye aria-hidden className="size-4" />
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <ul className="divide-y">
            {paged.pageItems.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => onOpen(item)}
                  className="flex min-h-14 w-full cursor-pointer items-center justify-between gap-3 p-4 text-left hover:bg-surface focus-visible:outline-2 focus-visible:outline-ring"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-bold">{formatCashDate(item.date)}</span>
                      <Badge tone={item.status === 'selesai' ? 'success' : 'warning'}>
                        {item.status === 'selesai' ? 'Selesai' : 'Berjalan'}
                      </Badge>
                    </div>
                    <span className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                      <Package aria-hidden className="size-3.5" />
                      {item.countedCount} dari {item.lineCount} barang dihitung
                    </span>
                  </div>
                  <ChevronRight aria-hidden className="size-5 shrink-0 text-muted-foreground" />
                </button>
              </li>
            ))}
          </ul>
        )}

        {filteredHistory.length > 0 && (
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
          />
        )}
      </section>
    </>
  );
}
