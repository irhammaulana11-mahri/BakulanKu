'use client';

import { FormError } from '@/components/form-error';
import { PrinterStatusBar, ReceiptPrintActions, ThermalReceiptCard } from '@/components/merchant/thermal-receipt';
import { Button } from '@/components/ui/button';
import { PreviewDrawer } from '@/components/ui/preview-drawer';
import type { ReceiptStoreMeta } from '@/lib/merchant/printer';
import type { SaleItem } from './pos-history-shared';

const fullDate = new Intl.DateTimeFormat('id-ID', { dateStyle: 'long', timeStyle: 'short' });

/** The receipt of one sale, with print buttons. Closed while `sale` is null. */
export function PosSalePreviewDrawer({ sale, storeId, storeName, storeMeta, printError, onNotice, onPrintError, onClose }: {
  sale: SaleItem | null;
  storeId: string;
  storeName: string;
  storeMeta: ReceiptStoreMeta;
  printError: string;
  onNotice: (message: string) => void;
  onPrintError: (message: string) => void;
  onClose: () => void;
}) {
  return (
    <PreviewDrawer
      open={sale !== null}
      onOpenChange={(open) => !open && onClose()}
      title={sale ? `Struk Penjualan #${sale.number}` : 'Struk'}
      subtitle={sale ? `${storeName} · ${fullDate.format(new Date(sale.createdAt))}` : undefined}
      footer={sale ? (
        <div className="w-full space-y-2">
          <ReceiptPrintActions
            order={sale}
            storeId={storeId}
            storeName={storeName}
            storeMeta={storeMeta}
            onBrowserPrint={() => onNotice('Jendela cetak struk dibuka.')}
            onBluetoothSuccess={() => onNotice('Struk dikirim ke printer Bluetooth.')}
            onError={onPrintError}
          />
          <Button
            type="button"
            variant="outline"
            onClick={onClose}
            className="w-full border border-border bg-card text-foreground hover:bg-surface"
          >
            Tutup
          </Button>
        </div>
      ) : undefined}
    >
      {sale && (
        <div className="space-y-4">
          <PrinterStatusBar storeId={storeId} />
          <FormError message={printError} />
          <ThermalReceiptCard
            order={sale}
            storeId={storeId}
            storeName={storeName}
            storeMeta={storeMeta}
          />
        </div>
      )}
    </PreviewDrawer>
  );
}
