'use client';

import { formatQuantity, formatRupiah } from '@bakulanku/shared';
import { Bluetooth, CheckCircle2, Printer, Settings2, Tag } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  isBluetoothSupported,
  loadPrinterSettings,
  printLaundryTag,
  printReceiptBluetooth,
  printReceiptBrowser,
  type ReceiptStoreMeta,
} from '@/lib/merchant/printer';
import type { Order } from '@/lib/orders/board';

const receiptDateTime = new Intl.DateTimeFormat('id-ID', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Asia/Jakarta',
});

export function PrinterStatusBar({ storeId }: { storeId: string }) {
  const printer = loadPrinterSettings(storeId);
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-surface px-3.5 py-2.5 text-xs">
      <span className="inline-flex items-center gap-1.5 font-semibold text-foreground">
        <CheckCircle2 aria-hidden className="size-3.5 text-primary-strong" />
        {printer.deviceName ? `Printer: ${printer.deviceName} (${printer.paperWidth})` : `Kertas ${printer.paperWidth} · Browser Print`}
      </span>
      <Link
        href="/pedagang/lainnya?tab=printer"
        className="inline-flex items-center gap-1 font-bold text-primary-strong underline-offset-4 hover:underline"
      >
        <Settings2 aria-hidden className="size-3.5" />
        Atur printer
      </Link>
    </div>
  );
}

export function ThermalReceiptCard({
  order,
  storeId,
  storeName,
  storeMeta,
  extraMeta,
}: {
  order: Order;
  storeId: string;
  storeName: string;
  storeMeta?: ReceiptStoreMeta;
  extraMeta?: { label: string; value: string }[];
}) {
  const printer = loadPrinterSettings(storeId);
  const soldItems = order.items.filter((i) => i.status === 'tersedia');
  const locationText = [storeMeta?.marketName, storeMeta?.stall ? storeMeta.stall : null].filter(Boolean).join(' · ');

  return (
    <div className="mx-auto max-w-sm rounded-2xl border border-dashed border-border bg-card p-5 font-mono text-xs shadow-xs">
      <div className="space-y-0.5 text-center">
        <p className="text-sm font-extrabold uppercase tracking-wide">{storeName}</p>
        {locationText && <p className="text-muted-foreground">{locationText}</p>}
        {storeMeta?.slug && <p className="text-muted-foreground">/{storeMeta.slug}</p>}
        {order.status === 'dibatalkan' && <p className="pt-1 font-extrabold uppercase text-destructive">Dibatalkan</p>}
      </div>

      <div className="my-3 border-t border-dashed border-border" />

      <dl className="space-y-1 text-[11px]">
        <div className="flex justify-between gap-2">
          <dt className="text-muted-foreground">No. Struk</dt>
          <dd className="font-bold text-foreground">{order.code ? `#${order.number} (${order.code})` : `#${order.number}`}</dd>
        </div>
        <div className="flex justify-between gap-2">
          <dt className="text-muted-foreground">Tanggal</dt>
          <dd className="tabular-nums text-foreground">{receiptDateTime.format(new Date(order.createdAt))} WIB</dd>
        </div>
        <div className="flex justify-between gap-2">
          <dt className="text-muted-foreground">Pelanggan</dt>
          <dd className="font-bold text-foreground">{order.buyerName}</dd>
        </div>
        {order.buyerPhone && order.buyerPhone !== '-' && (
          <div className="flex justify-between gap-2">
            <dt className="text-muted-foreground">No. WA</dt>
            <dd className="tabular-nums text-foreground">{order.buyerPhone}</dd>
          </div>
        )}
        <div className="flex justify-between gap-2">
          <dt className="text-muted-foreground">Pembayaran</dt>
          <dd className="text-foreground">{order.paymentMethod === 'qris' ? 'Bayar di muka' : 'Bayar saat ambil'}</dd>
        </div>
        {order.itemPieceCount != null && (
          <div className="flex justify-between gap-2">
            <dt className="text-muted-foreground">Jumlah potong</dt>
            <dd className="font-bold tabular-nums text-foreground">{order.itemPieceCount} potong</dd>
          </div>
        )}
        {order.pickupAt && (
          <div className="flex justify-between gap-2">
            <dt className="text-muted-foreground">Estimasi selesai</dt>
            <dd className="tabular-nums text-foreground">{receiptDateTime.format(new Date(order.pickupAt))} WIB</dd>
          </div>
        )}
        {extraMeta?.map((row) => (
          <div key={row.label} className="flex justify-between gap-2">
            <dt className="text-muted-foreground">{row.label}</dt>
            <dd className="text-right text-foreground">{row.value}</dd>
          </div>
        ))}
      </dl>

      <div className="my-3 border-t border-dashed border-border" />

      <ul className="space-y-2">
        {soldItems.map((line) => (
          <li key={line.id}>
            <p className="font-bold text-foreground">{line.productName}</p>
            <div className="flex items-center justify-between gap-2 text-muted-foreground">
              <span>
                {formatQuantity(line.finalQuantity || line.requestedQuantity, line.unit)} × {formatRupiah(line.unitPrice)}
              </span>
              <span className="font-bold tabular-nums text-foreground">
                {formatRupiah(line.finalSubtotal ?? line.estimatedSubtotal)}
              </span>
            </div>
          </li>
        ))}
      </ul>

      <div className="my-3 border-t border-dashed border-border" />

      <div className="flex items-center justify-between text-sm font-extrabold">
        <span>TOTAL</span>
        <span className="tabular-nums">{formatRupiah(order.finalTotal ?? order.estimatedTotal)}</span>
      </div>

      {order.note ? <p className="mt-2 text-[11px] text-muted-foreground">Catatan: {order.note}</p> : null}

      {printer.footerNote.trim() ? (
        <>
          <div className="my-3 border-t border-dashed border-border" />
          <p className="whitespace-pre-line text-center text-[11px] text-muted-foreground">{printer.footerNote.trim()}</p>
        </>
      ) : null}
    </div>
  );
}

