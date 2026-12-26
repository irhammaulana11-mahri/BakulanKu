import { formatRupiah, PLAN_LABELS } from '@bakulanku/shared';
import { ExternalLink, FileText } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { PreviewDrawer } from '@/components/ui/preview-drawer';
import { proofUrl } from '@/lib/billing/plan-request';
import { type Request, CYCLE_LABELS } from './plan-request-shared';

/** A drawer that shows one uploaded proof. */
export function ProofPreviewDrawer({ open, previewIndex, storeId, onClose }: { open: Request | undefined; previewIndex: number | null; storeId: string; onClose: () => void }) {
  const activeProof = open && previewIndex !== null ? open.proofs[previewIndex] : undefined;

  return (
    <PreviewDrawer
      open={activeProof !== undefined}
      onOpenChange={(isOpenDrawer) => !isOpenDrawer && onClose()}
      title={previewIndex !== null ? `Bukti Transfer ${previewIndex + 1}` : 'Bukti Transfer'}
      subtitle={open ? `Paket ${PLAN_LABELS[open.plan]} (${CYCLE_LABELS[open.cycle]}) · ${formatRupiah(open.amount)}` : undefined}
      footer={(
        <Button
          type="button"
          variant="outline"
          className="w-full border border-border bg-card text-foreground hover:bg-surface sm:w-auto"
          onClick={() => onClose()}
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
                  <a href={proofUrl(storeId, open.id, activeProof.id)} target="_blank" rel="noopener noreferrer">
                    <ExternalLink className="size-4" aria-hidden="true" />
                    Buka PDF di tab baru
                  </a>
                </Button>
              </div>
            ) : (
              // eslint-disable-next-line @next/next/no-img-element -- authenticated merchant proof endpoint
              <img
                src={proofUrl(storeId, open.id, activeProof.id)}
                alt="Bukti transfer"
                className="max-h-[60vh] w-full rounded-xl object-contain"
              />
            )}
          </div>
        </div>
      )}
    </PreviewDrawer>
  );
}
