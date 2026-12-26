'use client';

import { type FormEvent } from 'react';
import { FormError } from '@/components/form-error';
import { TextAreaField } from '@/components/ui/text-area-field';

export function RegistrationReasonForm({ formId, onSubmit, presets, label, hint, reason, onReason, fieldError, error }: {
  formId: string;
  onSubmit: (event: FormEvent) => void;
  presets: string[];
  label: string;
  hint: string;
  reason: string;
  onReason: (value: string) => void;
  fieldError: string | undefined;
  error: string | undefined;
}) {
  return (
    <form id={formId} onSubmit={onSubmit} noValidate className="flex flex-col gap-3 rounded-2xl border bg-surface/50 p-4">
      <div className="space-y-1.5">
        <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Alasan cepat</span>
        <div className="flex flex-wrap gap-1.5">
          {presets.map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => onReason(preset)}
              className={
                reason === preset
                  ? 'min-h-12 cursor-pointer rounded-full border border-primary bg-primary-soft px-3.5 py-2 text-xs font-bold text-primary-strong'
                  : 'min-h-12 cursor-pointer rounded-full border border-border bg-card px-3.5 py-2 text-xs font-semibold text-foreground hover:bg-surface'
              }
            >
              {preset}
            </button>
          ))}
        </div>
      </div>
      <TextAreaField
        label={label}
        hint={hint}
        maxLength={300}
        autoFocus
        value={reason}
        onChange={(event) => onReason(event.target.value)}
        error={fieldError}
      />
      <FormError message={error} />
    </form>
  );
}
