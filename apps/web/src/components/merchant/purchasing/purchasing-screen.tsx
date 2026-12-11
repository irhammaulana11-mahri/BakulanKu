'use client';

import { canUse, formatRupiah } from '@bakulanku/shared';
import { ChevronRight, Eye, PackagePlus, Plus, Receipt, Users } from 'lucide-react';
import { useMemo, useState } from 'react';
import { AdminStatCard } from '@/components/admin/stat-card';
import { TablePagination, useClientPagination } from '@/components/admin/table-pagination';
import { useWide } from '@/components/admin/use-wide';
import { ErrorBlock } from '@/components/error-block';
import { useMerchantStore } from '@/components/merchant/merchant-store';
import { PageHeader } from '@/components/merchant/page-header';
import { UpgradeHint } from '@/components/merchant/upgrade-hint';
import { ReasonSheet } from '@/components/merchant/cash/reason-sheet';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { NoticeBadge } from '@/components/ui/notice-badge';
import { PreviewDrawer } from '@/components/ui/preview-drawer';
import { StatusBlock } from '@/components/ui/status-block';
import { TextField } from '@/components/ui/text-field';
import { ApiError, api } from '@/lib/api';
import { storePlan } from '@/lib/merchant/access';
import { fetchAllProducts } from '@/lib/products/fetch';
import { formatCashDate } from '@/lib/merchant/cash';
import { purchasable, type PurchaseSummary } from '@/lib/merchant/purchase';
import { useLoad } from '@/lib/use-load';
import { PurchaseSheet } from './purchase-sheet';

function Detail({ id, onClose, onVoid, canVoid }: { id: string; onClose: () => void; onVoid: () => void; canVoid: boolean }) {
  const { store } = useMerchantStore();
  const detail = useLoad((signal) => api.request('getPurchase', { params: { storeId: store.storeId, purchaseId: id }, signal }), `${store.storeId}:${id}`);
  const data = detail.data;
  return (
    <PreviewDrawer
      open
      onOpenChange={(open) => !open && onClose()}
      title="Rincian kulakan"
      subtitle={data ? `${formatCashDate(data.date)}${data.supplier ? ` · ${data.supplier.name}` : ''}` : 'Memuat…'}
      footer={
        data && !data.voidedAt && canVoid ? (
          <div className="flex justify-end">
            <Button
              type="button"
              variant="ghost"
              onClick={onVoid}
              className="w-full border border-border bg-card text-destructive hover:bg-surface sm:w-auto"
            >
              Batalkan kulakan
            </Button>
          </div>
        ) : undefined
      }
    >
      {detail.error ? <ErrorBlock error={detail.error} onRetry={detail.reload} retrying={detail.loading} /> : null}
      {detail.loading && !data ? <StatusBlock kind="loading" title="Memuat rincian kulakan…" /> : null}
      {data ? (
        <div className="flex flex-col gap-4">
          {data.voidedAt ? <Badge tone="warning">Dibatalkan</Badge> : null}
          <ul className="divide-y rounded-2xl border bg-card">
            {data.items.map((item) => (
              <li key={item.productId} className="flex items-start justify-between gap-3 px-4 py-3">
                <div>
                  <p className="font-bold text-foreground">{item.productName}</p>
                  <p className="text-xs text-muted-foreground">{item.quantity.replace('.', ',')} {item.unit}</p>
                </div>
                <p className="font-bold tabular-nums">{formatRupiah(item.cost)}</p>
              </li>
            ))}
          </ul>
          <div className="flex items-center justify-between rounded-xl bg-surface px-4 py-3 text-base font-extrabold">
            <span>Total kulakan</span>
            <span className="tabular-nums">{formatRupiah(data.total)}</span>
          </div>
          {data.note ? <p className="text-sm text-muted-foreground">{data.note}</p> : null}
        </div>
      ) : null}
    </PreviewDrawer>
  );
}

