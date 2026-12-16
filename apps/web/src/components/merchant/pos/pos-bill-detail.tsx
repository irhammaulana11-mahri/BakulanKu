'use client';

import { formatQuantity, formatRupiah } from '@bakulanku/shared';
import { Plus, ReceiptText, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { FormError } from '@/components/form-error';
import { ReasonSheet } from '@/components/merchant/cash/reason-sheet';
import { useMerchantStore } from '@/components/merchant/merchant-store';
import { ReceiptPrintActions } from '@/components/merchant/thermal-receipt';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { PreviewDrawer } from '@/components/ui/preview-drawer';
import { api, ApiError, newIdempotencyKey, type ResponseOf } from '@/lib/api';
import type { ReceiptStoreMeta } from '@/lib/merchant/printer';
import {
  activeBillItems,
  billDisplayTotal,
  billErrorMessage,
  formatBillAge,
  isBillFromYesterday,
  type PosBill,
} from '@/lib/pos/bill';
import { changeDue, type PaymentChannel } from '@/lib/pos/sale';
import { useLoad } from '@/lib/use-load';
import { cn } from '@/lib/utils';
import { PosPaymentFields, PosPaymentReceipt, usePosPayment } from './pos-payment';

type Step = 'detail' | 'pay' | 'receipt';
type PaidOrder = ResponseOf<'payPosBill'>;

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
  const [receipt, setReceipt] = useState<{
    order: PaidOrder;
    total: number;
    change: number | null;
    totalChangedFrom: number | null;
    channel: PaymentChannel;
    customerName: string | null;
  } | null>(null);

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
      <div className="flex w-full flex-col gap-2">
        <Button
          type="button"
          size="lg"
          className="w-full"
          onClick={() => onBillClosed(`Bill ${billLabel} (#${billNumber}) selesai dibayar.`)}
        >
          Tutup
        </Button>
        <ReceiptPrintActions
          order={receipt.order}
          storeId={storeId}
          storeName={storeName}
          storeMeta={storeMeta}
          onError={setPrintError}
        />
        <Link
          href={`/pedagang/kasir/struk/${receipt.order.id}`}
          className="inline-flex min-h-12 w-full items-center justify-center rounded-xl border border-border bg-card px-4 text-sm font-bold text-foreground transition-colors hover:bg-surface"
        >
          <ReceiptText className="mr-2 size-4" aria-hidden="true" />
          Lihat halaman struk
        </Link>
      </div>
    );
  } else if (step === 'pay') {
    footer = (
      <div className="flex w-full flex-col gap-2">
        {payFailure !== null && (
          <div className="space-y-2">
            <FormError message={billErrorMessage(payFailure)} />
            {needsReload(payFailure) && (
              <Button type="button" variant="outline" size="lg" className="w-full" onClick={() => { payKey.current = null; onReloadBills(); onOpenChange(false); }}>
                Muat ulang daftar bill
              </Button>
            )}
          </div>
        )}
        <Button
          type="button"
          size="lg"
          className="w-full"
          loading={paying || refreshingPay}
          disabled={refreshingPay || paying || activeItems.length === 0 || payment.short || payment.needsCustomer}
          onClick={() => void handlePay()}
        >
          {refreshingPay ? 'Memuat total terbaru…' : `Selesai bayar · ${formatRupiah(total)}`}
        </Button>
        <Button
          type="button"
          variant="outline"
          size="lg"
          className="w-full"
          disabled={paying}
          onClick={() => { setPayFailure(null); setStep('detail'); }}
        >
          Kembali ke rincian
        </Button>
      </div>
    );
  } else {
    footer = (
      <div className="flex w-full flex-col gap-2">
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <Button
            type="button"
            variant="outline"
            size="lg"
            disabled={cancellingItemId !== null || !activeBill}
            onClick={() => activeBill && onAddItems(activeBill)}
          >
            <Plus className="size-4" aria-hidden="true" />
            Tambah barang
          </Button>
          <Button
            type="button"
            size="lg"
            disabled={activeItems.length === 0 || cancellingItemId !== null}
            onClick={() => void enterPayStep()}
          >
            Bayar · {formatRupiah(total)}
          </Button>
        </div>
        <Button
          type="button"
          variant="outline"
          size="lg"
          disabled={cancellingItemId !== null}
          className="w-full border border-border bg-card text-destructive hover:bg-surface"
          onClick={() => setCancellingBill(true)}
        >
          Batalkan bill
        </Button>
      </div>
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
          <div className="space-y-4">
            {receipt.totalChangedFrom !== null && (
              <p
                role="alert"
                className="rounded-xl border border-primary/40 bg-primary-soft p-3.5 text-sm font-bold text-primary-strong"
              >
                {receipt.total > receipt.totalChangedFrom
                  ? `Total bill berubah menjadi ${formatRupiah(receipt.total)} karena ada tambahan dari perangkat lain. Pastikan Anda menagih selisihnya.`
                  : `Total bill turun menjadi ${formatRupiah(receipt.total)} karena ada barang dibatalkan dari perangkat lain. Kembalikan selisihnya bila Anda sudah menerima uang.`}
              </p>
            )}
            <PosPaymentReceipt
              order={receipt.order}
              total={receipt.total}
              channel={receipt.channel}
              change={receipt.change}
              customerName={receipt.customerName}
              storeId={storeId}
              storeName={storeName}
              storeMeta={storeMeta}
              printError={printError}
            />
          </div>
        ) : step === 'pay' && activeBill ? (
          <div className="flex flex-col gap-5">
            <div className="flex items-center justify-between rounded-2xl border border-border bg-surface/70 px-4 py-3.5">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Total Tagihan</p>
                <p className="text-2xl font-extrabold tabular-nums text-foreground">{formatRupiah(total)}</p>
              </div>
              <span className="rounded-full border border-border bg-card px-3 py-1 text-xs font-bold text-foreground">
                {activeBill.buyerName}
              </span>
            </div>

            <PosPaymentFields canCredit={canCredit} total={total} payment={payment} radioName="bayar-bill" />
          </div>
        ) : activeBill ? (
          <div className="flex flex-col gap-4">
            <div className="flex items-center justify-between rounded-2xl border border-border bg-surface/70 px-4 py-3.5">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Total sementara</p>
                <p className="text-2xl font-extrabold tabular-nums text-foreground">{formatRupiah(total)}</p>
              </div>
              <div className="flex flex-wrap items-center justify-end gap-1.5">
                {yesterday && <Badge tone="warning">Dari kemarin</Badge>}
                <Badge tone="neutral">{activeItems.length} barang</Badge>
              </div>
            </div>

            {itemError !== null && (
              <div className="space-y-2">
                <FormError message={billErrorMessage(itemError)} />
                {needsReload(itemError) && (
                  <Button type="button" variant="outline" size="lg" className="w-full" onClick={() => { onReloadBills(); onOpenChange(false); }}>
                    Muat ulang daftar bill
                  </Button>
                )}
              </div>
            )}

            {activeItems.length === 0 && (
              <p role="status" className="rounded-xl border border-primary/25 bg-primary-soft/60 p-3.5 text-sm font-semibold text-primary-strong">
                Semua barang di bill ini sudah dibatalkan. Tambahkan barang baru atau batalkan bill.
              </p>
            )}

            <ul className="divide-y rounded-2xl border border-border bg-card">
              {activeBill.items.map((item) => {
                const cancelled = item.status === 'dibatalkan';
                const confirming = confirmItemId === item.id;
                const busy = cancellingItemId === item.id;

                return (
                  <li key={item.id} className="space-y-2.5 p-3.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className={cn('font-bold break-words text-foreground', cancelled && 'text-muted-foreground line-through')}>
                            {item.productName}
                          </p>
                          {cancelled && <Badge tone="neutral">Dibatalkan</Badge>}
                        </div>
                        <p className={cn('text-xs text-muted-foreground', cancelled && 'line-through')}>
                          {formatQuantity(item.finalQuantity ?? item.requestedQuantity, item.unit)} × {formatRupiah(item.unitPrice)}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <p className={cn('font-extrabold tabular-nums text-foreground', cancelled && 'text-muted-foreground line-through')}>
                          {formatRupiah(item.finalSubtotal ?? item.estimatedSubtotal)}
                        </p>
                        {!cancelled && !confirming && (
                          <Button
                            type="button"
                            variant="outline"
                            size="icon"
                            disabled={cancellingItemId !== null}
                            aria-label={`Batalkan ${item.productName}`}
                            title={`Batalkan ${item.productName}`}
                            onClick={() => { setItemError(null); setConfirmItemId(item.id); }}
                            className="size-12 border-border bg-card text-destructive hover:bg-surface"
                          >
                            <Trash2 className="size-4" aria-hidden="true" />
                          </Button>
                        )}
                      </div>
                    </div>

                    {confirming && (
                      <div className="flex flex-col gap-2 rounded-xl border border-primary/25 bg-primary-soft/50 p-3 sm:flex-row sm:items-center sm:justify-between">
                        <p className="text-xs font-bold text-foreground">Batalkan baris ini?</p>
                        <div className="flex gap-2">
                          <Button
                            type="button"
                            variant="outline"
                            size="lg"
                            disabled={busy}
                            onClick={() => setConfirmItemId(null)}
                            className="flex-1 sm:flex-initial"
                          >
                            Tidak
                          </Button>
                          <Button
                            type="button"
                            variant="destructive"
                            size="lg"
                            loading={busy}
                            disabled={busy}
                            onClick={() => void handleCancelItem(item.id)}
                            className="flex-1 sm:flex-initial"
                          >
                            Ya, batalkan
                          </Button>
                        </div>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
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
