'use client';

import { PROOF_MAX_FILES, formatRupiah, PLAN_LABELS } from '@bakulanku/shared';
import { Check, Copy, Crown, ExternalLink, Eye, FileText, FileUp, Send, XCircle } from 'lucide-react';
import { useRef, useState } from 'react';
import { ConfirmDialog } from '@/components/admin/confirm-dialog';
import { ErrorBlock } from '@/components/error-block';
import { FormError } from '@/components/form-error';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { NoticeBadge } from '@/components/ui/notice-badge';
import { PreviewDrawer } from '@/components/ui/preview-drawer';
import { StatusBlock } from '@/components/ui/status-block';
import { api, errorMessage, type ResponseOf } from '@/lib/api';
import { REQUEST_STATUS_LABELS, ProofError, isOpen, proofBody, proofUrl, yearlySaving } from '@/lib/billing/plan-request';
import { useLoad } from '@/lib/use-load';
import { cn } from '@/lib/utils';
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
  const activeProof = open && previewIndex !== null ? open.proofs[previewIndex] : undefined;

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
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-surface/70 p-4">
              <div>
                <p className="text-xs font-semibold text-muted-foreground">Permohonan aktif</p>
                <p className="mt-0.5 text-base font-extrabold text-foreground">
                  Paket {PLAN_LABELS[open.plan]} · {CYCLE_LABELS[open.cycle]}
                </p>
                <p className="text-sm font-extrabold tabular-nums text-primary-strong">{formatRupiah(open.amount)}</p>
              </div>
              <Badge tone={TONES[open.status]}>{REQUEST_STATUS_LABELS[open.status]}</Badge>
            </div>

            {data.payTo && (
              <div className="space-y-3 rounded-2xl border border-primary/35 bg-surface/50 p-4">
                <div className="flex items-center justify-between gap-2 border-b pb-2.5">
                  <p className="text-sm font-extrabold text-foreground">Instruksi Transfer</p>
                  <span className="text-xs font-bold tabular-nums text-primary-strong">{formatRupiah(open.amount)}</span>
                </div>
                <dl className="divide-y text-sm">
                  <div className="flex items-center justify-between gap-3 py-2 first:pt-0">
                    <dt className="text-muted-foreground">Bank</dt>
                    <dd className="font-bold text-foreground">{data.payTo.bankName}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-3 py-2">
                    <dt className="text-muted-foreground">Nomor rekening</dt>
                    <dd className="font-extrabold tabular-nums text-foreground">{data.payTo.accountNumber}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-3 py-2 last:pb-0">
                    <dt className="text-muted-foreground">Atas nama</dt>
                    <dd className="text-right font-bold text-foreground">{data.payTo.accountHolder}</dd>
                  </div>
                </dl>
                <Button
                  type="button"
                  variant="outline"
                  className="w-full gap-2 border border-border bg-card text-foreground hover:bg-surface sm:w-auto"
                  onClick={() => void navigator.clipboard.writeText(data.payTo!.accountNumber).then(() => setNotice('Nomor rekening disalin.'), () => setError('Nomor belum bisa disalin. Tekan lama pada nomornya.'))}
                >
                  <Copy aria-hidden className="size-4" /> Salin nomor rekening
                </Button>
              </div>
            )}

            <div className="space-y-3 rounded-2xl border border-border bg-card p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-bold text-foreground">
                  Bukti transfer ({open.proofCount}/{PROOF_MAX_FILES})
                </p>
                <p className="text-xs text-muted-foreground">
                  Paket baru aktif setelah admin menyetujui bukti Anda.
                </p>
              </div>

              {open.proofs.length > 0 ? (
                <ul className="flex flex-wrap gap-2" aria-label="Bukti yang sudah diunggah">
                  {open.proofs.map((proof, index) => (
                    <li key={proof.id}>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => setPreviewIndex(index)}
                        className="gap-1.5 border border-border bg-surface/60 text-xs text-foreground hover:bg-surface"
                      >
                        <Eye aria-hidden className="size-3.5 text-primary-strong" />
                        Bukti {index + 1} ({proof.contentType === 'application/pdf' ? 'PDF' : 'foto'})
                      </Button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-muted-foreground">Belum ada bukti transfer yang diunggah.</p>
              )}

              <input
                ref={fileInput}
                type="file"
                accept="image/jpeg,image/png,image/webp,application/pdf"
                className="sr-only"
                aria-label="Pilih bukti transfer"
                onChange={(event) => { const file = event.target.files?.[0]; if (file) void upload(file); }}
              />

              <div className="flex flex-col gap-2 border-t pt-3 sm:flex-row sm:flex-wrap sm:items-center">
                {open.proofCount < PROOF_MAX_FILES && (
                  <Button
                    type="button"
                    variant="outline"
                    loading={busy}
                    onClick={() => fileInput.current?.click()}
                    className="w-full gap-1.5 border border-border bg-card text-foreground hover:bg-surface sm:w-auto"
                  >
                    <FileUp aria-hidden className="size-4" /> Unggah bukti
                  </Button>
                )}
                {open.status === 'menunggu_bukti' && (
                  <Button
                    type="button"
                    loading={busy}
                    disabled={open.proofCount === 0}
                    onClick={() => void send()}
                    className="w-full gap-1.5 sm:w-auto"
                  >
                    <Send aria-hidden className="size-4" /> Kirim ke admin
                  </Button>
                )}
                <Button
                  type="button"
                  variant="ghost"
                  disabled={busy}
                  onClick={() => setConfirmCancel(true)}
                  className="w-full gap-1.5 text-destructive hover:bg-surface sm:ml-auto sm:w-auto"
                >
                  <XCircle aria-hidden className="size-4" /> Batalkan permohonan
                </Button>
              </div>
            </div>
          </div>
        ) : data.prices.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border bg-surface/50 p-4 text-sm text-muted-foreground">
            Harga paket belum diatur. Hubungi admin BakulanKu.
          </p>
        ) : (
          <div className="space-y-4">
            <fieldset disabled={busy} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <legend className="sr-only">Pilih paket dan siklus langganan</legend>
              {data.prices.map((price) => {
                const value = `${price.plan}/${price.cycle}`;
                const selected = choice === value;
                const saving = price.cycle === 'tahunan' ? yearlySaving(data.prices, price.plan) : null;
                return (
                  <label
                    key={value}
                    className={cn(
                      'relative flex min-h-20 cursor-pointer items-center justify-between gap-3 rounded-2xl border p-4 transition-all has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring',
                      selected
                        ? 'border-primary bg-primary-soft/50 ring-1 ring-primary/25'
                        : 'border-border bg-surface/40 hover:bg-surface',
                    )}
                  >
                    <input
                      type="radio"
                      name="plan-choice"
                      value={value}
                      checked={selected}
                      onChange={() => setChoice(value)}
                      className="absolute inset-0 size-full cursor-pointer opacity-0"
                    />
                    <div className="flex items-center gap-3">
                      <span
                        aria-hidden="true"
                        className={cn(
                          'flex size-5 shrink-0 items-center justify-center rounded-full border-2 transition-colors',
                          selected ? 'border-primary bg-primary text-primary-foreground' : 'border-muted-foreground/40 bg-card',
                        )}
                      >
                        {selected && <Check className="size-3" />}
                      </span>
                      <div>
                        <p className="text-sm font-extrabold text-foreground">{PLAN_LABELS[price.plan]}</p>
                        <p className="text-xs text-muted-foreground">{CYCLE_LABELS[price.cycle]}</p>
                        {saving && (
                          <p className="mt-1 text-xs font-bold text-success-strong">
                            Hemat {formatRupiah(saving.amount)}{saving.freeMonths ? ` (setara ${saving.freeMonths} bulan gratis)` : ''}
                          </p>
                        )}
                      </div>
                    </div>
                    <span className="text-base font-extrabold tabular-nums text-primary-strong">
                      {formatRupiah(price.amount)}
                    </span>
                  </label>
                );
              })}
            </fieldset>

            <div className="flex justify-start border-t pt-4">
              <Button type="button" loading={busy} disabled={!choice} onClick={() => void create()} className="w-full sm:w-auto">
                Ajukan paket
              </Button>
            </div>
          </div>
        )}

        <FormError message={error || undefined} />

        {past.length > 0 && (
          <div className="space-y-3 border-t pt-4">
            <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Riwayat Permohonan Sebelumnya</h3>
            <ul className="divide-y rounded-xl border border-border bg-surface/40">
              {past.map((item) => (
                <li key={item.id} className="space-y-1 p-3.5 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-foreground">
                      {PLAN_LABELS[item.plan]} · {CYCLE_LABELS[item.cycle]} · <span className="tabular-nums">{formatRupiah(item.amount)}</span>
                    </span>
                    <Badge tone={TONES[item.status]}>{REQUEST_STATUS_LABELS[item.status]}</Badge>
                  </div>
                  <p className="text-xs text-muted-foreground">{when.format(new Date(item.createdAt))}</p>
                  {item.status === 'ditolak' && item.refusalReason && (
                    <p className="text-xs font-medium text-destructive">Alasan: {item.refusalReason}</p>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <PreviewDrawer
        open={activeProof !== undefined}
        onOpenChange={(isOpenDrawer) => !isOpenDrawer && setPreviewIndex(null)}
        title={previewIndex !== null ? `Bukti Transfer ${previewIndex + 1}` : 'Bukti Transfer'}
        subtitle={open ? `Paket ${PLAN_LABELS[open.plan]} (${CYCLE_LABELS[open.cycle]}) · ${formatRupiah(open.amount)}` : undefined}
        footer={(
          <Button
            type="button"
            variant="outline"
            className="w-full border border-border bg-card text-foreground hover:bg-surface sm:w-auto"
            onClick={() => setPreviewIndex(null)}
          >
            Tutup
          </Button>
        )}
      >
        {open && activeProof && (
          <div className="space-y-4">
            <div className="overflow-hidden rounded-2xl border bg-surface/50 p-2">
              {activeProof.contentType === 'application/pdf' ? (
                <div className="flex flex-col items-center gap-3 p-6 text-center">
                  <FileText className="size-10 text-primary-strong" aria-hidden="true" />
                  <p className="text-sm font-bold text-foreground">Dokumen PDF</p>
                  <Button asChild variant="outline" className="border border-border bg-card text-foreground hover:bg-surface">
                    <a href={proofUrl(store.storeId, open.id, activeProof.id)} target="_blank" rel="noopener noreferrer">
                      <ExternalLink className="size-4" aria-hidden="true" />
                      Buka PDF di tab baru
                    </a>
                  </Button>
                </div>
              ) : (
                // eslint-disable-next-line @next/next/no-img-element -- authenticated merchant proof endpoint
                <img
                  src={proofUrl(store.storeId, open.id, activeProof.id)}
                  alt="Bukti transfer"
                  className="max-h-[60vh] w-full rounded-xl object-contain"
                />
              )}
            </div>
          </div>
        )}
      </PreviewDrawer>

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
