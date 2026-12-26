'use client';

import { formatQuantity, formatRupiah } from '@bakulanku/shared';
import { ChevronDown, Minus, Plus, Trash2 } from 'lucide-react';
import { useRef, useState } from 'react';
import { useLoad } from '@/lib/use-load';
import { FormError } from '@/components/form-error';
import { Button } from '@/components/ui/button';
import { ReasonSheet } from '@/components/merchant/cash/reason-sheet';
import { useMerchantStore, useSay } from '@/components/merchant/merchant-store';
import { ReceiptPrintActions } from '@/components/merchant/thermal-receipt';
import { PreviewDrawer } from '@/components/ui/preview-drawer';
import { api, errorMessage, newIdempotencyKey, type ResponseOf } from '@/lib/api';
import type { ReceiptStoreMeta } from '@/lib/merchant/printer';
import { buildSaleBody, hasTobacco, isWeighed, type PaymentChannel, type PricedLine, type SaleLine } from '@/lib/pos/sale';
import { stepQuantity } from '@/lib/quantity-step';
import { PosPaymentFields, PosPaymentReceipt, usePosPayment } from './pos-payment';

type Receipt = ResponseOf<'createPosSale'>;

const stepOf = (line: PricedLine) => (isWeighed(line.product, line.unit) ? '0.1' : '1');
const stepButton = 'inline-flex size-12 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-border bg-card focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50';

/** The sale so far, how it is paid, and the receipt once the server has booked it. */
export function PosCheckout({ open, onOpenChange, storeId, storeName, canVoid, canCredit, lines, total, onChange, onDone }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  storeId: string;
  storeName: string;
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
  const say = useSay();
  const { store } = useMerchantStore();
  const storeProfile = useLoad((signal) => api.request('getStore', { params: { slug: store.slug }, signal }), store.slug);
  const storeMeta: ReceiptStoreMeta = {
    slug: store.slug,
    marketName: storeProfile.data?.marketName,
    stall: storeProfile.data?.stall,
  };
  const payment = usePosPayment({ storeId, open, total });
  const { channel, customerId, debtor, change, short, needsCustomer } = payment;
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const [printError, setPrintError] = useState('');
  const [taking, setTaking] = useState(false);
  const [pieceCountText, setPieceCountText] = useState('');
  const [receipt, setReceipt] = useState<{ order: Receipt; change: number | null; channel: PaymentChannel; voided: boolean; customerName: string | null } | null>(null);
  // One key per sale: pressing "Selesai" again after a bad connection is the same sale, never a second one. Changing the sale makes a new one.
  const key = useRef<{ for: string; value: string } | null>(null);

  const parsedPieceCount = (() => {
    const raw = pieceCountText.trim();
    if (!raw) return null;
    const n = /^\d+$/.test(raw) ? Number(raw) : NaN;
    return Number.isSafeInteger(n) && n >= 1 && n <= 9999 ? n : null;
  })();

  const signature = JSON.stringify([channel, customerId, parsedPieceCount, lines.map((l) => [l.line.productId, l.line.unitId, l.line.quantity])]);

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
        body: buildSaleBody(lines.map((l) => l.line), channel, customerId, parsedPieceCount),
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
    payment.reset();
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
      subtitle={receipt ? undefined : say(`${lines.length} jenis barang`)}
      footer={receipt ? (
        <div className="flex w-full flex-col gap-2">
          <Button size="lg" className="w-full" onClick={startNew}>Penjualan baru</Button>
          {!receipt.voided && (
            <>
              <ReceiptPrintActions
                order={receipt.order}
                storeId={storeId}
                storeName={storeName}
                storeMeta={storeMeta}
                onError={setPrintError}
              />
              {canVoid && (
                <Button size="lg" variant="outline" className="w-full border border-border bg-card text-destructive hover:bg-surface" onClick={() => setTaking(true)}>
                  Batalkan penjualan
                </Button>
              )}
            </>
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
        <PosPaymentReceipt
          order={receipt.order}
          total={total}
          channel={receipt.channel}
          change={receipt.change}
          customerName={receipt.customerName}
          storeId={storeId}
          storeName={storeName}
          storeMeta={storeMeta}
          printError={printError}
        />
        )
      ) : (
        <div className="flex flex-col gap-5">
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-border bg-surface/80 px-4 py-4">
            <div>
              <p className="text-xs font-semibold text-muted-foreground">Total tagihan</p>
              <p className="mt-0.5 text-3xl font-extrabold tracking-tight tabular-nums text-foreground">{formatRupiah(total)}</p>
            </div>
            <span className="rounded-full border border-border bg-card px-3.5 py-1.5 text-xs font-bold text-foreground">
              {lines.length} {say('barang')}
            </span>
          </div>

          {hasTobacco(lines) && (
            <p className="rounded-xl bg-primary-soft p-3 text-sm font-semibold text-primary-strong">
              Ada rokok di penjualan ini. Pastikan pembeli sudah berumur 21 tahun atau lebih.
            </p>
          )}

          <PosPaymentFields canCredit={canCredit} total={total} payment={payment} />

          <div className="space-y-1.5 rounded-xl border border-border bg-surface/50 p-3">
            <label htmlFor="pos-piece-count" className="block text-xs font-semibold text-foreground">
              Jumlah potong (opsional)
            </label>
            <input
              id="pos-piece-count"
              type="number"
              inputMode="numeric"
              min={1}
              max={9999}
              step={1}
              value={pieceCountText}
              onChange={(e) => setPieceCountText(e.target.value)}
              placeholder="Contoh: 14 (untuk laundry)"
              className="min-h-12 w-full rounded-xl border border-border bg-card px-3 text-sm tabular-nums text-foreground placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring"
            />
          </div>

          <details className="group rounded-xl border border-border bg-card">
            <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between px-4 py-2.5 text-sm font-bold text-foreground [&::-webkit-details-marker]:hidden">
              <span>{say(`Rincian ${lines.length} jenis barang`)}</span>
              <ChevronDown className="size-4 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden="true" />
            </summary>
            <ul className="divide-y border-t">
              {lines.map((priced) => (
                <li key={`${priced.line.productId}:${priced.line.unitId}`} className="flex flex-col gap-2.5 p-3.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-bold break-words text-foreground">{priced.product.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {formatRupiah(priced.unitPrice)} / {priced.unit.name}{priced.wholesale ? ' · harga grosir' : ''}
                      </p>
                    </div>
                    <p className="shrink-0 font-extrabold tabular-nums text-foreground">{formatRupiah(priced.subtotal)}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button type="button" className={stepButton} aria-label={`Kurangi ${priced.product.name}`} onClick={() => setQuantity(priced, 'down')}>
                      <Minus aria-hidden className="size-4" />
                    </button>
                    <p className="min-w-0 flex-1 text-center text-base font-bold tabular-nums">{formatQuantity(priced.line.quantity, priced.unit.name)}</p>
                    <button type="button" className={stepButton} aria-label={`Tambah ${priced.product.name}`} onClick={() => setQuantity(priced, 'up')}>
                      <Plus aria-hidden className="size-4" />
                    </button>
                    <button
                      type="button"
                      className={stepButton}
                      aria-label={`Hapus ${priced.product.name}`}
                      onClick={() => onChange(lines.filter((l) => l !== priced).map((l) => l.line))}
                    >
                      <Trash2 aria-hidden className="size-4 text-destructive" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </details>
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
