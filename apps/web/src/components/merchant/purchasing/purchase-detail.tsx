import { formatRupiah } from '@bakulanku/shared';
import { ErrorBlock } from '@/components/error-block';
import { useMerchantStore } from '@/components/merchant/merchant-store';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { PreviewDrawer } from '@/components/ui/preview-drawer';
import { StatusBlock } from '@/components/ui/status-block';
import { api } from '@/lib/api';
import { formatCashDate } from '@/lib/merchant/cash';
import { useLoad } from '@/lib/use-load';

export function PurchaseDetail({ id, onClose, onVoid, canVoid }: { id: string; onClose: () => void; onVoid: () => void; canVoid: boolean }) {
  const { store } = useMerchantStore();
  const detail = useLoad((signal) => api.request('getPurchase', { params: { storeId: store.storeId, purchaseId: id }, signal }), `${store.storeId}:${id}`);
  const data = detail.data;
  return (
    <PreviewDrawer
      open
      onOpenChange={(open) => !open && onClose()}
      title="Rincian kulakan"
      subtitle={data ? `${formatCashDate(data.date)}${data.supplier ? ` · ${data.supplier.name}` : ''}` : 'Memuat…'}
      footer={(
        <div className={data && !data.voidedAt && canVoid ? 'grid w-full grid-cols-2 gap-2.5' : 'flex w-full justify-end'}>
          <Button type="button" variant="outline" onClick={onClose}>
            Tutup
          </Button>
          {data && !data.voidedAt && canVoid ? (
            <Button type="button" variant="destructive" onClick={onVoid}>
              Batalkan kulakan
            </Button>
          ) : null}
        </div>
      )}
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
