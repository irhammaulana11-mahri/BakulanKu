'use client';

import { formatRupiah } from '@bakulanku/shared';
import { CircleCheck } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useState } from 'react';
import { FormError } from '@/components/form-error';
import { PrinterStatusBar, ThermalReceiptCard } from '@/components/merchant/thermal-receipt';
import { Button } from '@/components/ui/button';
import { ChoiceChips, FieldError, RupiahField } from '@/components/ui/form-controls';
import { SearchDropdown } from '@/components/ui/search-dropdown';
import { api, type ResponseOf } from '@/lib/api';
import type { ReceiptStoreMeta } from '@/lib/merchant/printer';
import { changeDue, PAYMENT_LABELS, quickAmounts, type PaymentChannel } from '@/lib/pos/sale';
import { useLoad } from '@/lib/use-load';

type ReceiptOrder = ResponseOf<'createPosSale'>;

export function usePosPayment({ storeId, open, total }: { storeId: string; open: boolean; total: number }) {
  const [channel, setChannel] = useState<PaymentChannel>('tunai');
  const [received, setReceived] = useState<number | null>(null);
  const [customerId, setCustomerId] = useState('');

  const customers = useLoad(
    (signal) => api.request('listCustomers', { params: { storeId }, query: { limit: 100, onlyOwing: 'false' }, signal }),
    open && channel === 'bon' ? `${storeId}:bon` : null,
  );
  const debtors = customers.data?.items ?? [];
  const debtor = debtors.find((c) => c.id === customerId) ?? null;
  const overLimit = debtor !== null && debtor.creditLimit !== null && debtor.balance + total > debtor.creditLimit;
  const change = channel === 'tunai' ? changeDue(total, received) : null;
  const short = channel === 'tunai' && received !== null && received < total;
  const needsCustomer = channel === 'bon' && (debtor === null || overLimit);

  const reset = useCallback(() => {
    setChannel('tunai');
    setReceived(null);
    setCustomerId('');
  }, []);

  return {
    channel,
    setChannel,
    received,
    setReceived,
    customerId,
    setCustomerId,
    customers,
    debtors,
    debtor,
    overLimit,
    change,
    short,
    needsCustomer,
    reset,
  };
}

/** Shared payment method picker (Tunai / QRIS / Bon) for direct Kasir sales and paying an open bill. */
export function PosPaymentFields({
  canCredit,
  total,
  payment,
  radioName = 'bayar-kasir',
}: {
  canCredit: boolean;
  total: number;
  payment: ReturnType<typeof usePosPayment>;
  radioName?: string;
}) {
  const {
    channel,
    setChannel,
    received,
    setReceived,
    customerId,
    setCustomerId,
    customers,
    debtors,
    debtor,
    overLimit,
    change,
    short,
  } = payment;

  return (
    <>
      <ChoiceChips
        legend="Dibayar dengan"
        name={radioName}
        options={(canCredit ? ['tunai', 'qris_di_lapak', 'bon'] as const : ['tunai', 'qris_di_lapak'] as const).map((value) => ({
          value,
          label: PAYMENT_LABELS[value],
        }))}
        value={channel}
        onChange={setChannel}
      />

      {channel === 'tunai' && (
        <div className="flex flex-col gap-3">
          <RupiahField label="Uang dari pembeli" value={received} onChange={setReceived} hint="Boleh dikosongkan bila tidak perlu kembalian." />
          <div className="flex flex-wrap gap-2">
            {quickAmounts(total).map((amount) => (
              <Button key={amount} type="button" variant="outline" onClick={() => setReceived(amount)}>{formatRupiah(amount)}</Button>
            ))}
          </div>
          {change !== null && change > 0 && (
            <p className="rounded-xl bg-success-soft px-3.5 py-2.5 text-base font-extrabold text-success-strong">
              Kembalian {formatRupiah(change)}
            </p>
          )}
          {short && <FieldError>Uang dari pembeli kurang dari total.</FieldError>}
        </div>
      )}

      {channel === 'bon' && (
        <div className="flex flex-col gap-3">
          {customers.error ? (
            <FieldError>Daftar pelanggan belum bisa dimuat. Coba lagi sebentar.</FieldError>
          ) : debtors.length === 0 && !customers.loading ? (
            <p className="text-sm text-muted-foreground">
              Belum ada pelanggan. Tambahkan dulu di <Link className="font-semibold text-primary-strong underline" href="/pedagang/bon">Bon pelanggan</Link>.
            </p>
          ) : (
            <SearchDropdown
              label="Bon atas nama"
              value={customerId}
              onChange={setCustomerId}
              placeholder="Pilih pelanggan"
              searchPlaceholder="Cari nama pelanggan…"
              options={debtors.filter((c) => c.isActive).map((c) => ({
                value: c.id,
                label: c.balance > 0 ? `${c.name} · utang ${formatRupiah(c.balance)}` : c.name,
              }))}
              error={overLimit ? 'Bon ini melewati batas bon pelanggan.' : undefined}
              hint={debtor && debtor.creditLimit !== null && !overLimit ? `Batas bon ${formatRupiah(debtor.creditLimit)}.` : undefined}
            />
          )}
          <p className="text-sm text-muted-foreground">Barang dibawa sekarang, dibayar nanti. Belum ada uang masuk di buku kas.</p>
        </div>
      )}

      {channel === 'qris_di_lapak' && (
        <p className="rounded-xl border border-border bg-surface/60 p-3 text-sm text-muted-foreground">
          Pastikan uang QRIS sudah masuk ke rekening Anda sebelum menekan Selesai.
        </p>
      )}
    </>
  );
}

/** Shared post-payment confirmation + thermal receipt card. */
export function PosPaymentReceipt({
  order,
  total,
  channel,
  change,
  customerName,
  storeId,
  storeName,
  storeMeta,
  printError,
}: {
  order: ReceiptOrder;
  total: number;
  channel: PaymentChannel;
  change: number | null;
  customerName: string | null;
  storeId: string;
  storeName: string;
  storeMeta: ReceiptStoreMeta;
  printError: string;
}) {
  return (
    <div className="flex flex-col gap-4" role="status">
      <div className="flex flex-col items-center gap-2.5 py-2 text-center">
        <CircleCheck aria-hidden className="size-12 text-success-strong" />
        <p className="text-3xl font-extrabold tabular-nums">{formatRupiah(order.finalTotal ?? total)}</p>
        <p className="text-sm text-muted-foreground">
          {channel === 'bon'
            ? `Dicatat sebagai bon ${customerName ?? ''}. Stok berkurang, uangnya belum masuk sampai dibayar.`
            : `Dibayar ${PAYMENT_LABELS[channel]}. Sudah masuk ke Uang masuk dan stok berkurang.`}
        </p>
        {change !== null && change > 0 && (
          <p className="rounded-xl bg-primary-soft px-4 py-2.5 text-lg font-extrabold text-primary-strong">
            Kembalian {formatRupiah(change)}
          </p>
        )}
      </div>

      <PrinterStatusBar storeId={storeId} />
      <FormError message={printError} />
      <ThermalReceiptCard
        order={order}
        storeId={storeId}
        storeName={storeName}
        storeMeta={storeMeta}
        extraMeta={[
          { label: 'Metode', value: PAYMENT_LABELS[channel] },
          ...(change !== null && change > 0 ? [{ label: 'Kembalian', value: formatRupiah(change) }] : []),
        ]}
      />
    </div>
  );
}
