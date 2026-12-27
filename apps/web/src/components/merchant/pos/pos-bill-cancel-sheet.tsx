import { api } from '@/lib/api';
import type { PosBill } from '@/lib/pos/bill';
import { ReasonSheet } from '@/components/merchant/cash/reason-sheet';

/** Asks why an open bill is cancelled; the goods go back to stock. */
export function PosBillCancelSheet({ bill, storeId, open, onOpenChange, onCancelled }: {
  bill: PosBill;
  storeId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCancelled: (message: string) => void;
}) {
  return (
    <ReasonSheet
      open={open}
      onOpenChange={onOpenChange}
      title={`Batalkan bill ${bill.buyerName}?`}
      description="Semua barang di bill ini akan dikembalikan ke stok. Pembatalan bill tercatat di riwayat aktivitas."
      label="Alasan pembatalan"
      placeholder="Contoh: Pelanggan batal pesan"
      submitLabel="Ya, batalkan bill"
      onSubmitReason={async (reason) => {
        await api.request('cancelPosBill', {
          params: { storeId, orderId: bill.id },
          body: { reason },
        });
        onCancelled(`Bill ${bill.buyerName} (#${bill.number}) dibatalkan.`);
      }}
    />
  );
}