export function ReceiptPrintActions({
  order,
  storeId,
  storeName,
  storeMeta,
  onBrowserPrint,
  onBluetoothSuccess,
  onError,
}: {
  order: Order;
  storeId: string;
  storeName: string;
  storeMeta?: ReceiptStoreMeta;
  onBrowserPrint?: () => void;
  onBluetoothSuccess?: () => void;
  onError?: (message: string) => void;
}) {
  const [printingBt, setPrintingBt] = useState(false);
  const [printingTag, setPrintingTag] = useState(false);

  return (
    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
      <Button
        type="button"
        onClick={() => {
          printReceiptBrowser(order, storeName, loadPrinterSettings(storeId), storeMeta);
          onBrowserPrint?.();
        }}
        className="gap-1.5"
      >
        <Printer aria-hidden className="size-4" />
        Cetak via Browser
      </Button>
      <Button
        type="button"
        variant="outline"
        loading={printingBt}
        disabled={!isBluetoothSupported()}
        onClick={async () => {
          setPrintingBt(true);
          onError?.('');
          try {
            await printReceiptBluetooth(order, storeName, loadPrinterSettings(storeId), storeMeta);
            onBluetoothSuccess?.();
          } catch (err) {
            onError?.(err instanceof Error ? err.message : 'Gagal mencetak ke printer Bluetooth.');
          } finally {
            setPrintingBt(false);
          }
        }}
        className="gap-1.5 border border-border bg-card text-foreground hover:bg-surface"
      >
        {!printingBt && <Bluetooth aria-hidden className="size-4" />}
        Cetak Bluetooth
      </Button>
      <Button
        type="button"
        variant="outline"
        loading={printingTag}
        onClick={async () => {
          setPrintingTag(true);
          onError?.('');
          try {
            await printLaundryTag(order, storeName, loadPrinterSettings(storeId));
          } catch (err) {
            onError?.(err instanceof Error ? err.message : 'Gagal mencetak tag keranjang.');
          } finally {
            setPrintingTag(false);
          }
        }}
        className="gap-1.5 border border-border bg-card text-foreground hover:bg-surface sm:col-span-2"
      >
        {!printingTag && <Tag aria-hidden className="size-4 text-primary-strong" />}
        Cetak Tag Keranjang
      </Button>
    </div>
  );
}