export function PurchasingScreen() {
  const { store } = useMerchantStore();
  const wide = useWide();
  const allowed = store.permissions.includes('kulakan.catat');
  const canVoid = store.permissions.includes('kulakan.batalkan');
  const inPlan = canUse('purchasing', storePlan(store));
  const [adding, setAdding] = useState(false);
  const [viewing, setViewing] = useState<string | null>(null);
  const [voiding, setVoiding] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [notice, setNotice] = useState('');

  const enabled = allowed && inPlan;
  const list = useLoad((signal) => api.request('listPurchases', { params: { storeId: store.storeId }, query: { limit: 50 }, signal }), enabled ? store.storeId : null);
  const products = useLoad((signal) => fetchAllProducts(store.storeId, signal), enabled ? `${store.storeId}:p` : null);
  const suppliers = useLoad((signal) => api.request('listSuppliers', { params: { storeId: store.storeId }, query: { limit: 100, includeInactive: 'false' }, signal }), enabled ? `${store.storeId}:s` : null);

  const rawItems = list.data?.items;
  const filtered = useMemo(() => {
    const items = rawItems ?? [];
    const needle = search.trim().toLowerCase();
    if (!needle) return items;
    return items.filter(
      (item) =>
        (item.supplierName ?? '').toLowerCase().includes(needle)
        || formatCashDate(item.date).toLowerCase().includes(needle),
    );
  }, [rawItems, search]);

  const paged = useClientPagination(filtered, 10);
  const activeItems = filtered.filter((item) => !item.voidedAt);
  const activeTotal = activeItems.reduce((sum, item) => sum + item.total, 0);

  return (
    <main className="flex w-full flex-col gap-5 pb-24 lg:pb-6">
      <NoticeBadge message={notice} onDismiss={() => setNotice('')} />

      <PageHeader
        title="Kulakan"
        subtitle={`Catat belanja stok barang dan hitung harga modal otomatis untuk ${store.name}.`}
        backHref="/pedagang/lainnya"
        action={enabled ? (
          <Button
            type="button"
            onClick={() => setAdding(true)}
            disabled={!products.data || purchasable(products.data).length === 0}
            className="gap-1.5"
          >
            <Plus aria-hidden className="size-4" />
            Catat kulakan
          </Button>
        ) : undefined}
      />

      {!allowed ? (
        <StatusBlock kind="empty" title="Akses kulakan dibatasi" description="Anda belum punya izin mencatat kulakan. Hubungi pemilik lapak." />
      ) : !inPlan ? (
        <UpgradeHint feature="purchasing" title="Catat kulakan">Catat belanja barang: stok bertambah dan harga modal dihitung otomatis.</UpgradeHint>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <AdminStatCard icon={PackagePlus} label="Catatan kulakan" value={activeItems.length} hint="Transaksi aktif" tone="primary" />
            <AdminStatCard icon={Receipt} label="Total belanja" value={formatRupiah(activeTotal)} hint="Sesuai daftar dimuat" tone="warning" />
            <AdminStatCard icon={Users} label="Supplier aktif" value={suppliers.data?.items.length ?? 0} hint="Pemasok terdaftar" tone="neutral" />
          </div>

          {products.data && purchasable(products.data).length === 0 ? (
            <StatusBlock kind="empty" title="Belum ada barang yang dicatat stoknya" description="Nyalakan pencatatan stok di pengaturan barang, lalu catat kulakannya di sini." />
          ) : null}

          <div className="overflow-hidden rounded-2xl border bg-card shadow-card">
            <div className="flex flex-wrap items-end justify-between gap-3 border-b bg-card p-4">
              <div className="w-full sm:max-w-xs">
                <TextField
                  subtle
                  label="Cari kulakan"
                  type="search"
                  placeholder="Nama supplier atau tanggal…"
                  value={search}
                  onChange={(event) => {
                    setSearch(event.target.value);
                    paged.setPage(1);
                  }}
                />
              </div>
            </div>

            {list.error ? (
              <div className="p-4">
                <ErrorBlock error={list.error} onRetry={list.reload} retrying={list.loading} />
              </div>
            ) : !list.data ? (
              <div className="p-4">
                <StatusBlock kind="loading" title="Memuat kulakan…" />
              </div>
            ) : filtered.length === 0 ? (
              <div className="p-5">
                <StatusBlock
                  kind="empty"
                  title={search.trim() ? 'Kulakan tidak ditemukan' : 'Belum ada kulakan'}
                  description={search.trim() ? 'Coba kata pencarian yang lain.' : 'Catat belanja barang Anda di sini. Stok dan uang keluar ikut tercatat.'}
                />
              </div>
            ) : wide ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left">
                  <caption className="sr-only">Daftar riwayat kulakan</caption>
                  <thead className="border-b bg-surface">
                    <tr>
                      <th scope="col" className="px-5 py-3 text-xs font-bold uppercase tracking-wider text-muted-foreground">Tanggal</th>
                      <th scope="col" className="px-5 py-3 text-xs font-bold uppercase tracking-wider text-muted-foreground">Supplier</th>
                      <th scope="col" className="px-5 py-3 text-xs font-bold uppercase tracking-wider text-muted-foreground">Barang</th>
                      <th scope="col" className="px-5 py-3 text-xs font-bold uppercase tracking-wider text-muted-foreground">Status</th>
                      <th scope="col" className="px-5 py-3 text-right text-xs font-bold uppercase tracking-wider text-muted-foreground">Total</th>
                      <th scope="col" className="px-5 py-3 text-right text-xs font-bold uppercase tracking-wider text-muted-foreground">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {paged.pageItems.map((item: PurchaseSummary) => (
                      <tr key={item.id} className="transition-colors hover:bg-surface/80">
                        <td className="px-5 py-3 font-semibold whitespace-nowrap">{formatCashDate(item.date)}</td>
                        <td className="px-5 py-3 text-sm">{item.supplierName ?? <span className="text-muted-foreground">-</span>}</td>
                        <td className="px-5 py-3 text-sm tabular-nums">{item.itemCount} barang</td>
                        <td className="px-5 py-3 whitespace-nowrap">
                          <Badge tone={item.voidedAt ? 'warning' : 'success'}>
                            {item.voidedAt ? 'Dibatalkan' : 'Tercatat'}
                          </Badge>
                        </td>
                        <td className="px-5 py-3 text-right text-sm font-extrabold tabular-nums whitespace-nowrap">
                          {formatRupiah(item.total)}
                        </td>
                        <td className="px-5 py-3 text-right">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            aria-label="Lihat rincian kulakan"
                            title="Lihat rincian"
                            onClick={() => setViewing(item.id)}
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
                {paged.pageItems.map((item: PurchaseSummary) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => setViewing(item.id)}
                      className="flex min-h-14 w-full cursor-pointer items-center justify-between gap-3 p-4 text-left hover:bg-surface focus-visible:outline-2 focus-visible:outline-ring"
                    >
                      <span>
                        <span className="block font-bold tabular-nums">
                          {formatRupiah(item.total)}{item.voidedAt ? ' (dibatalkan)' : ''}
                        </span>
                        <span className="block text-xs text-muted-foreground">
                          {formatCashDate(item.date)} · {item.itemCount} barang{item.supplierName ? ` · ${item.supplierName}` : ''}
                        </span>
                      </span>
                      <ChevronRight aria-hidden className="size-5 text-muted-foreground" />
                    </button>
                  </li>
                ))}
              </ul>
            )}

            {filtered.length > 0 && (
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
          </div>

          <PurchaseSheet
            open={adding}
            onOpenChange={setAdding}
            storeId={store.storeId}
            products={purchasable(products.data ?? [])}
            suppliers={suppliers.data?.items ?? []}
            onSaved={() => {
              setNotice('Kulakan berhasil dicatat.');
              list.reload();
              products.reload();
              suppliers.reload();
            }}
            onSuppliersChanged={suppliers.reload}
          />

          {viewing ? (
            <Detail
              id={viewing}
              onClose={() => setViewing(null)}
              canVoid={canVoid}
              onVoid={() => {
                setVoiding(viewing);
                setViewing(null);
              }}
            />
          ) : null}

          <ReasonSheet
            open={voiding !== null}
            onOpenChange={(open) => !open && setVoiding(null)}
            title="Batalkan kulakan?"
            description="Stok, pengeluaran, dan uang keluar dibalik. Tidak bisa bila sebagian barangnya sudah terjual."
            label="Alasan pembatalan"
            placeholder="Contoh: Barang tidak jadi dikirim"
            submitLabel="Ya, batalkan kulakan"
            onSubmitReason={async (reason) => {
              if (!voiding) return;
              try {
                await api.request('voidPurchase', { params: { storeId: store.storeId, purchaseId: voiding }, body: { reason } });
                setNotice('Kulakan berhasil dibatalkan.');
                list.reload();
                products.reload();
              } catch (error) {
                if (error instanceof ApiError && error.status === 409) list.reload();
                throw error;
              }
            }}
          />
        </>
      )}
    </main>
  );
}
