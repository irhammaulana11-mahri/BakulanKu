'use client';

import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { FormError } from '@/components/form-error';
import { Button } from '@/components/ui/button';
import { SelectField, SwitchField } from '@/components/ui/form-controls';
import { PreviewDrawer } from '@/components/ui/preview-drawer';
import { TextField } from '@/components/ui/text-field';
import { api, errorMessage, type ResponseOf } from '@/lib/api';
import { WEEKDAY_LABEL } from '@/lib/team';
import { cn } from '@/lib/utils';

type Worker = ResponseOf<'listWorkers'>['items'][number];
type Staff = ResponseOf<'listStaff'>['items'][number];
const TASKS = ['Kasir', 'Helper', 'Penimbang', 'Pengantar'];
const WEEK = [1, 2, 3, 4, 5, 6, 7];

interface Form { name: string; task: string; workDays: number[]; userId: string; active: boolean }
const blank = (): Form => ({ name: '', task: 'helper', workDays: [1, 2, 3, 4, 5, 6], userId: '', active: true });
const from = (worker: Worker): Form => ({ name: worker.name, task: worker.task, workDays: worker.workDays, userId: worker.userId ?? '', active: worker.active });

/** Adds a worker, or changes one. Tugas is a label the owner picks or types; only "kasir" matters: it lets the linked account use the Kasir. */
export function WorkerForm({ open, onOpenChange, storeId, worker, staff, linkedUserIds, canActivate, onSaved }: {
  open: boolean; onOpenChange: (open: boolean) => void; storeId: string; worker: Worker | null; staff: Staff[];
  /** Accounts already linked to a worker (the worker's own is not counted). */
  linkedUserIds: string[]; canActivate: boolean; onSaved: (worker: Worker) => void;
}) {
  const formId = useId();
  const [form, setForm] = useState<Form>(blank);
  const [nameError, setNameError] = useState('');
  const [submitError, setSubmitError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const busy = useRef(false);
  useEffect(() => { if (open) { setForm(worker ? from(worker) : blank()); setNameError(''); setSubmitError(''); } }, [open, worker]);

  const accounts = staff.filter((member) => member.userId === worker?.userId || !linkedUserIds.includes(member.userId));
  const toggle = (day: number) => setForm((prev) => ({ ...prev, workDays: prev.workDays.includes(day) ? prev.workDays.filter((d) => d !== day) : [...prev.workDays, day].sort() }));

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (form.name.trim().length < 2) { setNameError('Isi nama pekerja, paling sedikit 2 huruf.'); return; }
    setNameError('');
    if (form.workDays.length === 0) { setSubmitError('Pilih hari kerja.'); return; }
    if (busy.current) return;
    busy.current = true; setSubmitting(true); setSubmitError('');
    try {
      const task = form.task.trim() || 'helper';
      const saved = worker
        ? await api.request('updateWorker', { params: { storeId, workerId: worker.id }, body: {
          name: form.name.trim(), task, workDays: form.workDays, userId: form.userId || null, ...(canActivate || !form.active || !worker.active ? { active: form.active } : {}),
        } })
        : await api.request('addWorker', { params: { storeId }, body: { name: form.name.trim(), task, workDays: form.workDays, ...(form.userId ? { userId: form.userId } : {}) } });
      onSaved(saved);
      onOpenChange(false);
    } catch (error) {
      setSubmitError(errorMessage(error));
    } finally {
      busy.current = false; setSubmitting(false);
    }
  }

  return (
    <PreviewDrawer
      open={open}
      onOpenChange={(next) => !submitting && onOpenChange(next)}
      title={worker ? 'Ubah pekerja' : 'Tambah pekerja'}
      subtitle="Pekerja boleh tanpa akun login. Bila punya akun karyawan, ia bisa absen sendiri dari HP-nya."
      footer={(
        <div className="grid grid-cols-2 gap-2.5">
          <Button type="button" variant="ghost" disabled={submitting} onClick={() => onOpenChange(false)} className="border border-border bg-card text-foreground hover:bg-surface">Batal</Button>
          <Button type="submit" form={formId} loading={submitting}>Simpan pekerja</Button>
        </div>
      )}
    >
      <form id={formId} noValidate onSubmit={submit} className="flex flex-col gap-4">
        <TextField subtle label="Nama pekerja" placeholder="Contoh: Sri Wahyuni" value={form.name} error={nameError} maxLength={80} onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))} />
        <div className="flex flex-col gap-2">
          <TextField subtle label="Tugas" hint="Akun yang dihubungkan ke pekerja hanya bisa memakai Kasir bila tugasnya 'kasir'." placeholder="Contoh: kasir, helper, penimbang" value={form.task} maxLength={40} onChange={(e) => setForm((prev) => ({ ...prev, task: e.target.value }))} />
          <div className="flex flex-wrap gap-2">
            {TASKS.map((task) => (
              <button key={task} type="button" onClick={() => setForm((prev) => ({ ...prev, task: task.toLowerCase() }))}
                className="min-h-12 cursor-pointer rounded-xl border border-border bg-surface/60 px-4 text-sm font-bold hover:bg-surface focus-visible:outline-2 focus-visible:outline-ring">{task}</button>
            ))}
          </div>
        </div>
        <fieldset className="flex flex-col gap-2">
          <legend className="text-base font-semibold">Hari kerja</legend>
          <div className="flex flex-wrap gap-2">
            {WEEK.map((day) => {
              const on = form.workDays.includes(day);
              return (
                <button key={day} type="button" aria-pressed={on} onClick={() => toggle(day)}
                  className={cn('min-h-12 min-w-12 cursor-pointer rounded-xl border px-2 text-sm font-bold focus-visible:outline-2 focus-visible:outline-ring',
                    on ? 'border-primary-strong bg-primary text-primary-foreground' : 'border-border bg-surface/60 text-foreground hover:bg-surface')}>
                  {WEEKDAY_LABEL[day]}
                </button>
              );
            })}
          </div>
        </fieldset>
        {staff.length > 0 ? (
          <SelectField label="Akun karyawan" value={form.userId} onChange={(value) => setForm((prev) => ({ ...prev, userId: value }))}
            hint="Dipilih bila pekerja ini absen sendiri dari HP-nya."
            options={[{ value: '', label: 'Tanpa akun' }, ...accounts.map((member) => ({ value: member.userId, label: member.name }))]} />
        ) : null}
        {worker ? <SwitchField label="Masih bekerja" description="Matikan bila sudah berhenti. Riwayat absensinya tetap ada." checked={form.active} onChange={(value) => setForm((prev) => ({ ...prev, active: value }))} /> : null}
        {submitError ? <FormError message={submitError} /> : null}
      </form>
    </PreviewDrawer>
  );
}
