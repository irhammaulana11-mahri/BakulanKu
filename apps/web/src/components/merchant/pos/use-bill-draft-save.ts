import { useRef, useState } from 'react';
import { api, newIdempotencyKey } from '@/lib/api';
import type { PosBill } from '@/lib/pos/bill';
import type { PricedLine } from '@/lib/pos/sale';

type UpdatedBill = Awaited<ReturnType<typeof api.request<'addPosBillItems'>>>;

/** Adds the lines rung up on top of an open bill. The idempotency key is kept until the request succeeds, so a retry never adds twice. */
export function useSaveBillDraft({ storeId, activeBill, lines, onAdded, onFailed }: {
  storeId: string;
  activeBill: PosBill | null;
  lines: PricedLine[];
  onAdded: (updated: UpdatedBill) => void;
  onFailed: (failure: unknown) => void;
}) {
  const draftKey = useRef<{ for: string; value: string } | null>(null);
  const [saving, setSaving] = useState(false);

  async function save() {
    if (!activeBill || lines.length === 0 || saving) return;
    const items = lines.map((l) => ({
      productId: l.line.productId,
      unitId: l.line.unitId,
      quantity: l.line.quantity,
    }));
    const signature = JSON.stringify(['add', activeBill.id, items]);
    if (draftKey.current?.for !== signature) {
      draftKey.current = { for: signature, value: newIdempotencyKey() };
    }
    setSaving(true);
    try {
      const updated = await api.request('addPosBillItems', {
        params: { storeId, orderId: activeBill.id },
        body: { items },
        idempotencyKey: draftKey.current.value,
      });
      draftKey.current = null;
      onAdded(updated);
    } catch (failure) {
      onFailed(failure);
    } finally {
      setSaving(false);
    }
  }

  return { saving, save };
}
