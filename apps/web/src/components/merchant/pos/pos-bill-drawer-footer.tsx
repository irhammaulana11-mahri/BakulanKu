import type { ReceiptStoreMeta } from '@/lib/merchant/printer';
import { formatBillAge, type PosBill } from '@/lib/pos/bill';
import { PosBillDetailFooter, PosBillPayFooter, PosBillReceiptFooter } from './pos-bill-footers';
import { needsReload } from './pos-bill-errors';
import type { PosBillReceipt } from './pos-bill-steps';

export type PosBillStep = 'detail' | 'pay' | 'receipt';

/** Title and subtitle of the bill drawer for the current step. */
export function billDrawerHeading(args: {
  step: PosBillStep;
  receipt: PosBillReceipt | null;
  activeBill: PosBill | null;
  billLabel: string;
  yesterday: boolean;
}) {
  const { step, receipt, activeBill, billLabel, yesterday } = args;
  const title =
    step === 'receipt' && receipt
      ? `Penjualan #${receipt.order.number} selesai`
      : step === 'pay'
        ? `Bayar bill ${billLabel}`
        : `Bill ${billLabel}`;
  const subtitle =
    step === 'receipt' || !activeBill
      ? undefined
      : `#${activeBill.number} · Dibuka ${formatBillAge(activeBill.createdAt)}${yesterday ? ' · Dari kemarin' : ''}`;
  return { title, subtitle };
}

/** The footer of the bill drawer: detail actions, payment buttons, or the receipt actions. */
export function PosBillDrawerFooter({
  step, receipt, storeId, storeName, storeMeta, billLabel, billNumber, hasBill, activeCount, total,
  payFailure, refreshingPay, paying, payBlocked, cancellingItem,
  onPrintError, onBillClosed, onReloadPay, onPay, onBackToDetail, onAddItems, onEnterPay, onCancelBill,
}: {
  step: PosBillStep;
  receipt: PosBillReceipt | null;
  storeId: string;
  storeName: string;
  storeMeta: ReceiptStoreMeta;
  billLabel: string;
  billNumber: string | number;
  hasBill: boolean;
  activeCount: number;
  total: number;
  payFailure: unknown;
  refreshingPay: boolean;
  paying: boolean;
  payBlocked: boolean;
  cancellingItem: boolean;
  onPrintError: (message: string) => void;
  onBillClosed: (message: string) => void;
  onReloadPay: () => void;
  onPay: () => void;
  onBackToDetail: () => void;
  onAddItems: () => void;
  onEnterPay: () => void;
  onCancelBill: () => void;
}) {
  if (step === 'receipt' && receipt) {
    return (
      <PosBillReceiptFooter
        order={receipt.order}
        storeId={storeId}
        storeName={storeName}
        storeMeta={storeMeta}
        onPrintError={onPrintError}
        onClose={() => onBillClosed(`Bill ${billLabel} (#${billNumber}) selesai dibayar.`)}
      />
    );
  }
  if (step === 'pay') {
    return (
      <PosBillPayFooter
        failure={payFailure}
        needsReload={needsReload(payFailure)}
        refreshing={refreshingPay}
        paying={paying}
        blocked={payBlocked}
        total={total}
        onReload={onReloadPay}
        onPay={onPay}
        onBack={onBackToDetail}
      />
    );
  }
  return (
    <PosBillDetailFooter
      busy={cancellingItem}
      hasBill={hasBill}
      activeCount={activeCount}
      total={total}
      onAddItems={onAddItems}
      onPay={onEnterPay}
      onCancelBill={onCancelBill}
    />
  );
}
