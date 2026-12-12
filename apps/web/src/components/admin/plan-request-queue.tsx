'use client';

import { PLAN_LABELS, formatRupiah } from '@bakulanku/shared';
import { CheckCircle2, FileText, XCircle } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { ErrorBlock } from '@/components/error-block';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { NoticeBadge } from '@/components/ui/notice-badge';
import { StatusBlock } from '@/components/ui/status-block';
import { TextField } from '@/components/ui/text-field';
import { api, errorMessage, type ResponseOf } from '@/lib/api';
import { REQUEST_STATUS_LABELS, adminProofUrl } from '@/lib/billing/plan-request';
import { ConfirmDialog } from './confirm-dialog';

type Item = ResponseOf<'adminListPlanRequests'>['items'][number];
type Filter = 'menunggu_review' | 'disetujui' | 'ditolak';

const FILTERS: { value: Filter; label: string }[] = [
  { value: 'menunggu_review', label: 'Perlu diperiksa' },
  { value: 'disetujui', label: 'Disetujui' },
  { value: 'ditolak', label: 'Ditolak' },
];
const CYCLE = { bulanan: 'Bulanan', tahunan: 'Tahunan' } as const;
const time = new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Jakarta' });

/** The queue of plan requests: look at the proof, then approve (the plan changes) or refuse with a reason. */
export function PlanRequestQueue({ onAccessLost }: { onAccessLost: (error: unknown) => void }) {
  const [filter, setFilter] = useState<Filter>('menunggu_review');
  const [items, setItems] = useState<Item[]>();
  const [pending, setPending] = useState(0);
  const [error, setError] = useState<unknown>();
  const [notice, setNotice] = useState('');
  const [approving, setApproving] = useState<Item>();
  const [refusing, setRefusing] = useState<Item>();
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');

  const load = useCallback(async () => {
    setError(undefined);
    try {
      const data = await api.request('adminListPlanRequests', { query: { status: filter } });
      setItems(data.items);
      setPending(data.pending);
    } catch (failure) {
      setError(failure);
      onAccessLost(failure);
    }
  }, [filter, onAccessLost]);
  useEffect(() => { setItems(undefined); void load(); }, [load]);

  async function decide(work: () => Promise<unknown>, done: string) {
    setBusy(true);
    setActionError('');
    try {
      await work();
      setApproving(undefined);
      setRefusing(undefined);
      setReason('');
      setNotice(done);
      await load();
    } catch (failure) {
      setActionError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <NoticeBadge message={notice} onDismiss={() => setNotice('')} />
      <div role="tablist" aria-label="Status permohonan" className="flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <Button key={f.value} role="tab" aria-selected={filter === f.value} variant={filter === f.value ? 'default' : 'outline'} onClick={() => setFilter(f.value)}>
            {f.label}{f.value === 'menunggu_review' && pending > 0 ? ` (${pending})` : ''}
          </Button>
        ))}
      </div>

      {error ? <ErrorBlock error={error} onRetry={() => void load()} />
        : !items ? <StatusBlock kind="loading" title="Memuat permohonan…" />
        : items.length === 0 ? <StatusBlock kind="empty" title="Tidak ada permohonan" description="Permohonan paket dari pedagang muncul di sini." />
        : (
          <ul className="flex flex-col gap-3">
            {items.map((item) => (
              <li key={item.id} className="flex flex-col gap-2 rounded-2xl border bg-surface p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-extrabold">{item.storeName}</p>
                  <Badge tone={item.status === 'disetujui' ? 'success' : item.status === 'menunggu_review' ? 'warning' : 'neutral'}>{REQUEST_STATUS_LABELS[item.status]}</Badge>
                </div>
                <p className="text-sm">
                  Paket {PLAN_LABELS[item.plan]} · {CYCLE[item.cycle]} · <strong>{formatRupiah(item.amount)}</strong>
                  <span className="text-muted-foreground"> · diajukan {time.format(new Date(item.createdAt))} WIB</span>
                </p>
                <div className="flex flex-wrap gap-2">
                  {item.proofs.map((proof, index) => (
                    <a
                      key={proof.id} href={adminProofUrl(item.id, proof.id)} target="_blank" rel="noopener noreferrer"
                      className="inline-flex min-h-12 items-center gap-2 rounded-xl border px-3 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-ring"
                    >
                      <FileText aria-hidden className="size-4" /> Bukti {index + 1} ({proof.contentType === 'application/pdf' ? 'PDF' : 'foto'})
                    </a>
                  ))}
                </div>
                {item.status === 'ditolak' && item.refusalReason && <p className="text-sm text-muted-foreground">Alasan: {item.refusalReason}</p>}
                {item.status === 'menunggu_review' && (
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <Button onClick={() => { setActionError(''); setApproving(item); }}><CheckCircle2 aria-hidden className="size-4" /> Setujui</Button>
                    <Button variant="outline" onClick={() => { setActionError(''); setReason(''); setRefusing(item); }}><XCircle aria-hidden className="size-4" /> Tolak</Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}

      <ConfirmDialog
        open={approving !== undefined} loading={busy}
        title="Setujui permohonan ini?"
        description={approving ? `Pastikan uang ${formatRupiah(approving.amount)} dari ${approving.storeName} sudah masuk ke rekening. Paket toko akan berubah ke ${PLAN_LABELS[approving.plan]} (${CYCLE[approving.cycle].toLowerCase()}) dan tagihan dicatat lunas.${actionError ? ` ${actionError}` : ''}` : ''}
        confirmLabel="Ya, setujui"
        onConfirm={() => approving && void decide(() => api.request('adminApprovePlanRequest', { params: { requestId: approving.id } }), 'Permohonan disetujui. Pedagang diberi kabar lewat WhatsApp.')}
        onCancel={() => setApproving(undefined)}
      />
      {refusing && (
        <div role="dialog" aria-modal="true" aria-labelledby="refuse-title" className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/50 p-4">
          <div className="flex w-full max-w-md flex-col gap-3 rounded-2xl bg-surface p-5">
            <h2 id="refuse-title" className="text-lg font-extrabold">Tolak permohonan {refusing.storeName}</h2>
            <TextField label="Alasan (dikirim ke pedagang)" value={reason} onChange={(event) => setReason(event.target.value)} maxLength={300} hint="Contoh: jumlah transfer kurang dari harga paket." />
            {actionError && <p role="alert" className="text-sm font-semibold text-destructive">{actionError}</p>}
            <div className="flex gap-2">
              <Button variant="outline" disabled={busy} onClick={() => setRefusing(undefined)}>Batal</Button>
              <Button loading={busy} disabled={reason.trim().length < 5} onClick={() => void decide(() => api.request('adminRefusePlanRequest', { params: { requestId: refusing.id }, body: { reason: reason.trim() } }), 'Permohonan ditolak. Pedagang diberi kabar lewat WhatsApp.')}>Tolak permohonan</Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
