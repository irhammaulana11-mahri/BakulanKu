import type { Product } from '@/lib/products/list';
import type { PosBill } from '@/lib/pos/bill';
import type { PricedLine } from '@/lib/pos/sale';
import { PosBillCatalogSheet } from './pos-bill-catalog-sheet';
import { PosBillDetail } from './pos-bill-detail';
import { PosSaveToBillSheet } from './pos-save-to-bill-sheet';

export type BillCatalogMode = null | { kind: 'new-bill' } | { kind: 'add-to-bill'; bill: PosBill };

/** The three sheets that work with open bills: save the cart to a bill, pick goods for a bill, and the bill itself. */
export function PosBillSheets({
  storeId, storeName, canCredit, products, lines, total, openBills, maxBills,
  savingToBillOpen, onSavingToBillOpenChange, billCatalogMode, onBillCatalogModeChange,
  selectedBill, selectedBillOpen, onSelectedBillIdChange,
  onSavedToBill, onBillCatalogSaved, onBillClosed, onReload,
}: {
  storeId: string;
  storeName: string;
  canCredit: boolean;
  products: Product[];
  lines: PricedLine[];
  total: number;
  openBills: PosBill[];
  maxBills: number;
  savingToBillOpen: boolean;
  onSavingToBillOpenChange: (open: boolean) => void;
  billCatalogMode: BillCatalogMode;
  onBillCatalogModeChange: (mode: BillCatalogMode) => void;
  selectedBill: PosBill | null;
  selectedBillOpen: boolean;
  onSelectedBillIdChange: (id: string | null) => void;
  onSavedToBill: (message: string) => void;
  onBillCatalogSaved: (message: string, reopenBillId?: string) => void;
  onBillClosed: (message: string) => void;
  onReload: () => void;
}) {
  return (
    <>
      <PosSaveToBillSheet
        open={savingToBillOpen}
        onOpenChange={onSavingToBillOpenChange}
        storeId={storeId}
        lines={lines}
        total={total}
        openBills={openBills}
        maxBills={maxBills}
        onDone={onSavedToBill}
        onReloadBills={onReload}
      />

      <PosBillCatalogSheet
        mode={billCatalogMode}
        onClose={() => onBillCatalogModeChange(null)}
        storeId={storeId}
        products={products}
        onSaved={onBillCatalogSaved}
        onReloadBills={onReload}
      />

      <PosBillDetail
        bill={selectedBill}
        open={selectedBillOpen}
        onOpenChange={(open) => { if (!open) onSelectedBillIdChange(null); }}
        storeId={storeId}
        storeName={storeName}
        canCredit={canCredit}
        onAddItems={(bill) => {
          onSelectedBillIdChange(null);
          onBillCatalogModeChange({ kind: 'add-to-bill', bill });
        }}
        onBillUpdated={onReload}
        onBillClosed={onBillClosed}
        onReloadBills={onReload}
      />
    </>
  );
}
