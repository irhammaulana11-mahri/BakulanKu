'use client';

import { MessageCircle } from 'lucide-react';
import { FormError } from '@/components/form-error';
import { Button } from '@/components/ui/button';
import { PreviewDrawer } from '@/components/ui/preview-drawer';
import type { ReceiptStoreMeta } from '@/lib/merchant/printer';
import type { Order } from '@/lib/orders/board';
import { PrinterStatusBar, ReceiptPrintActions, ThermalReceiptCard } from '../thermal-receipt';
import { pickupText } from './order-progress';

/** The receipt of an order in a drawer: print it, send it to a Bluetooth printer, or send it by WhatsApp. */
export function OrderReceiptDrawer({
  open, order, storeId, storeName, storeMeta, printError, receiptWhatsAppUrl, onOpenChange, onNotice, onPrintError,
}: {
  open: boolean;
  order: Order;
  storeId: string;
  storeName: string;
  storeMeta: ReceiptStoreMeta;
  printError: string;
  receiptWhatsAppUrl: () => string;
  onOpenChange: (open: boolean) => void;
  onNotice: (message: string) => void;
  onPrintError: (message: string) => void;
}) {
  return (
    <PreviewDrawer
      open={open}
      onOpenChange={onOpenChange}
      title={`Struk Pesanan #${order.number}`}
      subtitle={`${storeName} · ${order.buyerName}`}
      footer={(
        <div className="w-full space-y-2">
          <ReceiptPrintActions
            order={order}
            storeId={storeId}
            storeName={storeName}
            storeMeta={storeMeta}
            onBrowserPrint={() => onNotice('Jendela cetak struk dibuka.')}
            onBluetoothSuccess={() => onNotice('Struk dikirim ke printer Bluetooth.')}
            onError={onPrintError}
          />
          <Button asChild variant="outline" className="w-full gap-1.5">
            <a
              href={receiptWhatsAppUrl()}
              target="_blank"
              rel="noreferrer"
            >
              <MessageCircle aria-hidden className="size-4 text-success-strong" />
              Kirim struk via WhatsApp
            </a>
          </Button>
        </div>
      )}
    >
      <div className="space-y-4">
        <PrinterStatusBar storeId={storeId} />
        <FormError message={printError} />
        <ThermalReceiptCard
          order={order}
          storeId={storeId}
          storeName={storeName}
          storeMeta={storeMeta}
          extraMeta={[{ label: 'Ambil', value: pickupText(order) }]}
        />
      </div>
    </PreviewDrawer>
  );
}
