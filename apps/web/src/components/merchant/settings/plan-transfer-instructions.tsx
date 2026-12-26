import { formatRupiah } from '@bakulanku/shared';
import { Copy } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { type Data } from './plan-request-shared';

/** Where to transfer, with a button that copies the account number. */
export function TransferInstructions({ payTo, amount, onNotice, onError }: {
  payTo: NonNullable<Data['payTo']>; amount: number; onNotice: (message: string) => void; onError: (message: string) => void;
}) {
  return (
    <div className="space-y-3 rounded-2xl border border-primary/35 bg-surface/50 p-4">
      <div className="flex items-center justify-between gap-2 border-b pb-2.5">
        <p className="text-sm font-extrabold text-foreground">Instruksi Transfer</p>
        <span className="text-xs font-bold tabular-nums text-primary-strong">{formatRupiah(amount)}</span>
      </div>
      <dl className="divide-y text-sm">
        <div className="flex items-center justify-between gap-3 py-2 first:pt-0">
          <dt className="text-muted-foreground">Bank</dt>
          <dd className="font-bold text-foreground">{payTo.bankName}</dd>
        </div>
        <div className="flex items-center justify-between gap-3 py-2">
          <dt className="text-muted-foreground">Nomor rekening</dt>
          <dd className="font-extrabold tabular-nums text-foreground">{payTo.accountNumber}</dd>
        </div>
        <div className="flex items-center justify-between gap-3 py-2 last:pb-0">
          <dt className="text-muted-foreground">Atas nama</dt>
          <dd className="text-right font-bold text-foreground">{payTo.accountHolder}</dd>
        </div>
      </dl>
      <Button
        type="button"
        variant="outline"
        className="w-full gap-2 border border-border bg-card text-foreground hover:bg-surface sm:w-auto"
        onClick={() => void navigator.clipboard.writeText(payTo.accountNumber).then(() => onNotice('Nomor rekening disalin.'), () => onError('Nomor belum bisa disalin. Tekan lama pada nomornya.'))}
      >
        <Copy aria-hidden className="size-4" /> Salin nomor rekening
      </Button>
    </div>
  );
}
