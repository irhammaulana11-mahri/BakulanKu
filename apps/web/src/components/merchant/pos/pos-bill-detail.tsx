'use client';

import { useEffect, useRef, useState } from 'react';
import { ReasonSheet } from '@/components/merchant/cash/reason-sheet';
import { useMerchantStore } from '@/components/merchant/merchant-store';
import { PreviewDrawer } from '@/components/ui/preview-drawer';
import { api, ApiError, newIdempotencyKey } from '@/lib/api';
import type { ReceiptStoreMeta } from '@/lib/merchant/printer';
import {
  activeBillItems,
  billDisplayTotal,
  formatBillAge,
  isBillFromYesterday,
  type PosBill,
} from '@/lib/pos/bill';
import { changeDue } from '@/lib/pos/sale';
import { useLoad } from '@/lib/use-load';
import { PosBillDetailFooter, PosBillPayFooter, PosBillReceiptFooter } from './pos-bill-footers';
import { PosBillItems } from './pos-bill-items';
import { PosBillPayBody, PosBillReceiptBody, type PosBillReceipt } from './pos-bill-steps';
import { usePosPayment } from './pos-payment';

type Step = 'detail' | 'pay' | 'receipt';

/** Drawer showing an open bill's lines, line cancellation, add items, payment, and full bill cancellation. */
export function PosBillDetail({
  bill,
  open,
  onOpenChange,
  storeId,
  storeName,
  canCredit,
  onAddItems,
  onBillUpdated,
  onBillClosed,
  onReloadBills,
}: {
  bill: PosBill | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  storeId: string;
  storeName: string;
  canCredit: boolean;
  onAddItems: (bill: PosBill) => void;
  onBillUpdated: (bill: PosBill) => void;
  onBillClosed: (message: string) => void;
  onReloadBills: () => void;
}) {
  const { store } = useMerchantStore();
  const storeProfile = useLoad((signal) => api.request('getStore', { params: { slug: store.slug }, signal }), store.slug);
  const storeMeta: ReceiptStoreMeta = {
    slug: store.slug,
    marketName: storeProfile.data?.marketName,
    stall: storeProfile.data?.stall,
  };

  const [step, setStep] = useState<Step>('detail');
  const [confirmItemId, setConfirmItemId] = useState<string | null>(null);
  const [cancellingItemId, setCancellingItemId] = useState<string | null>(null);
  const [itemError, setItemError] = useState<unknown>(null);
  const [cancellingBill, setCancellingBill] = useState(false);
  const [refreshingPay, setRefreshingPay] = useState(false);
  const [paying, setPaying] = useState(false);
  const [payFailure, setPayFailure] = useState<unknown>(null);
  const [printError, setPrintError] = useState('');
  const [receipt, setReceipt] = useState<PosBillReceipt | null>(null);

  const payKey = useRef<{ for: string; value: string } | null>(null);

  const [latchedBill, setLatchedBill] = useState<PosBill | null>(bill);
  const activeBill = bill ?? latchedBill;

  const total = activeBill ? billDisplayTotal(activeBill) : 0;
  const activeItems = activeBill ? activeBillItems(activeBill) : [];
  const payment = usePosPayment({ storeId, open: open && step === 'pay', total });
  const resetPayment = payment.reset;

  useEffect(() => {
    if (open && bill) {
      setLatchedBill(bill);
    }
  }, [open, bill]);

  useEffect(() => {
    if (!open) {
      setStep('detail');
      setLatchedBill(null);
      setConfirmItemId(null);
      setCancellingItemId(null);
      setItemError(null);
      setRefreshingPay(false);
      setPayFailure(null);
      setPrintError('');
      setReceipt(null);
      payKey.current = null;
      resetPayment();
    }
  }, [open, resetPayment]);

  if (!activeBill && !receipt) return null;

  const yesterday = activeBill ? isBillFromYesterday(activeBill.createdAt) : false;
  const paySignature = activeBill
    ? JSON.stringify([activeBill.id, total, activeItems.length, payment.channel, payment.customerId])
    : '';
  const needsReload = (err: unknown) =>
    err instanceof ApiError &&
    (err.code === 'kunci_dipakai' ||
      err.code === 'bill_sudah_ditutup' ||
      err.code === 'baris_sudah_dibatalkan' ||
      err.code === 'baris_tidak_ada');

  async function handleCancelItem(itemId: string) {
    if (!activeBill) return;
    setItemError(null);
    setCancellingItemId(itemId);
    try {
      const updated = await api.request('cancelPosBillItem', {
        params: { storeId, orderId: activeBill.id, itemId },
      });
      setLatchedBill(updated);
      setConfirmItemId(null);
      onBillUpdated(updated);
    } catch (err) {
      setItemError(err);
    } finally {
      setCancellingItemId(null);
    }
  }

  async function enterPayStep() {
    if (!activeBill || refreshingPay) return;
    setPayFailure(null);
    setStep('pay');
    setRefreshingPay(true);
    try {
      const list = await api.request('listPosBills', { params: { storeId } });
      const fresh = list.items.find((b) => b.id === activeBill.id);
      if (!fresh) {
        setPayFailure(new ApiError(409, 'bill_sudah_ditutup', 'Bill ini sudah dibayar atau dibatalkan. Muat ulang daftar bill Anda.'));
        return;
      }
      setLatchedBill(fresh);
      onBillUpdated(fresh);
    } catch (err) {
      setPayFailure(err);
    } finally {
      setRefreshingPay(false);
    }
  }

  async function handlePay() {
    if (paying || refreshingPay || !activeBill) return;
    setPayFailure(null);
    setPaying(true);
    if (payKey.current?.for !== paySignature) {
      payKey.current = { for: paySignature, value: newIdempotencyKey() };
    }
    try {
      const paid = await api.request('payPosBill', {
        params: { storeId, orderId: activeBill.id },
        body: {
          paymentChannel: payment.channel,
          ...(payment.channel === 'bon' && payment.customerId ? { customerId: payment.customerId } : {}),
        },
        idempotencyKey: payKey.current.value,
      });
      payKey.current = null;
      const serverTotal = billDisplayTotal(paid);
      const serverChange = payment.channel === 'tunai' ? changeDue(serverTotal, payment.received) : null;
      setReceipt({
        order: paid,
        total: serverTotal,
        change: serverChange,
        totalChangedFrom: serverTotal !== total ? total : null,
        channel: payment.channel,
        customerName: payment.debtor?.name ?? null,
      });
      setStep('receipt');
      onReloadBills();
    } catch (err) {
      setPayFailure(err);
    } finally {
      setPaying(false);
    }
  }

  const billLabel = activeBill?.buyerName ?? receipt?.order.buyerName ?? '';
  const billNumber = activeBill?.number ?? receipt?.order.number ?? '';

  const drawerTitle =
    step === 'receipt' && receipt
      ? `Penjualan #${receipt.order.number} selesai`
      : step === 'pay'
        ? `Bayar bill ${billLabel}`
        : `Bill ${billLabel}`;

  const drawerSubtitle =
    step === 'receipt' || !activeBill
      ? undefined
      : `#${activeBill.number} · Dibuka ${formatBillAge(activeBill.createdAt)}${yesterday ? ' · Dari kemarin' : ''}`;

  const closeDrawer = (next: boolean) => {
    if (paying || cancellingItemId !== null) return;
    if (!next && step === 'receipt') {
      onBillClosed(`Bill ${billLabel} (#${billNumber}) selesai dibayar.`);
      return;
    }
    onOpenChange(next);
  };

  let footer;
  if (step === 'receipt' && receipt) {
    footer = (
      <PosBillReceiptFooter
        order={receipt.order}
        storeId={storeId}
        storeName={storeName}
        storeMeta={storeMeta}
        onPrintError={setPrintError}
        onClose={() => onBillClosed(`Bill ${billLabel} (#${billNumber}) selesai dibayar.`)}
      />
    );
  } else if (step === 'pay') {
    footer = (
      <PosBillPayFooter
        failure={payFailure}
        needsReload={needsReload(payFailure)}
        refreshing={refreshingPay}
        paying={paying}
        blocked={refreshingPay || paying || activeItems.length === 0 || payment.short || payment.needsCustomer}
        total={total}
        onReload={() => { payKey.current = null; onReloadBills(); onOpenChange(false); }}
        onPay={() => void handlePay()}
        onBack={() => { setPayFailure(null); setStep('detail'); }}
      />
    );
  } else {
    footer = (
      <PosBillDetailFooter
        busy={cancellingItemId !== null}
        hasBill={activeBill !== null}
        activeCount={activeItems.length}
        total={total}
        onAddItems={() => activeBill && onAddItems(activeBill)}
        onPay={() => void enterPayStep()}
        onCancelBill={() => setCancellingBill(true)}
      />
    );
  }


  return (
    <>
      <PreviewDrawer
        open={open}
        onOpenChange={closeDrawer}
        title={drawerTitle}
        subtitle={drawerSubtitle}
        footer={footer}
      >
        {step === 'receipt' && receipt ? (
          <PosBillReceiptBody receipt={receipt} storeId={storeId} storeName={storeName} storeMeta={storeMeta} printError={printError} />
        ) : step === 'pay' && activeBill ? (
          <PosBillPayBody buyerName={activeBill.buyerName} total={total} canCredit={canCredit} payment={payment} />
        ) : activeBill ? (
          <PosBillItems
            bill={activeBill}
            total={total}
            activeCount={activeItems.length}
            yesterday={yesterday}
            itemError={itemError}
            itemNeedsReload={needsReload(itemError)}
            confirmItemId={confirmItemId}
            cancellingItemId={cancellingItemId}
            onAskCancel={(itemId) => { setItemError(null); setConfirmItemId(itemId); }}
            onKeep={() => setConfirmItemId(null)}
            onConfirm={(itemId) => void handleCancelItem(itemId)}
            onReload={() => { onReloadBills(); onOpenChange(false); }}
          />
        ) : null}
      </PreviewDrawer>

      {activeBill && (
        <ReasonSheet
          open={cancellingBill}
          onOpenChange={setCancellingBill}
          title={`Batalkan bill ${activeBill.buyerName}?`}
          description="Semua barang di bill ini akan dikembalikan ke stok. Pembatalan bill tercatat di riwayat aktivitas."
          label="Alasan pembatalan"
          placeholder="Contoh: Pelanggan batal pesan"
          submitLabel="Ya, batalkan bill"
          onSubmitReason={async (reason) => {
            await api.request('cancelPosBill', {
              params: { storeId, orderId: activeBill.id },
              body: { reason },
            });
            onBillClosed(`Bill ${activeBill.buyerName} (#${activeBill.number}) dibatalkan.`);
          }}
        />
      )}
    </>
  );
}
