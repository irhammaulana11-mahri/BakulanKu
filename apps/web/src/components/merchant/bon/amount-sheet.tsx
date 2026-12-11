'use client';

import { formatRupiah } from '@bakulanku/shared';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { FormError } from '@/components/form-error';
import { Button } from '@/components/ui/button';
import { RupiahField } from '@/components/ui/form-controls';
import { PreviewDrawer } from '@/components/ui/preview-drawer';
import { TextField } from '@/components/ui/text-field';
import { errorMessage, newIdempotencyKey } from '@/lib/api';
import { checkAmount } from '@/lib/merchant/bon';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  submitLabel: string;
  /** Most that may be typed (room under the limit, or what is owed). */
  max: number | null;
  overMessage: string;
  /** Pre-fills the amount (paying it all is the usual case). */
  initialAmount?: number | null;
  /** `key` stays the same for a retry of the same entry, so a lost answer cannot record it twice. */
  onSubmit: (amount: number, note: string, key: string) => Promise<void>;
}

/** One amount and an optional note: used both to give bon and to take a payment. */
export function AmountSheet({ open, onOpenChange, title, description, submitLabel, max, overMessage, initialAmount = null, onSubmit }: Props) {
  const formId = useId();
  const [amount, setAmount] = useState<number | null>(initialAmount);
  const [note, setNote] = useState('');
  const [error, setError] = useState<string>();
  const [submitError, setSubmitError] = useState<unknown>(null);
  const [submitting, setSubmitting] = useState(false);
  const keyRef = useRef<string | null>(null);

  // Starts over only when the sheet opens: a reload of the balance while typing must not wipe the amount.
  const initialRef = useRef(initialAmount);
  initialRef.current = initialAmount;
  useEffect(() => {
    if (open) {
      keyRef.current = null;
      setAmount(initialRef.current);
      setNote('');
      setError(undefined);
      setSubmitError(null);
    }
  }, [open]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const checked = checkAmount(amount, max, overMessage);
    setError(checked.ok ? undefined : checked.error);
    if (!checked.ok || submitting) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      const key = (keyRef.current ??= newIdempotencyKey());
      await onSubmit(amount!, note.trim(), key);
      keyRef.current = null;
      onOpenChange(false);
    } catch (caught) {
      setSubmitError(caught);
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
          <Button type="submit" form={formId} loading={submitting}>
            {submitLabel}
          </Button>
        </div>
      )}
    >
      <form id={formId} noValidate onSubmit={submit} className="flex flex-col gap-4">
        <div className="rounded-xl border border-border/70 bg-surface p-3.5 text-xs leading-relaxed text-muted-foreground">
          {description}
        </div>
        <RupiahField
          label="Jumlah"
          value={amount}
          onChange={(value) => {
            keyRef.current = null;
            setAmount(value);
            setSubmitError(null);
          }}
          hint={max !== null ? `Maksimal ${formatRupiah(max)}.` : undefined}
          error={error}
        />
        <TextField
          subtle
          label="Catatan"
          optional
          placeholder="Contoh: Belanja sayur hari ini"
          value={note}
          maxLength={500}
          onChange={(event) => {
            keyRef.current = null;
            setNote(event.target.value);
          }}
        />
        {submitError ? <FormError message={errorMessage(submitError)} /> : null}
      </form>
    </PreviewDrawer>
  );
}
