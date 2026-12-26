'use client';

import { formatRupiah } from '@bakulanku/shared';
import { useRef, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { PreviewDrawer } from '@/components/ui/preview-drawer';
import { api, newIdempotencyKey } from '@/lib/api';
import { validateBillBuyerName, type PosBill } from '@/lib/pos/bill';
import type { PricedLine } from '@/lib/pos/sale';
import { useSay } from '@/components/merchant/merchant-store';
import { PosBillSubmitError } from './pos-bill-submit-error';
import { PosBillTargetPicker } from './pos-bill-target-picker';

/** Modal to save the current Kasir cart into a new bill or append to an existing open bill. */
export function PosSaveToBillSheet({
  open,
  onOpenChange,
  storeId,
  lines,
  total,
  openBills,
  maxBills,
  onDone,
  onReloadBills,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  storeId: string;
  lines: readonly PricedLine[];
  total: number;
  openBills: readonly PosBill[];
  maxBills: number;
  onDone: (message: string) => void;
  onReloadBills: () => void;
}) {
  const say = useSay();
  const isFull = openBills.length >= maxBills;
  const [target, setTarget] = useState<'new' | string>(isFull && openBills[0] ? openBills[0].id : 'new');
  const [buyerName, setBuyerName] = useState('');
  const [nameError, setNameError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [submitError, setSubmitError] = useState<unknown>(null);
  const idempKey = useRef<{ for: string; value: string } | null>(null);

  const effectiveTarget = target === 'new' && isFull && openBills[0] ? openBills[0].id : target;

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (lines.length === 0 || saving) return;
    setSubmitError(null);
    const items = lines.map((l) => ({
      productId: l.line.productId,
      unitId: l.line.unitId,
      quantity: l.line.quantity,
    }));

    if (effectiveTarget === 'new') {
      const err = validateBillBuyerName(buyerName);
      if (err) {
        setNameError(err);
        return;
      }
      setNameError(null);
      const trimmed = buyerName.trim();
      const signature = JSON.stringify(['open', trimmed, items]);
      if (idempKey.current?.for !== signature) {
        idempKey.current = { for: signature, value: newIdempotencyKey() };
      }
      setSaving(true);
      try {
        const created = await api.request('openPosBill', {
          params: { storeId },
          body: { buyerName: trimmed, items },
          idempotencyKey: idempKey.current.value,
        });
        idempKey.current = null;
        setBuyerName('');
        onDone(`Bill ${created.buyerName} (#${created.number}) dibuka.`);
      } catch (failure) {
        setSubmitError(failure);
      } finally {
        setSaving(false);
      }
      return;
    }

    const signature = JSON.stringify(['add', effectiveTarget, items]);
    if (idempKey.current?.for !== signature) {
      idempKey.current = { for: signature, value: newIdempotencyKey() };
    }
    setSaving(true);
    try {
      const updated = await api.request('addPosBillItems', {
        params: { storeId, orderId: effectiveTarget },
        body: { items },
        idempotencyKey: idempKey.current.value,
      });
      idempKey.current = null;
      onDone(say(`Barang ditambahkan ke bill ${updated.buyerName} (#${updated.number}).`));
    } catch (failure) {
      setSubmitError(failure);
    } finally {
      setSaving(false);
    }
  }

  return (
    <PreviewDrawer
      open={open}
      onOpenChange={(next) => {
        if (!saving) onOpenChange(next);
      }}
      title="Simpan keranjang ke bill"
      subtitle={say(`${lines.length} jenis barang · ${formatRupiah(total)}`)}
      footer={(
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button
            type="button"
            variant="outline"
            disabled={saving}
            onClick={() => onOpenChange(false)}
            className="w-full border border-border bg-card text-foreground hover:bg-surface sm:w-auto"
          >
            Batal
          </Button>
          <Button
            type="submit"
            form="save-to-bill-form"
            loading={saving}
            disabled={saving || (effectiveTarget === 'new' && isFull)}
            className="w-full sm:w-auto"
          >
            {effectiveTarget === 'new' ? 'Simpan bill baru' : 'Tambahkan ke bill'}
          </Button>
        </div>
      )}
    >
      <form id="save-to-bill-form" onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        <PosBillTargetPicker
          effectiveTarget={effectiveTarget}
          isFull={isFull}
          maxBills={maxBills}
          openBills={openBills}
          buyerName={buyerName}
          nameError={nameError}
          onTarget={(next) => { setTarget(next); setSubmitError(null); }}
          onBuyerName={(value) => {
            setBuyerName(value);
            if (nameError) setNameError(validateBillBuyerName(value));
          }}
        />

        {submitError !== null && (
          <PosBillSubmitError
            error={submitError}
            onReload={() => {
              idempKey.current = null;
              onReloadBills();
              setSubmitError(null);
            }}
          />
        )}
      </form>
    </PreviewDrawer>
  );
}
