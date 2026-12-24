'use client';

import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { FormError } from '@/components/form-error';
import { Button } from '@/components/ui/button';
import { RupiahField } from '@/components/ui/form-controls';
import { PreviewDrawer } from '@/components/ui/preview-drawer';
import { TextField } from '@/components/ui/text-field';
import { api, errorMessage, newIdempotencyKey } from '@/lib/api';

/** Gives a worker an advance. The money goes out now; later slips take it back in instalments. */
export function AdvanceSheet({ open, onOpenChange, storeId, workerId, workerName, onSaved }: {
  open: boolean; onOpenChange: (open: boolean) => void; storeId: string; workerId: string; workerName: string; onSaved: () => void;
}) {
  const formId = useId();
  const [amount, setAmount] = useState<number | null>(null);
  const [note, setNote] = useState('');
  const [fieldError, setFieldError] = useState('');
  const [submitError, setSubmitError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  // One key per opening: a retry after a failed answer is the same advance, not a second one.
  const key = useRef('');
  useEffect(() => { if (open) { key.current = newIdempotencyKey(); setAmount(null); setNote(''); setFieldError(''); setSubmitError(''); } }, [open]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!amount || amount <= 0) { setFieldError('Isi jumlah kasbon.'); return; }
    setFieldError(''); setSubmitError(''); setSubmitting(true);
    try {
      await api.request('addAdvance', { params: { storeId, workerId }, body: { amount, ...(note.trim() ? { note: note.trim() } : {}) }, idempotencyKey: key.current });
      onSaved();
      onOpenChange(false);
    } catch (error) {
      setSubmitError(errorMessage(error));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <PreviewDrawer
      open={open}
      onOpenChange={(next) => !submitting && onOpenChange(next)}
      title="Beri kasbon"
      subtitle={`${workerName}. Uangnya tercatat keluar hari ini sebagai pengeluaran gaji. Slip berikutnya memotongnya tanpa uang keluar lagi.`}
      footer={(
        <div className="grid grid-cols-2 gap-2.5">
          <Button type="button" variant="ghost" disabled={submitting} onClick={() => onOpenChange(false)} className="border border-border bg-card text-foreground hover:bg-surface">Batal</Button>
          <Button type="submit" form={formId} loading={submitting}>Simpan kasbon</Button>
        </div>
      )}
    >
      <form id={formId} noValidate onSubmit={submit} className="flex flex-col gap-4">
        <RupiahField label="Jumlah kasbon" value={amount} error={fieldError} onChange={setAmount} />
        <TextField subtle label="Catatan (boleh kosong)" value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} />
        {submitError ? <FormError message={submitError} /> : null}
      </form>
    </PreviewDrawer>
  );
}
