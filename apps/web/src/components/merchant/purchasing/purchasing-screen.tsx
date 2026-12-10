'use client';

import { canUse, formatRupiah } from '@bakulanku/shared';
import { ChevronRight, Plus } from 'lucide-react';
import { useState } from 'react';
import { ErrorBlock } from '@/components/error-block';
import { useMerchantStore } from '@/components/merchant/merchant-store';
import { PageHeader } from '@/components/merchant/page-header';
import { UpgradeHint } from '@/components/merchant/upgrade-hint';
import { ReasonSheet } from '@/components/merchant/cash/reason-sheet';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Sheet } from '@/components/ui/sheet';
import { StatusBlock } from '@/components/ui/status-block';
import { ApiError, api } from '@/lib/api';
import { storePlan } from '@/lib/merchant/access';
import { formatCashDate } from '@/lib/merchant/cash';
import { purchasable, type PurchaseSummary } from '@/lib/merchant/purchase';
import { useLoad } from '@/lib/use-load';
import { PurchaseSheet } from './purchase-sheet';

function Detail({ id, onClose, onVoid, canVoid }: { id: string; onClose: () => void; onVoid: () => void; canVoid: boolean }) {
  const { store } = useMerchantStore();
  const detail = useLoad((signal) => api.request('getPurchase', { params: { storeId: store.storeId, purchaseId: id }, signal }), `${store.storeId}:${id}`);
  const data = detail.data;
  return (
    <Sheet open onOpenChange={(open) => !open && onClose()} title="Rincian kulakan" description={data ? `${formatCashDate(data.date)}${data.supplier ? ` · ${data.supplier.name}` : ''}` : 'Memuat…'}
      footer={data && !data.voidedAt && canVoid ? <Button type="button" variant="outline" size="lg" className="w-full" onClick={onVoid}>Batalkan kulakan</Button> : undefined}>
      {detail.error ? <ErrorBlock error={detail.error} onRetry={detail.reload} retrying={detail.loading} /> : null}
      {data ? (
        <div className="flex flex-col gap-3">
          {data.voidedAt ? <Badge>Dibatalkan</Badge> : null}
          <ul className="flex flex-col gap-2">
            {data.items.map((item) => (
              <li key={item.productId} className="flex items-start justify-between gap-3 rounded-lg border bg-card p-3">
                <div><p className="font-bold">{item.productName}</p><p className="text-sm text-muted-foreground">{item.quantity.replace('.', ',')} {item.unit}</p></div>
                <p className="font-bold">{formatRupiah(item.cost)}</p>
              </li>
            ))}
          </ul>
          <p className="flex justify-between text-lg font-extrabold"><span>Total</span><span>{formatRupiah(data.total)}</span></p>
          {data.note ? <p className="text-sm text-muted-foreground">{data.note}</p> : null}
        </div>
      ) : null}
    </Sheet>
  );
}

export function PurchasingScreen() {
  const { store } = useMerchantStore();
  const allowed = store.permissions.includes('kulakan.catat');
  const canVoid = store.permissions.includes('kulakan.batalkan');
  const inPlan = canUse('purchasing', storePlan(store));
  const [adding, setAdding] = useState(false);
  const [viewing, setViewing] = useState<string | null>(null);
  const [voiding, setVoiding] = useState<string | null>(null);

  const enabled = allowed && inPlan;
  const list = useLoad((signal) => api.request('listPurchases', { params: { storeId: store.storeId }, query: { limit: 50 }, signal }), enabled ? store.storeId : null);
  const products = useLoad((signal) => api.request('listProducts', { params: { storeId: store.storeId }, query: { limit: 100 }, signal }), enabled ? `${store.storeId}:p` : null);
  const suppliers = useLoad((signal) => api.request('listSuppliers', { params: { storeId: store.storeId }, query: { limit: 100, includeInactive: 'false' }, signal }), enabled ? `${store.storeId}:s` : null);

  return (
    <main className="mx-auto flex max-w-md flex-col gap-4 px-4 pb-28">
      <PageHeader title="Kulakan" subtitle={store.name} backHref="/pedagang/lainnya" />
      {!allowed ? (
        <StatusBlock kind="empty" title="Akses kulakan dibatasi" description="Anda belum punya izin mencatat kulakan. Hubungi pemilik lapak." />
      ) : !inPlan ? (
        <UpgradeHint feature="purchasing" title="Catat kulakan">Catat belanja barang: stok bertambah dan harga modal dihitung otomatis.</UpgradeHint>
      ) : (
        <>
          <Button type="button" size="lg" onClick={() => setAdding(true)} disabled={!products.data || purchasable(products.data.items).length === 0}><Plus aria-hidden />Catat kulakan</Button>
          {products.data && purchasable(products.data.items).length === 0 ? (
            <StatusBlock kind="empty" title="Belum ada barang yang dicatat stoknya" description="Nyalakan pencatatan stok di pengaturan barang, lalu catat kulakannya di sini." />
          ) : null}
          {list.error ? <ErrorBlock error={list.error} onRetry={list.reload} retrying={list.loading} /> : null}
          {!list.data && !list.error ? <StatusBlock kind="loading" title="Memuat kulakan…" /> : null}
          {list.data && list.data.items.length === 0 ? (
            <StatusBlock kind="empty" title="Belum ada kulakan" description="Catat belanja barang Anda di sini. Stok dan uang keluar ikut tercatat." />
          ) : null}
          <ul className="flex flex-col gap-2">
            {list.data?.items.map((item: PurchaseSummary) => (
              <li key={item.id}>
                <button type="button" onClick={() => setViewing(item.id)} className="flex min-h-14 w-full items-center justify-between gap-3 rounded-lg border bg-card px-3 py-2 text-left focus-visible:outline-2 focus-visible:outline-ring">
                  <span>
                    <span className="block font-bold">{formatRupiah(item.total)}{item.voidedAt ? ' (dibatalkan)' : ''}</span>
                    <span className="block text-sm text-muted-foreground">{formatCashDate(item.date)} · {item.itemCount} barang{item.supplierName ? ` · ${item.supplierName}` : ''}</span>
                  </span>
                  <ChevronRight aria-hidden className="size-5 text-muted-foreground" />
                </button>
              </li>
            ))}
          </ul>
          <PurchaseSheet open={adding} onOpenChange={setAdding} storeId={store.storeId} products={purchasable(products.data?.items ?? [])}
            suppliers={suppliers.data?.items ?? []} onSaved={() => { list.reload(); products.reload(); suppliers.reload(); }} onSuppliersChanged={suppliers.reload} />
          {viewing ? <Detail id={viewing} onClose={() => setViewing(null)} canVoid={canVoid} onVoid={() => { setVoiding(viewing); setViewing(null); }} /> : null}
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
