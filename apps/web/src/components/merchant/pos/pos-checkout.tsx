'use client';

import { formatQuantity, formatRupiah } from '@bakulanku/shared';
import { CircleCheck, Minus, Plus, Printer, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useRef, useState } from 'react';
import { useLoad } from '@/lib/use-load';
import { FormError } from '@/components/form-error';
import { Button } from '@/components/ui/button';
import { ChoiceChips, FieldError, RupiahField, SelectField } from '@/components/ui/form-controls';
import { ReasonSheet } from '@/components/merchant/cash/reason-sheet';
import { PreviewDrawer } from '@/components/ui/preview-drawer';
import { api, errorMessage, newIdempotencyKey, type ResponseOf } from '@/lib/api';
import { buildSaleBody, changeDue, hasTobacco, isWeighed, PAYMENT_LABELS, quickAmounts, type PaymentChannel, type PricedLine, type SaleLine } from '@/lib/pos/sale';
import { stepQuantity } from '@/lib/quantity-step';

type Receipt = ResponseOf<'createPosSale'>;

const stepOf = (line: PricedLine) => (isWeighed(line.product, line.unit) ? '0.1' : '1');
const stepButton = 'inline-flex size-12 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-border bg-card focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50';

/** The sale so far, how it is paid, and the receipt once the server has booked it. */
export function PosCheckout({ open, onOpenChange, storeId, canVoid, canCredit, lines, total, onChange, onDone }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  storeId: string;
  /** The owner may take a sale back (a sensitive action: the server asks for the WhatsApp code and writes the audit log). */
  canVoid: boolean;
  /** The owner on a plan with bon: the sale may go on a customer's credit instead of being paid now. */
  canCredit: boolean;
  lines: readonly PricedLine[];
  total: number;
  onChange: (lines: SaleLine[]) => void;
  /** The sale is booked: start a new one, and reload what is in stock. */
  onDone: () => void;
}) {
  const [channel, setChannel] = useState<PaymentChannel>('tunai');
  const [received, setReceived] = useState<number | null>(null);
  const [customerId, setCustomerId] = useState('');
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const [taking, setTaking] = useState(false);
  const [receipt, setReceipt] = useState<{ order: Receipt; change: number | null; channel: PaymentChannel; voided: boolean; customerName: string | null } | null>(null);
  // One key per sale: pressing "Selesai" again after a bad connection is the same sale, never a second one. Changing the sale makes a new one.
  const key = useRef<{ for: string; value: string } | null>(null);

  const customers = useLoad(
    (signal) => api.request('listCustomers', { params: { storeId }, query: { limit: 100, onlyOwing: 'false' }, signal }),
    open && channel === 'bon' ? `${storeId}:bon` : null,
  );
  const debtors = customers.data?.items ?? [];
  const debtor = debtors.find((c) => c.id === customerId) ?? null;
  const overLimit = debtor !== null && debtor.creditLimit !== null && debtor.balance + total > debtor.creditLimit;
  const signature = JSON.stringify([channel, customerId, lines.map((l) => [l.line.productId, l.line.unitId, l.line.quantity])]);
  const change = channel === 'tunai' ? changeDue(total, received) : null;
  const short = channel === 'tunai' && received !== null && received < total;
  const needsCustomer = channel === 'bon' && (debtor === null || overLimit);

  const setQuantity = (target: PricedLine, direction: 'up' | 'down') => {
    const next = stepQuantity(target.line.quantity, direction, { step: stepOf(target), min: '0', max: '999999' });
    onChange(lines.map((l) => (l === target ? { ...l.line, quantity: next } : l.line)).filter((l) => /[1-9]/.test(l.quantity)));
  };

  async function finish() {
    setFailure(null);
    setSaving(true);
    if (key.current?.for !== signature) key.current = { for: signature, value: newIdempotencyKey() };
    try {
      const order = await api.request('createPosSale', {
        params: { storeId },
        body: buildSaleBody(lines.map((l) => l.line), channel, customerId),
        idempotencyKey: key.current.value,
      });
      key.current = null;
      setReceipt({ order, change, channel, voided: false, customerName: debtor?.name ?? null });
    } catch (error) {
      setFailure(error);
    } finally {
      setSaving(false);
    }
  }

  function startNew() {
    setReceipt(null);
    setReceived(null);
    setChannel('tunai');
    setCustomerId('');
    setFailure(null);
    onDone();
  }

  const close = (next: boolean) => {
    if (saving) return;
    if (!next && receipt) { startNew(); return; }
    onOpenChange(next);
  };

  return (
    <>
    <PreviewDrawer
      open={open}
      onOpenChange={close}
      title={receipt ? `Penjualan #${receipt.order.number} ${receipt.voided ? 'dibatalkan' : 'selesai'}` : 'Penjualan'}
      subtitle={receipt ? undefined : `${lines.length} jenis barang`}
      footer={receipt ? (
        <div className="flex flex-col gap-2">
          <Button size="lg" className="w-full" onClick={startNew}>Penjualan baru</Button>
          {!receipt.voided && (
            <Button asChild size="lg" variant="outline" className="w-full">
              <Link href={`/pedagang/kasir/struk/${receipt.order.id}`} target="_blank"><Printer aria-hidden />Cetak struk</Link>
            </Button>
          )}
          {canVoid && !receipt.voided && (
            <Button size="lg" variant="outline" className="w-full" onClick={() => setTaking(true)}>Batalkan penjualan ini</Button>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          {failure !== null && <FormError message={errorMessage(failure)} />}
          <Button size="lg" className="w-full" loading={saving} disabled={saving || lines.length === 0 || short || needsCustomer} onClick={() => void finish()}>
            Selesai · {formatRupiah(total)}
          </Button>
        </div>
      )}
    >
      {receipt ? (
        receipt.voided ? (
          <div className="flex flex-col items-center gap-3 p-6 text-center" role="status">
            <p className="text-xl font-extrabold">Penjualan dibatalkan</p>
            <p className="text-muted-foreground">Barangnya kembali ke stok dan uangnya dibalik di buku kas. Tercatat di riwayat aktivitas.</p>
          </div>
        ) : (
        <div className="flex flex-col items-center gap-3 p-6 text-center" role="status">
          <CircleCheck aria-hidden className="size-14 text-success-strong" />
          <p className="text-3xl font-extrabold tabular-nums">{formatRupiah(receipt.order.finalTotal ?? total)}</p>
          <p className="text-muted-foreground">
            {receipt.channel === 'bon'
              ? `Dicatat sebagai bon ${receipt.customerName ?? ''}. Stok berkurang, uangnya belum masuk sampai dibayar.`
              : `Dibayar ${PAYMENT_LABELS[receipt.channel]}. Sudah masuk ke Uang masuk dan stok berkurang.`}
          </p>
          {receipt.change !== null && receipt.change > 0 && (
            <p className="rounded-xl bg-primary-soft px-4 py-3 text-xl font-extrabold text-primary-strong">Kembalian {formatRupiah(receipt.change)}</p>
          )}
        </div>
        )
      ) : (
        <div className="flex flex-col gap-5 p-5">
          <ul className="flex flex-col gap-3">
            {lines.map((priced) => (
              <li key={`${priced.line.productId}:${priced.line.unitId}`} className="flex flex-col gap-2 rounded-xl border p-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-bold break-words">{priced.product.name}</p>
                    <p className="text-sm text-muted-foreground">
                      {formatRupiah(priced.unitPrice)} / {priced.unit.name}{priced.wholesale ? ' · harga grosir' : ''}
                    </p>
                  </div>
                  <p className="font-extrabold tabular-nums">{formatRupiah(priced.subtotal)}</p>
                </div>
                <div className="flex items-center gap-2">
                  <button type="button" className={stepButton} aria-label={`Kurangi ${priced.product.name}`} onClick={() => setQuantity(priced, 'down')}>
                    <Minus aria-hidden className="size-5" />
                  </button>
                  <p className="min-w-0 flex-1 text-center text-lg font-bold tabular-nums">{formatQuantity(priced.line.quantity, priced.unit.name)}</p>
                  <button type="button" className={stepButton} aria-label={`Tambah ${priced.product.name}`} onClick={() => setQuantity(priced, 'up')}>
                    <Plus aria-hidden className="size-5" />
                  </button>
                  <button
                    type="button"
                    className={stepButton}
                    aria-label={`Hapus ${priced.product.name}`}
                    onClick={() => onChange(lines.filter((l) => l !== priced).map((l) => l.line))}
                  >
                    <Trash2 aria-hidden className="size-5" />
                  </button>
                </div>
              </li>
            ))}
          </ul>

          {hasTobacco(lines) && (
            <p className="rounded-xl bg-primary-soft p-3 text-sm font-semibold text-primary-strong">
              Ada rokok di penjualan ini. Pastikan pembeli sudah berumur 21 tahun atau lebih.
            </p>
          )}

          <ChoiceChips
            legend="Dibayar dengan"
            name="bayar-kasir"
            options={(canCredit ? ['tunai', 'qris_di_lapak', 'bon'] as const : ['tunai', 'qris_di_lapak'] as const).map((value) => ({ value, label: PAYMENT_LABELS[value] }))}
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
              {change !== null && change > 0 && <p className="text-lg font-extrabold text-primary-strong">Kembalian {formatRupiah(change)}</p>}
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
                <SelectField
                  label="Bon atas nama"
                  value={customerId}
                  onChange={setCustomerId}
                  options={[{ value: '', label: 'Pilih pelanggan' }, ...debtors.filter((c) => c.isActive).map((c) => ({
                    value: c.id, label: c.balance > 0 ? `${c.name} · utang ${formatRupiah(c.balance)}` : c.name,
                  }))]}
                  error={overLimit ? 'Bon ini melewati batas bon pelanggan.' : undefined}
                  hint={debtor && debtor.creditLimit !== null && !overLimit ? `Batas bon ${formatRupiah(debtor.creditLimit)}.` : undefined}
                />
              )}
              <p className="text-sm text-muted-foreground">Barang dibawa sekarang, dibayar nanti. Belum ada uang masuk di buku kas.</p>
            </div>
          )}
          {channel === 'qris_di_lapak' && (
            <p className="text-sm text-muted-foreground">Pastikan uang QRIS sudah masuk ke rekening Anda sebelum menekan Selesai.</p>
          )}
        </div>
      )}
    </PreviewDrawer>
      <ReasonSheet
        open={taking}
        onOpenChange={setTaking}
        title="Batalkan penjualan ini?"
        description="Barangnya kembali ke stok dan uangnya dibalik di buku kas. Pembatalan tercatat di riwayat aktivitas."
        label="Alasan pembatalan"
        placeholder="Contoh: Pembeli batal, barang dikembalikan"
        submitLabel="Ya, batalkan"
        onSubmitReason={async (reason) => {
          if (!receipt) return;
          await api.request('voidPosSale', { params: { storeId, orderId: receipt.order.id }, body: { reason } });
          setReceipt({ ...receipt, voided: true });
        }}
      />
    </>
  );
}
