import type { RefObject } from 'react';
import { PROOF_MAX_FILES } from '@bakulanku/shared';
import { Eye, FileUp, Send, XCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { type Request } from './plan-request-shared';

/** The proofs uploaded so far, and the buttons to upload, send to admin or cancel. */
export function ProofsBox({ open, busy, fileInput, onPreview, onFile, onSend, onCancel }: {
  open: Request; busy: boolean; fileInput: RefObject<HTMLInputElement | null>;
  onPreview: (index: number) => void; onFile: (file: File) => void; onSend: () => void; onCancel: () => void;
}) {
  return (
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
                onClick={() => onPreview(index)}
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
        onChange={(event) => { const file = event.target.files?.[0]; if (file) onFile(file); }}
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
            onClick={() => onSend()}
            className="w-full gap-1.5 sm:w-auto"
          >
            <Send aria-hidden className="size-4" /> Kirim ke admin
          </Button>
        )}
        <Button
          type="button"
          variant="ghost"
          disabled={busy}
          onClick={() => onCancel()}
          className="w-full gap-1.5 text-destructive hover:bg-surface sm:ml-auto sm:w-auto"
        >
          <XCircle aria-hidden className="size-4" /> Batalkan permohonan
        </Button>
      </div>
    </div>
  );
}
