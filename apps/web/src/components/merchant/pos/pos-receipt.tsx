'use client';

import { formatQuantity, formatRupiah } from '@bakulanku/shared';
import { Printer, Tag } from 'lucide-react';
import { useState } from 'react';
import { ErrorBlock } from '@/components/error-block';
import { Button } from '@/components/ui/button';
import { StatusBlock } from '@/components/ui/status-block';
import { api } from '@/lib/api';
import { loadPrinterSettings, printLaundryTag } from '@/lib/merchant/printer';
import { useLoad } from '@/lib/use-load';
import { useMerchantStore } from '../merchant-store';
import { PageHeader } from '../page-header';

// Asia/Jakarta, like the printed receipt (lib/merchant/printer.ts): the screen must not follow the phone's own zone.
const when = new Intl.DateTimeFormat('id-ID', { dateStyle: 'long', timeStyle: 'short', timeZone: 'Asia/Jakarta' });

/** A receipt that prints on a thermal printer or an ordinary page: the rest of the screen is hidden when printing (see globals.css). */
export function PosReceipt({ orderId }: { orderId: string }) {
  const { store } = useMerchantStore();
  const loaded = useLoad((signal) => api.request('getMerchantOrder', { params: { storeId: store.storeId, orderId }, signal }), `${store.storeId}:${orderId}`);
  const order = loaded.data;
  const [printingTag, setPrintingTag] = useState(false);

  let body;
  if (loaded.error) body = <ErrorBlock error={loaded.error} onRetry={loaded.reload} retrying={loaded.loading} />;
  else if (!order) body = <StatusBlock kind="loading" title="Memuat struk…" />;
  else if (order.source !== 'kasir') body = <StatusBlock kind="error" title="Bukan penjualan Kasir" description="Struk hanya untuk penjualan di Kasir." />;
  else {
    const lines = order.items.filter((item) => item.status === 'tersedia');
    const paidAt = order.history.find((h) => h.status === 'selesai')?.at ?? order.createdAt;
    const footer = loadPrinterSettings(store.storeId).footerNote.trim();
    body = (
      <article aria-label={`Struk penjualan ${order.number}`} className="mx-auto w-full max-w-[80mm] rounded-2xl border border-border bg-card p-5 text-sm shadow-card print:max-w-none print:rounded-none print:border-0 print:p-0 print:text-black print:shadow-none">
        <div className="space-y-1 text-center">
          <p className="text-lg font-extrabold tracking-tight text-foreground">{store.name}</p>
          <p className="text-xs text-muted-foreground print:text-black">{when.format(new Date(paidAt))} WIB</p>
          <p className="text-xs font-semibold text-muted-foreground print:text-black">Penjualan #{order.number}</p>
          {order.buyerName && order.buyerName !== 'Pembeli di lapak' && (
            <p className="text-xs font-bold text-foreground print:text-black">Pemesan: {order.buyerName}</p>
          )}
          {order.itemPieceCount != null && (
            <p className="text-xs font-bold text-foreground print:text-black">Jumlah potong: {order.itemPieceCount} potong</p>
          )}
          {order.pickupAt && (
            <p className="text-xs text-muted-foreground print:text-black">Estimasi selesai: {when.format(new Date(order.pickupAt))} WIB</p>
          )}
          {order.status === 'dibatalkan' && <p className="mt-1 font-extrabold uppercase text-destructive">Dibatalkan</p>}
        </div>
        <ul className="mt-4 flex flex-col gap-2 border-y border-dashed border-border py-3.5">
          {lines.map((item) => (
            <li key={item.id} className="space-y-0.5">
              <p className="font-bold break-words text-foreground">{item.productName}</p>
              <p className="flex justify-between gap-2 text-xs text-muted-foreground tabular-nums print:text-black">
                <span>{formatQuantity(item.finalQuantity ?? item.requestedQuantity, item.unit)} × {formatRupiah(item.unitPrice)}</span>
                <span className="font-bold text-foreground print:text-black">{formatRupiah(item.finalSubtotal ?? item.estimatedSubtotal)}</span>
              </p>
            </li>
          ))}
        </ul>
        <p className="mt-4 flex items-center justify-between gap-2 text-lg font-extrabold tabular-nums text-foreground">
          <span>Total</span><span>{formatRupiah(order.finalTotal ?? order.estimatedTotal)}</span>
        </p>
        {footer && <p className="mt-4 whitespace-pre-line pb-8 text-center text-xs text-muted-foreground print:text-black">{footer}</p>}
      </article>
    );
  }

  return (
    <main className="mx-auto max-w-md px-4 pb-24 print:max-w-none print:p-0">
      <div data-no-print>
        <PageHeader title="Struk" backHref="/pedagang/kasir/riwayat" />
      </div>
      {body}
      {order && order.source === 'kasir' && (
        <div data-no-print className="mt-4 flex flex-col gap-2">
          <Button size="lg" className="w-full" onClick={() => window.print()}><Printer aria-hidden />Cetak struk</Button>
          <Button
            type="button"
            variant="outline"
            size="lg"
            loading={printingTag}
            onClick={async () => {
              setPrintingTag(true);
              try {
                await printLaundryTag(order, store.name, loadPrinterSettings(store.storeId));
              } finally {
                setPrintingTag(false);
              }
            }}
            className="w-full gap-1.5"
          >
            {!printingTag && <Tag aria-hidden className="size-4 text-primary-strong" />}
            Cetak Tag Keranjang
          </Button>
        </div>
      )}
    </main>
  );
}
