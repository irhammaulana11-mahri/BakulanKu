'use client';

import { PROOF_MAX_FILES, formatRupiah } from '@bakulanku/shared';
import { FileUp, Landmark } from 'lucide-react';
import { useRef, useState } from 'react';
import { FormError } from '@/components/form-error';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { api, errorMessage, type ResponseOf } from '@/lib/api';
import { ProofError, proofBody } from '@/lib/billing/plan-request';

type BuyerOrder = ResponseOf<'getOrder'>;

const PROOF_LABELS = { menunggu: 'Menunggu dicek pedagang', diterima: 'Diterima', ditolak: 'Belum masuk' } as const;

/**
 * Paying up front: the store's own account (the QRIS is shown beside it), and the proof of payment. The store looks at the proof
 * and says the money came in; only then the order is prepared. Nothing here moves the order by itself.
 */
export function PrepayPanel({ order, orderToken, onUploaded }: { order: BuyerOrder; orderToken?: string; onUploaded: () => void }) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const total = order.finalTotal ?? order.estimatedTotal;
  const waiting = order.proofs.some((p) => p.status === 'menunggu');
  const last = order.proofs.at(-1);

  async function upload(file: File) {
    setBusy(true);
    setError('');
    try {
      await api.request('uploadOrderProof', { params: { orderId: order.id }, body: await proofBody(file), ...(orderToken ? { orderToken } : {}) });
      onUploaded();
    } catch (failure) {
      setError(failure instanceof ProofError ? failure.message : errorMessage(failure));
    } finally {
      setBusy(false);
      if (fileInput.current) fileInput.current.value = '';
    }
  }

  return (
    <section className="space-y-3 rounded-2xl border bg-card p-5 shadow-card" aria-label="Bayar di muka">
      <div className="flex items-center justify-between gap-2 border-b pb-3">
        <h2 className="text-base font-extrabold">Bayar di muka</h2>
        <Badge tone="neutral">{formatRupiah(total)}</Badge>
      </div>
      <p className="text-sm leading-relaxed">
        Bayar {formatRupiah(total)} {order.qris && order.payTo ? 'lewat QRIS atau transfer ke rekening pedagang' : order.qris ? 'lewat QRIS pedagang' : 'dengan transfer ke rekening pedagang'},
        lalu kirim buktinya. Pesanan disiapkan setelah pedagang mengecek uangnya masuk. Uang langsung ke pedagang, tanpa biaya admin.
      </p>
      {order.payTo && (
        <div className="flex items-start gap-3 rounded-xl border bg-surface p-3 text-sm">
          <Landmark aria-hidden className="mt-0.5 size-5 shrink-0 text-primary-strong" />
          <div>
            <p className="font-bold">{order.payTo.bankName} · {order.payTo.accountNumber}</p>
            <p className="text-muted-foreground">a.n. {order.payTo.accountHolder}</p>
          </div>
        </div>
      )}

      {last?.status === 'ditolak' && (
        <p role="alert" className="rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-sm">
          Pedagang belum menemukan pembayaran Anda{last.refusalReason ? `: ${last.refusalReason}` : '.'} Kirim ulang bukti yang jelas, atau hubungi pedagang lewat WhatsApp.
        </p>
      )}
      {order.proofs.length > 0 && (
        <ul className="space-y-1.5 text-sm">
          {order.proofs.map((proof, index) => (
            <li key={proof.id} className="flex items-center justify-between gap-2">
              <span>Bukti {index + 1} ({proof.contentType === 'application/pdf' ? 'PDF' : 'foto'})</span>
              <Badge tone={proof.status === 'diterima' ? 'success' : 'outline'}>{PROOF_LABELS[proof.status]}</Badge>
            </li>
          ))}
        </ul>
      )}

      <input
        ref={fileInput}
        type="file"
        accept="image/jpeg,image/png,image/webp,application/pdf"
        className="sr-only"
        aria-label="Pilih bukti bayar"
        onChange={(event) => { const file = event.target.files?.[0]; if (file) void upload(file); }}
      />
      {order.proofs.length < PROOF_MAX_FILES && !waiting && (
        <Button type="button" loading={busy} onClick={() => fileInput.current?.click()} className="w-full gap-1.5">
          <FileUp aria-hidden className="size-4" /> {order.proofs.length > 0 ? 'Kirim bukti lagi' : 'Kirim bukti bayar'}
        </Button>
      )}
      {waiting && <p className="text-xs text-muted-foreground">Bukti sudah terkirim. Pedagang akan mengecek, mohon ditunggu.</p>}
      <FormError message={error || undefined} />
    </section>
  );
}
