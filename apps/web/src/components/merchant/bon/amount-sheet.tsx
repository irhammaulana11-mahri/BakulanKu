'use client';

import { formatRupiah } from '@bakulanku/shared';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { FormError } from '@/components/form-error';
import { Button } from '@/components/ui/button';
import { RupiahField } from '@/components/ui/form-controls';
import { Sheet } from '@/components/ui/sheet';
import { TextField } from '@/components/ui/text-field';
import { errorMessage } from '@/lib/api';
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
  onSubmit: (amount: number, note: string) => Promise<void>;
}

/** One amount and an optional note: used both to give bon and to take a payment. */
export function AmountSheet({ open, onOpenChange, title, description, submitLabel, max, overMessage, initialAmount = null, onSubmit }: Props) {
  const formId = useId();
  const [amount, setAmount] = useState<number | null>(initialAmount);
  const [note, setNote] = useState('');
  const [error, setError] = useState<string>();
  const [submitError, setSubmitError] = useState<unknown>(null);
  const [submitting, setSubmitting] = useState(false);

  // Starts over only when the sheet opens: a reload of the balance while typing must not wipe the amount.
  const initialRef = useRef(initialAmount);
  initialRef.current = initialAmount;
  useEffect(() => {
    if (open) { setAmount(initialRef.current); setNote(''); setError(undefined); setSubmitError(null); }
  }, [open]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const checked = checkAmount(amount, max, overMessage);
    setError(checked.ok ? undefined : checked.error);
    if (!checked.ok || submitting) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      await onSubmit(amount!, note.trim());
      onOpenChange(false);
    } catch (caught) {
      setSubmitError(caught);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Sheet open={open} onOpenChange={(next) => !submitting && onOpenChange(next)} title={title} description={description}
      footer={<Button type="submit" form={formId} size="lg" className="w-full" loading={submitting}>{submitLabel}</Button>}>
      <form id={formId} noValidate onSubmit={submit} className="flex flex-col gap-4">
        <RupiahField label="Jumlah" value={amount} onChange={(value) => { setAmount(value); setSubmitError(null); }}
          hint={max !== null ? `Paling banyak ${formatRupiah(max)}.` : undefined} error={error} />
        <TextField label="Catatan" optional placeholder="Contoh: Belanja sayur hari ini" value={note} maxLength={500} onChange={(event) => setNote(event.target.value)} />
        {submitError ? <FormError message={errorMessage(submitError)} /> : null}
      </form>
    </Sheet>
  );
}
