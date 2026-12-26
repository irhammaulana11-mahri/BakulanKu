'use client';

import { canUse } from '@bakulanku/shared';
import { ArrowLeft, Plus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useClientPagination } from '@/components/admin/table-pagination';
import { useWide } from '@/components/admin/use-wide';
import { ErrorBlock } from '@/components/error-block';
import { FormError } from '@/components/form-error';
import { useMerchantStore } from '@/components/merchant/merchant-store';
import { PageHeader } from '@/components/merchant/page-header';
import { UpgradeHint } from '@/components/merchant/upgrade-hint';
import { Button } from '@/components/ui/button';
import { NoticeBadge } from '@/components/ui/notice-badge';
import { StatusBlock } from '@/components/ui/status-block';
import { api, errorMessage } from '@/lib/api';
import { storePlan } from '@/lib/merchant/access';
import { fetchAllProducts } from '@/lib/products/fetch';
import { useLoad } from '@/lib/use-load';
import { Counting } from './stock-take-counting';
import { StockTakeHistory } from './stock-take-history';
import { ResultDrawer } from './stock-take-result-drawer';
import type { HistoryFilter } from './stock-take-shared';

export function StockTakeScreen() {
  const { store } = useMerchantStore();
  const wide = useWide();
  const allowed = store.permissions.includes('stok.opname');
  const inPlan = canUse('stock_opname', storePlan(store));
  const enabled = allowed && inPlan;

  const [activeId, setActiveId] = useState<string | null>(null);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [historyFilter, setHistoryFilter] = useState<HistoryFilter>('semua');
  const [starting, setStarting] = useState(false);
  const [problem, setProblem] = useState<unknown>(null);
  const [notice, setNotice] = useState('');

  const list = useLoad(
    (signal) => api.request('listStockTakes', { params: { storeId: store.storeId }, query: { limit: 50 }, signal }),
    enabled ? store.storeId : null,
  );
  const products = useLoad((signal) => fetchAllProducts(store.storeId, signal), enabled ? `${store.storeId}:p` : null);
  const kinds = useMemo(() => new Map((products.data ?? []).map((p) => [p.id, p.kind === 'timbang'])), [products.data]);

  const items = useMemo(() => list.data?.items ?? [], [list.data?.items]);
  const running = items.find((item) => item.status === 'berjalan');
  const shownCountingId = activeId ?? running?.id ?? null;

  const take = useLoad(
    (signal) => api.request('getStockTake', { params: { storeId: store.storeId, stockTakeId: shownCountingId! }, signal }),
    shownCountingId ? `${store.storeId}:${shownCountingId}` : null,
  );
  const previewTake = useLoad(
    (signal) => api.request('getStockTake', { params: { storeId: store.storeId, stockTakeId: previewId! }, signal }),
    previewId ? `${store.storeId}:preview:${previewId}` : null,
  );

  const filteredHistory = useMemo(() => {
    if (historyFilter === 'semua') return items;
    return items.filter((item) => item.status === historyFilter);
  }, [items, historyFilter]);
  const pagedHistory = useClientPagination(filteredHistory, 10);

  async function start() {
    setStarting(true);
    setProblem(null);
    try {
      const created = await api.request('startStockTake', { params: { storeId: store.storeId }, body: {} });
      setActiveId(created.id);
      setProblem(null);
      setNotice('Sesi stok opname baru dimulai.');
      list.reload();
    } catch (error) {
      setProblem(error);
    } finally {
      setStarting(false);
    }
  }

  return (
    <main className="flex w-full flex-col gap-5 pb-24 lg:pb-6">
      <NoticeBadge message={notice} onDismiss={() => setNotice('')} />

      <PageHeader
        title="Stok opname"
        subtitle={`Cocokkan stok di catatan dengan jumlah fisik di ${store.name}.`}
        action={enabled && list.data && !shownCountingId ? (
          <Button type="button" loading={starting} onClick={start} className="gap-1.5">
            <Plus aria-hidden className="size-4" />
            Mulai stok opname
          </Button>
        ) : shownCountingId && activeId ? (
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setActiveId(null);
              list.reload();
            }}
            className="gap-1.5"
          >
            <ArrowLeft aria-hidden className="size-4" />
            Riwayat opname
          </Button>
        ) : undefined}
      />

      {!allowed ? (
        <StatusBlock kind="empty" title="Hanya untuk pemilik" description="Stok opname dilakukan oleh pemilik lapak." />
      ) : !inPlan ? (
        <UpgradeHint feature="stock_opname" title="Stok opname">Cocokkan stok di catatan dengan hitungan di lapak.</UpgradeHint>
      ) : (
        <>
          {list.error ? <ErrorBlock error={list.error} onRetry={list.reload} retrying={list.loading} /> : null}
          {!list.data && !list.error ? <StatusBlock kind="loading" title="Memuat…" /> : null}

          {list.data && !shownCountingId ? (
            <div className="space-y-5">
              {problem ? <FormError message={errorMessage(problem)} /> : null}

              <StockTakeHistory
                items={items}
                filteredHistory={filteredHistory}
                paged={pagedHistory}
                wide={wide}
                historyFilter={historyFilter}
                onFilter={(next) => {
                  setHistoryFilter(next);
                  pagedHistory.setPage(1);
                }}
                onOpen={(item) => {
                  if (item.status === 'berjalan') {
                    setActiveId(item.id);
                  } else {
                    setPreviewId(item.id);
                  }
                }}
              />
            </div>
          ) : null}

          {shownCountingId ? (
            <div className="space-y-4">
              {take.error ? <ErrorBlock error={take.error} onRetry={take.reload} retrying={take.loading} /> : null}
              {take.data?.status === 'berjalan' ? (
                <Counting
                  key={take.data.id}
                  take={take.data}
                  storeId={store.storeId}
                  kinds={kinds}
                  onNotice={setNotice}
                  onChanged={(next) => {
                    setActiveId(next.id);
                    take.setData(next);
                    list.reload();
                  }}
                  onFinished={(finished) => {
                    setActiveId(null);
                    setPreviewId(finished.id);
                    list.reload();
                  }}
                />
              ) : null}
              {!take.data && !take.error ? <StatusBlock kind="loading" title="Memuat hitungan…" /> : null}
              {problem ? <FormError message={errorMessage(problem)} /> : null}
            </div>
          ) : null}

          <ResultDrawer
            open={previewId !== null}
            onOpenChange={(next) => !next && setPreviewId(null)}
            take={previewTake.data}
            loading={previewTake.loading}
            error={previewTake.error}
            onRetry={previewTake.reload}
            retrying={previewTake.loading}
          />
        </>
      )}
    </main>
  );
}
