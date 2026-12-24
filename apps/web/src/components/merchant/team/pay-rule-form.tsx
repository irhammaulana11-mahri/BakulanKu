'use client';

import { useEffect, useId, useState, type FormEvent } from 'react';
import { FormError } from '@/components/form-error';
import { Button } from '@/components/ui/button';
import { RupiahField, SwitchField } from '@/components/ui/form-controls';
import { PreviewDrawer } from '@/components/ui/preview-drawer';
import { TextField } from '@/components/ui/text-field';
import { api, errorMessage, type ResponseOf } from '@/lib/api';
import { PAY_KIND_LABEL, parsePercentBp, percentLabel, type PayKind, type PayRule } from '@/lib/payroll';
import { cn } from '@/lib/utils';

const KINDS: PayKind[] = ['harian', 'mingguan', 'bulanan', 'bagi_hasil'];
const AMOUNT_LABEL: Record<Exclude<PayKind, 'bagi_hasil'>, string> = { harian: 'Gaji per hari', mingguan: 'Gaji per minggu', bulanan: 'Gaji per bulan' };

/** Sets what a worker is paid from today on. An older rule stays in the history. */
export function PayRuleForm({ open, onOpenChange, storeId, workerId, workerName, current, onSaved }: {
  open: boolean; onOpenChange: (open: boolean) => void; storeId: string; workerId: string; workerName: string;
  current: PayRule | null; onSaved: (state: ResponseOf<'setPayRule'>) => void;
}) {
  const formId = useId();
  const [kind, setKind] = useState<PayKind>('bulanan');
  const [amount, setAmount] = useState<number | null>(null);
  const [percent, setPercent] = useState('');
  const [paidLeave, setPaidLeave] = useState(false);
  const [paidSick, setPaidSick] = useState(true);
  const [fieldError, setFieldError] = useState('');
  const [submitError, setSubmitError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setKind(current?.kind ?? 'bulanan');
    setAmount(current?.amount ?? null);
    setPercent(current?.percentBp ? percentLabel(current.percentBp).replace('%', '') : '');
    setPaidLeave(current?.paidLeave ?? false);
    setPaidSick(current?.paidSick ?? true);
    setFieldError(''); setSubmitError('');
  }, [open, current]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    let body: { kind: PayKind; amount?: number; percentBp?: number; paidLeave: boolean; paidSick: boolean };
    if (kind === 'bagi_hasil') {
      const bp = parsePercentBp(percent);
      if (bp === null) { setFieldError('Isi persen antara 0,01 dan 100, contoh 2,5.'); return; }
      body = { kind, percentBp: bp, paidLeave, paidSick };
    } else {
      if (!amount || amount <= 0) { setFieldError('Isi nominal gaji.'); return; }
      body = { kind, amount, paidLeave, paidSick };
    }
    setFieldError(''); setSubmitError(''); setSubmitting(true);
    try {
      onSaved(await api.request('setPayRule', { params: { storeId, workerId }, body }));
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
      title="Atur gaji"
      subtitle={`${workerName}. Berlaku mulai hari ini; aturan lama tetap tersimpan sebagai riwayat.`}
      footer={(
        <div className="grid grid-cols-2 gap-2.5">
          <Button type="button" variant="ghost" disabled={submitting} onClick={() => onOpenChange(false)} className="border border-border bg-card text-foreground hover:bg-surface">Batal</Button>
          <Button type="submit" form={formId} loading={submitting}>Simpan aturan</Button>
        </div>
      )}
    >
      <form id={formId} noValidate onSubmit={submit} className="flex flex-col gap-4">
        <div className="flex flex-wrap gap-2">
          {KINDS.map((option) => (
            <button key={option} type="button" aria-pressed={kind === option} onClick={() => { setKind(option); setFieldError(''); }}
              className={cn('min-h-12 cursor-pointer rounded-xl border px-4 text-sm font-bold focus-visible:outline-2 focus-visible:outline-ring',
                kind === option ? 'border-primary-strong bg-primary text-primary-foreground' : 'border-border bg-surface/60 text-foreground hover:bg-surface')}>
              {PAY_KIND_LABEL[option]}
            </button>
          ))}
        </div>
        {kind === 'bagi_hasil' ? (
          <TextField subtle label="Persen dari omzet" inputMode="decimal" placeholder="Contoh: 2,5" value={percent} error={fieldError}
            hint="Dihitung dari uang masuk penjualan pada periode slip." onChange={(e) => setPercent(e.target.value)} />
        ) : (
          <RupiahField label={AMOUNT_LABEL[kind]} value={amount} error={fieldError} onChange={setAmount} />
        )}
        {kind !== 'harian' && kind !== 'bagi_hasil' ? (
          <p className="text-xs text-muted-foreground">Hari tidak masuk dipotong: gaji dibagi jumlah hari kerja, dikali hari yang tidak dibayar.</p>
        ) : null}
        {kind !== 'bagi_hasil' ? (
          <>
            <SwitchField label="Izin tetap dibayar" description="Hari izin dihitung seperti hari masuk." checked={paidLeave} onChange={setPaidLeave} />
            <SwitchField label="Sakit tetap dibayar" description="Hari sakit dihitung seperti hari masuk." checked={paidSick} onChange={setPaidSick} />
          </>
        ) : null}
        {submitError ? <FormError message={submitError} /> : null}
      </form>
    </PreviewDrawer>
  );
}
