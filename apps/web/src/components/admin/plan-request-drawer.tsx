'use client';

import { PLAN_LABELS, formatRupiah } from '@bakulanku/shared';
import { CheckCircle2, ExternalLink, FileText, XCircle } from 'lucide-react';
import { type FormEvent } from 'react';
import { FormError } from '@/components/form-error';
import { Button } from '@/components/ui/button';
import { PreviewDrawer } from '@/components/ui/preview-drawer';
import { TextAreaField } from '@/components/ui/text-area-field';
import { adminProofUrl } from '@/lib/billing/plan-request';
import { type Item, type PlanRequestPreview, REFUSAL_PRESETS, CYCLE } from './plan-request-shared';

/** Side panel to check the transfer proof, or to type the refusal reason. */
export function PlanRequestDrawer({ preview, onPreviewChange, busy, reason, onReasonChange, actionError, onClearError, onRefuseSubmit, onApprove }: {
  preview: PlanRequestPreview | undefined;
  onPreviewChange: (next: PlanRequestPreview | undefined) => void;
  busy: boolean;
  reason: string;
  onReasonChange: (value: string) => void;
  actionError: string;
  onClearError: () => void;
  onRefuseSubmit: (event: FormEvent) => void;
  onApprove: (item: Item) => void;
}) {
  const activeProof = preview ? preview.item.proofs[preview.proofIndex] : undefined;

  return (
      <PreviewDrawer
        open={preview !== undefined}
        onOpenChange={(open) => !open && !busy && onPreviewChange(undefined)}
        title={preview
          ? preview.rejecting
            ? `Tolak permohonan ${preview.item.storeName}`
            : `Bukti Transfer · ${preview.item.storeName}`
          : 'Bukti Transfer'}
        subtitle={preview
          ? preview.rejecting
            ? 'Alasan penolakan akan dikirimkan kepada pedagang melalui WhatsApp.'
            : `Paket ${PLAN_LABELS[preview.item.plan]} (${CYCLE[preview.item.cycle]}) · ${formatRupiah(preview.item.amount)}`
          : undefined}
        footer={preview && preview.item.status === 'menunggu_review' ? (
          preview.rejecting ? (
            <div className="grid w-full grid-cols-2 gap-2.5">
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => {
                  onClearError();
                  onPreviewChange({ ...preview, rejecting: false });
                }}
                className="border border-border bg-card text-foreground hover:bg-surface"
              >
                Kembali
              </Button>
              <Button
                type="submit"
                form="refuse-plan-request-form"
                variant="destructive"
                loading={busy}
                disabled={reason.trim().length < 5}
              >
                Tolak permohonan
              </Button>
            </div>
          ) : (
            <div className="grid w-full grid-cols-2 gap-2.5">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  onClearError();
                  onReasonChange('');
                  onPreviewChange({ ...preview, rejecting: true });
                }}
                className="border border-border bg-card text-destructive hover:bg-surface"
              >
                <XCircle aria-hidden className="size-4" />
                Tolak
              </Button>
              <Button
                type="button"
                onClick={() => {
                  const target = preview.item;
                  onPreviewChange(undefined);
                  onClearError();
                  onApprove(target);
                }}
              >
                <CheckCircle2 aria-hidden className="size-4" />
                Setujui
              </Button>
            </div>
          )
        ) : undefined}
      >
        {preview && preview.rejecting ? (
          <form id="refuse-plan-request-form" onSubmit={onRefuseSubmit} noValidate className="flex flex-col gap-4">
            <div className="space-y-2">
              <p className="text-xs font-bold text-muted-foreground">Pilih alasan cepat (opsional)</p>
              <div className="flex flex-wrap gap-2">
                {REFUSAL_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => onReasonChange(preset)}
                    className="min-h-10 cursor-pointer rounded-xl border border-border bg-surface/60 px-3 py-1.5 text-left text-xs font-semibold text-foreground transition-colors hover:bg-surface"
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>

            <TextAreaField
              label="Alasan penolakan"
              value={reason}
              onChange={(event) => onReasonChange(event.target.value)}
              maxLength={300}
              hint="Minimal 5 huruf. Contoh: Nominal transfer kurang dari harga paket."
            />

            <FormError message={actionError || undefined} />
          </form>
        ) : preview && activeProof ? (
          <div className="space-y-4">
            {preview.item.proofs.length > 1 && (
              <div className="flex flex-wrap gap-2">
                {preview.item.proofs.map((proof, idx) => (
                  <Button
                    key={proof.id}
                    type="button"
                    variant={idx === preview.proofIndex ? 'default' : 'outline'}
                    onClick={() => onPreviewChange({ ...preview, proofIndex: idx })}
                    className={idx === preview.proofIndex ? '' : 'border border-border bg-card text-foreground hover:bg-surface'}
                  >
                    <FileText aria-hidden className="size-4" />
                    Bukti {idx + 1}
                  </Button>
                ))}
              </div>
            )}

            <div className="overflow-hidden rounded-2xl border bg-surface/50 p-2">
              {activeProof.contentType === 'application/pdf' ? (
                <div className="flex flex-col items-center gap-3 p-6 text-center">
                  <FileText className="size-10 text-primary-strong" aria-hidden="true" />
                  <p className="text-sm font-bold text-foreground">Dokumen PDF</p>
                  <Button asChild variant="outline" className="border border-border bg-card text-foreground hover:bg-surface">
                    <a href={adminProofUrl(preview.item.id, activeProof.id)} target="_blank" rel="noopener noreferrer">
                      <ExternalLink className="size-4" aria-hidden="true" />
                      Buka PDF di tab baru
                    </a>
                  </Button>
                </div>
              ) : (
                // eslint-disable-next-line @next/next/no-img-element -- authenticated admin proof endpoint
                <img
                  src={adminProofUrl(preview.item.id, activeProof.id)}
                  alt={`Bukti transfer ${preview.item.storeName}`}
                  className="max-h-[60vh] w-full rounded-xl object-contain"
                />
              )}
            </div>

            <div className="flex justify-end">
              <Button asChild variant="ghost" className="gap-1.5 text-xs text-muted-foreground hover:text-foreground">
                <a href={adminProofUrl(preview.item.id, activeProof.id)} target="_blank" rel="noopener noreferrer">
                  <ExternalLink className="size-3.5" aria-hidden="true" />
                  Buka ukuran penuh
                </a>
              </Button>
            </div>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">Belum ada bukti transfer yang diunggah.</p>
        )}
      </PreviewDrawer>
  );
}
