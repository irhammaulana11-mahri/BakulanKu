'use client';

import { formatRupiah } from '@bakulanku/shared';
import type { ComponentProps } from 'react';
import type { ReceiptStoreMeta } from '@/lib/merchant/printer';
import type { PaymentChannel } from '@/lib/pos/sale';
import { type ResponseOf } from '@/lib/api';
import { PosPaymentFields, PosPaymentReceipt } from './pos-payment';

export type PaidBill = ResponseOf<'payPosBill'>;

export type PosBillReceipt = {
  order: PaidBill;
  total: number;
  change: number | null;
  /** The total the cashier saw before paying, when the server's total turned out different. */
  totalChangedFrom: number | null;
  channel: PaymentChannel;
  customerName: string | null;
};

/** The receipt step: a warning when the total moved, then the receipt itself. */
export function PosBillReceiptBody({ receipt, storeId, storeName, storeMeta, printError }: {
  receipt: PosBillReceipt;
  storeId: string;
  storeName: string;
  storeMeta: ReceiptStoreMeta;
  printError: string;
}) {
  return (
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
  );
}

/** The payment step: the amount to pay and how it is paid. */
export function PosBillPayBody({ buyerName, total, canCredit, payment }: {
  buyerName: string;
  total: number;
  canCredit: boolean;
  payment: ComponentProps<typeof PosPaymentFields>['payment'];
}) {
  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center justify-between gap-3 rounded-2xl border border-border bg-surface/80 px-4 py-4">
        <div>
          <p className="text-xs font-semibold text-muted-foreground">Total tagihan</p>
          <p className="mt-0.5 text-3xl font-extrabold tracking-tight tabular-nums text-foreground">{formatRupiah(total)}</p>
        </div>
        <span className="rounded-full border border-border bg-card px-3.5 py-1.5 text-xs font-bold text-foreground">
          {buyerName}
        </span>
      </div>

      <PosPaymentFields canCredit={canCredit} total={total} payment={payment} radioName="bayar-bill" />
    </div>
  );
}
