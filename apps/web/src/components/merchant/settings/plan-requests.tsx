'use client';

import { Crown } from 'lucide-react';
import { useRef, useState } from 'react';
import { ConfirmDialog } from '@/components/admin/confirm-dialog';
import { ErrorBlock } from '@/components/error-block';
import { FormError } from '@/components/form-error';
import { Button } from '@/components/ui/button';
import { NoticeBadge } from '@/components/ui/notice-badge';
import { StatusBlock } from '@/components/ui/status-block';
import { api, errorMessage } from '@/lib/api';
import { ProofError, isOpen, proofBody } from '@/lib/billing/plan-request';
import { useLoad } from '@/lib/use-load';
import { useMerchantStore } from '../merchant-store';
import { PlanChoices } from './plan-choices';
import { ProofPreviewDrawer } from './plan-proof-preview';
import { ActiveRequestHeader } from './plan-request-active-header';
import { PastRequests } from './plan-request-history';
import { ProofsBox } from './plan-request-proofs';
import type { Data, Request } from './plan-request-shared';
import { TransferInstructions } from './plan-transfer-instructions';

/**
 * Asking for a paid plan: pick the plan and cycle, transfer to the platform's account, upload the proof, and an admin decides.
 * The plan changes only when an admin approves; nothing is paid in the app.
 */
function Panel({ data, reload }: { data: Data; reload: () => void }) {
  const { store } = useMerchantStore();
  const params = { storeId: store.storeId };
  const open = data.items.find((item) => isOpen(item.status));
  const [choice, setChoice] = useState<string>('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [previewIndex, setPreviewIndex] = useState<number | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  async function run(work: () => Promise<unknown>, done: string) {
    setBusy(true);
    setError('');
    try {
      await work();
      setNotice(done);
      setConfirmCancel(false);
      setPreviewIndex(null);
      reload();
    } catch (failure) {
      setError(failure instanceof ProofError ? failure.message : errorMessage(failure));
    } finally {
      setBusy(false);
      if (fileInput.current) fileInput.current.value = '';
    }
  }

  const create = () => {
    const [plan, cycle] = choice.split('/') as [Request['plan'], Request['cycle']];
    return run(() => api.request('createPlanRequest', { params, body: { plan, cycle } }), 'Permohonan dibuat. Transfer lalu unggah buktinya.');
  };
  const upload = (file: File) => run(async () => {
    if (!open) return;
    await api.request('uploadPlanProof', { params: { ...params, requestId: open.id }, body: await proofBody(file) });
  }, 'Bukti transfer terunggah.');
  const send = () => open && run(() => api.request('submitPlanRequest', { params: { ...params, requestId: open.id } }), 'Permohonan dikirim ke admin. Kami kabari lewat WhatsApp.');
  const cancel = () => open && run(() => api.request('cancelPlanRequest', { params: { ...params, requestId: open.id } }), 'Permohonan dibatalkan.');

  const past = data.items.filter((item) => !isOpen(item.status)).slice(0, 5);

  return (
    <>
      <section aria-labelledby="plan-request-title" className="space-y-5 rounded-2xl border bg-card p-5 shadow-card sm:p-6">
        <div className="flex items-start gap-3 border-b pb-4">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-border bg-surface text-primary-strong">
            <Crown className="size-5" aria-hidden="true" />
          </span>
          <div>
            <h2 id="plan-request-title" className="text-base font-extrabold text-foreground">Ganti atau Perpanjang Paket</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Pilih paket dan siklus, transfer ke rekening platform, lalu unggah bukti transfer untuk diperiksa admin.
            </p>
          </div>
        </div>

        <NoticeBadge message={notice} onDismiss={() => setNotice('')} />

        {open ? (
          <div className="space-y-4">
            <ActiveRequestHeader open={open} />

            {data.payTo && <TransferInstructions payTo={data.payTo} amount={open.amount} onNotice={setNotice} onError={setError} />}

            <ProofsBox
              open={open} busy={busy} fileInput={fileInput}
              onPreview={setPreviewIndex} onFile={(file) => void upload(file)} onSend={() => void send()} onCancel={() => setConfirmCancel(true)}
            />
          </div>
        ) : data.prices.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border bg-surface/50 p-4 text-sm text-muted-foreground">
            Harga paket belum diatur. Hubungi admin BakulanKu.
          </p>
        ) : (
          <div className="space-y-4">
            <PlanChoices prices={data.prices} choice={choice} busy={busy} onChoice={setChoice} />

            <div className="flex justify-start border-t pt-4">
              <Button type="button" loading={busy} disabled={!choice} onClick={() => void create()} className="w-full sm:w-auto">
                Ajukan paket
              </Button>
            </div>
          </div>
        )}

        <FormError message={error || undefined} />

        {past.length > 0 && <PastRequests items={past} />}
      </section>

      <ProofPreviewDrawer open={open} previewIndex={previewIndex} storeId={store.storeId} onClose={() => setPreviewIndex(null)} />

      <ConfirmDialog
        open={confirmCancel}
        loading={busy}
        tone="destructive"
        title="Batalkan permohonan paket?"
        description="Permohonan yang dibatalkan tidak akan diproses admin. Anda bisa mengajukan ulang kapan saja."
        confirmLabel="Ya, batalkan"
        onConfirm={() => void cancel()}
        onCancel={() => setConfirmCancel(false)}
      />
    </>
  );
}

export function PlanRequestsSection() {
  const { store } = useMerchantStore();
  const load = useLoad((signal) => api.request('listPlanRequests', { params: { storeId: store.storeId }, signal }), store.storeId);
  if (load.data) return <Panel key={store.storeId} data={load.data} reload={load.reload} />;
  if (load.error) {
    // A sub-stall's plan is set from the main stall; the billing page already says so.
    if ((load.error as { code?: string }).code === 'langganan_di_lapak_utama') return null;
    return <ErrorBlock error={load.error} onRetry={load.reload} retrying={load.loading} />;
  }
  return <StatusBlock kind="loading" title="Memuat permohonan paket…" />;
}
