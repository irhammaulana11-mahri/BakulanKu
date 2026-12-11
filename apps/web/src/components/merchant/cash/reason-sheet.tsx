'use client';

import { useEffect, useId, useState, type FormEvent } from 'react';
import { AlertTriangle } from 'lucide-react';
import { FormError } from '@/components/form-error';
import { Button } from '@/components/ui/button';
import { PreviewDrawer } from '@/components/ui/preview-drawer';
import { TextField } from '@/components/ui/text-field';
import { errorMessage } from '@/lib/api';
import { validateCashReason } from '@/lib/merchant/cash';
import { useHydrated } from '@/lib/use-hydrated';

interface ReasonSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  label: string;
  placeholder: string;
  submitLabel: string;
  onSubmitReason: (reason: string) => Promise<void>;
}

export function ReasonSheet({
  open,
  onOpenChange,
  title,
  description,
  label,
  placeholder,
  submitLabel,
  onSubmitReason,
}: ReasonSheetProps) {
  const hydrated = useHydrated();
  const formId = useId();
  const [reason, setReason] = useState('');
  const [fieldError, setFieldError] = useState<string | undefined>(undefined);
  const [apiError, setApiError] = useState<unknown>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (open) {
      setReason('');
      setFieldError(undefined);
      setApiError(null);
    }
  }, [open]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const validation = validateCashReason(reason);
    if (validation) {
      setFieldError(validation);
      return;
    }

    setFieldError(undefined);
    setApiError(null);
    setSubmitting(true);
    try {
      await onSubmitReason(reason.trim());
      onOpenChange(false);
    } catch (error) {
      setApiError(error);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <PreviewDrawer
      open={open}
      onOpenChange={(next) => !submitting && onOpenChange(next)}
      title={title}
      footer={(
        <div className="grid w-full grid-cols-2 gap-2.5">
          <Button
            type="button"
            variant="outline"
            onClick={() => !submitting && onOpenChange(false)}
            disabled={submitting}
          >
            Batal
          </Button>
          <Button
            type="submit"
            form={formId}
            variant="destructive"
            loading={submitting}
            disabled={!hydrated}
          >
            {submitLabel}
          </Button>
        </div>
      )}
    >
      <form id={formId} noValidate onSubmit={handleSubmit} className="flex flex-col gap-4">
        <div className="flex items-start gap-2.5 rounded-xl border border-primary/25 bg-primary-soft/60 p-3.5 text-xs leading-relaxed text-foreground">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-primary-dark" aria-hidden="true" />
          <p>{description}</p>
        </div>
        <TextField
          subtle
          autoFocus
          label={label}
          placeholder={placeholder}
          value={reason}
          onChange={(event) => {
            setReason(event.target.value);
            setFieldError(undefined);
            setApiError(null);
          }}
          error={fieldError}
        />
        {apiError ? <FormError message={errorMessage(apiError)} /> : null}
      </form>
    </PreviewDrawer>
  );
}
