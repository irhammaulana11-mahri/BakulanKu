'use client';

import { formatRupiah } from '@bakulanku/shared';
import { useRef, useState } from 'react';
import { parsePieceCount } from '@/lib/laundry';
import { useLoad } from '@/lib/use-load';
import { FormError } from '@/components/form-error';
import { Button } from '@/components/ui/button';
import { ReasonSheet } from '@/components/merchant/cash/reason-sheet';
import { useMerchantStore, useSay } from '@/components/merchant/merchant-store';
import { ReceiptPrintActions } from '@/components/merchant/thermal-receipt';
import { PreviewDrawer } from '@/components/ui/preview-drawer';
import { api, errorMessage, newIdempotencyKey, type ResponseOf } from '@/lib/api';
import type { ReceiptStoreMeta } from '@/lib/merchant/printer';
import { buildSaleBody, type PaymentChannel, type PricedLine, type SaleLine } from '@/lib/pos/sale';
import { PosCheckoutLines } from './pos-checkout-lines';
import { PosCheckoutSummary } from './pos-checkout-summary';
import { PosPieceCountField } from './pos-piece-count-field';
import { PosPaymentFields, PosPaymentReceipt, usePosPayment } from './pos-payment';

type Receipt = ResponseOf<'createPosSale'>;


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

  const parsedPieceCount = parsePieceCount(pieceCountText);

  const signature = JSON.stringify([channel, customerId, parsedPieceCount, lines.map((l) => [l.line.productId, l.line.unitId, l.line.quantity])]);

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
          <PosCheckoutSummary lines={lines} total={total} />

          <PosPaymentFields canCredit={canCredit} total={total} payment={payment} />

          <PosPieceCountField value={pieceCountText} onChange={setPieceCountText} />

          <PosCheckoutLines lines={lines} onChange={onChange} />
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
