'use client';

import { AlertTriangle, Check } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Sheet } from '@/components/ui/sheet';
import { TextAreaField } from '@/components/ui/text-area-field';
import { cn } from '@/lib/utils';

const CANCEL_PRESETS = ['Barang habis', 'Pembeli minta dibatalkan', 'Pembeli tidak datang', 'Pesanan tidak valid'];

export function CancelSheet({ open, buyerName, sending, canNoShow, onCancel, onClose }: {
  open: boolean;
  buyerName: string;
  sending: boolean;
  /** The order was accepted, so the buyer may simply not have come for it. */
  canNoShow: boolean;
  onCancel: (reason: string, noShow: boolean) => void;
  onClose: () => void;
}) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [noShow, setNoShow] = useState(false);

  function closeSheet() {
    setReason('');
    setError('');
    setNoShow(false);
    onClose();
  }

  function submit() {
    const trimmed = reason.trim();
    if (trimmed.length < 3) setError('Tulis alasannya, minimal 3 huruf');
    else onCancel(trimmed, canNoShow && noShow);
  }

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (next) return;
        closeSheet();
      }}
      title="Batalkan pesanan"
      description={`${buyerName} diberi tahu lewat WhatsApp. Pembatalan tercatat dan tidak bisa diurungkan.`}
      footer={(
        <div className="grid w-full grid-cols-2 gap-2.5">
          <Button
            type="button"
            variant="ghost"
            disabled={sending}
            onClick={closeSheet}
            className="border border-border bg-card text-foreground hover:bg-surface"
          >
            Kembali
          </Button>
          <Button type="button" variant="destructive" loading={sending} onClick={submit}>
            Ya, batalkan pesanan
          </Button>
        </div>
      )}
    >
      <div className="space-y-4">
        <div className="flex items-start gap-2.5 rounded-xl border border-destructive/30 bg-surface/80 p-3 text-xs leading-relaxed text-foreground">
          <AlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0 text-destructive" />
          <span>Pesanan yang dibatalkan tidak bisa dikembalikan ke status sebelumnya.</span>
        </div>
        <div className="space-y-2">
          <p className="text-xs font-semibold text-muted-foreground">Alasan cepat</p>
          <div className="flex flex-wrap gap-1.5">
            {CANCEL_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => {
                  setReason(preset);
                  setError('');
                }}
                className={cn(
                  'min-h-12 cursor-pointer rounded-lg border px-3 text-xs font-semibold transition-colors',
                  reason === preset ? 'border-primary bg-primary-soft text-primary-strong' : 'border-border bg-surface/60 text-foreground hover:bg-surface',
                )}
              >
                {preset}
              </button>
            ))}
          </div>
        </div>
        <TextAreaField
          label="Alasan"
          value={reason}
          maxLength={300}
          error={error}
          onChange={(event) => {
            setReason(event.target.value);
            setError('');
          }}
        />
        {canNoShow && (
          <label
            className={cn(
              'relative flex min-h-14 cursor-pointer items-start gap-3 rounded-xl border p-3.5 transition-colors',
              'has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring',
              noShow ? 'border-primary bg-primary-soft/75' : 'border-border bg-surface/60 hover:bg-surface',
            )}
          >
            <input
              type="checkbox"
              checked={noShow}
              onChange={(e) => setNoShow(e.target.checked)}
              className="peer sr-only"
            />
            <span
              aria-hidden
              className={cn(
                'mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-md border transition-colors',
                noShow
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-muted-foreground/50 bg-card text-transparent',
              )}
            >
              <Check className="size-3.5 stroke-[3]" />
            </span>
            <span className="text-sm leading-snug">
              <strong className="block font-bold text-foreground">Pembeli tidak datang mengambil</strong>
              <span className="mt-0.5 block text-xs text-muted-foreground">
                Dua kali tidak diambil, nomor ini wajib bayar di muka di toko Anda.
              </span>
            </span>
          </label>
        )}
      </div>
    </Sheet>
  );
}
