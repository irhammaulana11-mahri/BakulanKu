'use client';

import type { FormEvent } from 'react';
import { FormError } from '@/components/form-error';
import { Button } from '@/components/ui/button';
import { PreviewDrawer } from '@/components/ui/preview-drawer';
import { TextField } from '@/components/ui/text-field';
import { errorMessage } from '@/lib/api';
import { CANCEL_REASON_PRESETS } from '@/lib/buyer/order-status';
import { cn } from '@/lib/utils';
import { OTHER_REASON } from './order-status-parts';

/** Asks the buyer why the order is cancelled: a preset reason or one they type. */
export function OrderCancelDrawer({ open, cancelling, hydrated, reasonChoice, customReason, cancelError, apiError, onOpenChange, onChoice, onCustom, onSubmit }: {
  open: boolean;
  cancelling: boolean;
  hydrated: boolean;
  reasonChoice: string;
  customReason: string;
  /** What is wrong with the reason, if anything. */
  cancelError: string | undefined;
  /** What the server said when it refused. */
  apiError: unknown;
  onOpenChange: (open: boolean) => void;
  onChoice: (value: string) => void;
  onCustom: (value: string) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  return (
    <PreviewDrawer
      open={open}
      onOpenChange={(next) => !cancelling && onOpenChange(next)}
      title="Batalkan pesanan?"
      subtitle="Pesanan yang sudah dibatalkan tidak bisa dikembalikan."
      footer={(
        <div className="grid w-full grid-cols-2 gap-2.5">
          <Button
            type="button"
            variant="ghost"
            disabled={cancelling}
            onClick={() => onOpenChange(false)}
            className="border border-border bg-card text-foreground hover:bg-surface"
          >
            Kembali
          </Button>
          <Button
            type="submit"
            form="buyer-cancel-form"
            variant="destructive"
            loading={cancelling}
            disabled={!hydrated}
          >
            Ya, batalkan
          </Button>
        </div>
      )}
    >
      <form id="buyer-cancel-form" noValidate onSubmit={onSubmit} className="flex flex-col gap-4">
        <fieldset className="flex flex-col gap-2">
          <legend className="text-sm font-bold text-foreground">Pilih alasan</legend>
          <div className="grid grid-cols-1 gap-2">
            {[
              ...CANCEL_REASON_PRESETS.map((label) => ({ value: label, label })),
              { value: OTHER_REASON, label: 'Alasan lain' },
            ].map(({ value, label }) => {
              const selected = reasonChoice === value;
              return (
                <label
                  key={value}
                  className={cn(
                    'relative flex min-h-13 cursor-pointer items-center rounded-xl border px-3.5 py-2.5 text-sm transition-colors',
                    'has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring',
                    selected
                      ? 'border-primary bg-primary-soft/80 font-bold text-primary-strong'
                      : 'border-border bg-surface/60 font-semibold text-foreground hover:bg-surface',
                  )}
                >
                  <span>{label}</span>
                  <input
                    type="radio"
                    name="cancel-reason"
                    value={value}
                    checked={selected}
                    onChange={() => onChoice(value)}
                    className="absolute inset-0 cursor-pointer appearance-none rounded-xl opacity-0"
                  />
                </label>
              );
            })}
          </div>
          {reasonChoice !== OTHER_REASON && cancelError && <FormError message={cancelError} />}
        </fieldset>

        {reasonChoice === OTHER_REASON && (
          <TextField
            subtle
            label="Tulis alasan pembatalan"
            placeholder="Contoh: Mau ganti belanja besok"
            value={customReason}
            onChange={(event) => onCustom(event.target.value)}
            error={cancelError}
          />
        )}

        {apiError ? <FormError message={errorMessage(apiError)} /> : null}
      </form>
    </PreviewDrawer>
  );
}
