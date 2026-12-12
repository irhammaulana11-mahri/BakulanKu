'use client';

import { PROOF_MAX_FILES, formatRupiah, PLAN_LABELS } from '@bakulanku/shared';
import { Copy, FileText, FileUp, Send } from 'lucide-react';
import { useRef, useState } from 'react';
import { ErrorBlock } from '@/components/error-block';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { NoticeBadge } from '@/components/ui/notice-badge';
import { StatusBlock } from '@/components/ui/status-block';
import { api, errorMessage, type ResponseOf } from '@/lib/api';
import { REQUEST_STATUS_LABELS, ProofError, isOpen, proofBody, proofUrl } from '@/lib/billing/plan-request';
import { useLoad } from '@/lib/use-load';
import { useMerchantStore } from '../merchant-store';

type Data = ResponseOf<'listPlanRequests'>;
type Request = Data['items'][number];

const CYCLE_LABELS = { bulanan: 'Bulanan', tahunan: 'Tahunan' } as const;
const when = new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeZone: 'Asia/Jakarta' });
const TONES = { menunggu_bukti: 'warning', menunggu_review: 'warning', disetujui: 'success', ditolak: 'outline', dibatalkan: 'neutral' } as const;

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
  const fileInput = useRef<HTMLInputElement>(null);

  async function run(work: () => Promise<unknown>, done: string) {
    setBusy(true);
    setError('');
    try {
      await work();
      setNotice(done);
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
    <section aria-labelledby="plan-request-title" className="flex flex-col gap-3 rounded-2xl border bg-surface p-5 shadow-card">
      <NoticeBadge message={notice} onDismiss={() => setNotice('')} />
      <h2 id="plan-request-title" className="text-base font-extrabold">Ganti atau perpanjang paket</h2>

      {open ? (
        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-bold">
              Paket {PLAN_LABELS[open.plan]} · {CYCLE_LABELS[open.cycle]} · {formatRupiah(open.amount)}
            </p>
            <Badge tone={TONES[open.status]}>{REQUEST_STATUS_LABELS[open.status]}</Badge>
          </div>
          {data.payTo && (
            <div className="rounded-xl border border-primary/35 bg-background p-3 text-sm">
              <p className="font-semibold">Transfer {formatRupiah(open.amount)} ke:</p>
              <p className="mt-1 font-extrabold tabular-nums">{data.payTo.bankName} {data.payTo.accountNumber}</p>
              <p className="text-muted-foreground">a.n. {data.payTo.accountHolder}</p>
              <Button
                type="button" variant="outline" className="mt-2"
                onClick={() => void navigator.clipboard.writeText(data.payTo!.accountNumber).then(() => setNotice('Nomor rekening disalin.'), () => setError('Nomor belum bisa disalin. Tekan lama pada nomornya.'))}
              >
                <Copy aria-hidden className="size-4" /> Salin nomor rekening
              </Button>
            </div>
          )}
          <p className="text-sm text-muted-foreground">
            {open.proofCount === 0 ? 'Belum ada bukti transfer.' : `${open.proofCount} berkas bukti terunggah.`} Paket Anda baru berubah setelah admin menyetujui.
          </p>
          {open.proofs.length > 0 && (
            <ul className="flex flex-wrap gap-2" aria-label="Bukti yang sudah diunggah">
              {open.proofs.map((proof, index) => (
                <li key={proof.id}>
                  <a
                    href={proofUrl(store.storeId, open.id, proof.id)} target="_blank" rel="noopener noreferrer"
                    className="inline-flex min-h-12 items-center gap-2 rounded-xl border px-3 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-ring"
                  >
                    <FileText aria-hidden className="size-4" /> Bukti {index + 1} ({proof.contentType === 'application/pdf' ? 'PDF' : 'foto'})
                  </a>
                </li>
              ))}
            </ul>
          )}
          <input
            ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp,application/pdf" className="sr-only" aria-label="Pilih bukti transfer"
            onChange={(event) => { const file = event.target.files?.[0]; if (file) void upload(file); }}
          />
          <div className="flex flex-col gap-2 sm:flex-row">
            {open.proofCount < PROOF_MAX_FILES && (
              <Button type="button" variant="outline" loading={busy} onClick={() => fileInput.current?.click()}>
                <FileUp aria-hidden className="size-4" /> Unggah bukti (foto atau PDF)
              </Button>
            )}
            {open.status === 'menunggu_bukti' && (
              <Button type="button" loading={busy} disabled={open.proofCount === 0} onClick={() => void send()}>
                <Send aria-hidden className="size-4" /> Kirim ke admin
              </Button>
            )}
            <Button type="button" variant="ghost" disabled={busy} onClick={() => void cancel()}>Batalkan permohonan</Button>
          </div>
        </div>
      ) : data.prices.length === 0 ? (
        <p className="text-sm text-muted-foreground">Harga paket belum diatur. Hubungi admin BakulanKu.</p>
      ) : (
        <fieldset className="flex flex-col gap-2" disabled={busy}>
          <legend className="mb-1 text-sm text-muted-foreground">Pilih paket dan lama langganan, lalu transfer dan unggah buktinya.</legend>
          {data.prices.map((price) => {
            const value = `${price.plan}/${price.cycle}`;
            return (
              <label key={value} className="relative flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border px-3 py-2 has-[:checked]:border-primary has-[:checked]:bg-primary/5 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-ring">
                {/* The whole row is the target: the real input covers it and is see-through. */}
                <input type="radio" name="plan-choice" value={value} checked={choice === value} onChange={() => setChoice(value)} className="absolute inset-0 size-full cursor-pointer opacity-0" />
                <span aria-hidden className={`size-5 shrink-0 rounded-full border-2 ${choice === value ? 'border-primary bg-primary' : 'border-foreground/40'}`} />
                <span className="flex-1 text-sm font-semibold">{PLAN_LABELS[price.plan]} · {CYCLE_LABELS[price.cycle]}</span>
                <span className="text-sm font-extrabold tabular-nums">{formatRupiah(price.amount)}</span>
              </label>
            );
          })}
          <Button type="button" loading={busy} disabled={!choice} onClick={() => void create()}>Ajukan paket</Button>
        </fieldset>
      )}

      {error && <p role="alert" className="text-sm font-semibold text-destructive">{error}</p>}

      {past.length > 0 && (
        <ul className="flex flex-col divide-y border-t pt-2 text-sm">
          {past.map((item) => (
            <li key={item.id} className="flex flex-col gap-0.5 py-2">
              <span className="flex items-center justify-between gap-2">
                <span className="font-semibold">{PLAN_LABELS[item.plan]} · {CYCLE_LABELS[item.cycle]} · {formatRupiah(item.amount)}</span>
                <Badge tone={TONES[item.status]}>{REQUEST_STATUS_LABELS[item.status]}</Badge>
              </span>
              <span className="text-muted-foreground">{when.format(new Date(item.createdAt))}</span>
              {item.status === 'ditolak' && item.refusalReason && <span className="text-destructive">Alasan: {item.refusalReason}</span>}
            </li>
          ))}
        </ul>
      )}
    </section>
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
