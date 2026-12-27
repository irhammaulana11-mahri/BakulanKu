import { PLANS, PLAN_LABELS, type Plan } from '@bakulanku/shared';
import { useState, type FormEvent } from 'react';
import { isAccessLost } from '@/app/(admin)/admin/access';
import { FormError } from '@/components/form-error';
import { SearchDropdown } from '@/components/ui/search-dropdown';
import { TextField } from '@/components/ui/text-field';
import { suggestTicket } from '@/lib/admin/billing';
import {
  CYCLE_LABELS, changeBody, dateInputOf, summaryOfChange, type CurrentPlan, type PlanForm,
} from '@/lib/admin/subscription-form';
import { api, errorMessage, type ResponseOf } from '@/lib/api';

type Data = ResponseOf<'getAdminSubscription'>;

export function ChangeForm({ storeId, current, onClose, onSaved, onAccessLost, onBusyChange }: {
  storeId: string; current: Data; onClose: () => void; onSaved: (data: Data) => void;
  onAccessLost: (error: unknown) => void; onBusyChange: (busy: boolean) => void;
}) {
  // Made when the sheet opens, from what the store has now; it is not rebuilt while the admin types.
  const [form, setForm] = useState<PlanForm>(() => ({
    plan: current.plan, cycle: current.cycle, trialDate: dateInputOf(current.trialEndsAt), periodDate: dateInputOf(current.periodEndsAt),
    ticket: suggestTicket(), reason: '',
  }));
  const [errors, setErrors] = useState<{ ticket?: string; reason?: string }>({});
  const [formError, setFormError] = useState<string>();
  const [saving, setSaving] = useState(false);
  const set = (patch: Partial<PlanForm>) => setForm((f) => ({ ...f, ...patch }));
  const paid = form.plan !== 'pemula';

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    setFormError(undefined);
    const next = {
      ticket: form.ticket.trim() ? undefined : 'Isi nomor tiket',
      reason: form.reason.trim().length >= 5 ? undefined : 'Tulis alasan, minimal 5 huruf',
    };
    setErrors(next);
    if (next.ticket || next.reason) return;
    setSaving(true);
    onBusyChange(true);
    try {
      onSaved(await api.request('changeSubscription', { params: { targetStoreId: storeId }, body: changeBody(form, current) }));
      onClose();
    } catch (error) {
      if (isAccessLost(error)) onAccessLost(error);
      else setFormError(errorMessage(error));
    } finally {
      setSaving(false);
      onBusyChange(false);
    }
  }

  return (
    <form id="change-subscription-form" onSubmit={submit} noValidate className="flex flex-col gap-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <SearchDropdown
          label="Paket"
          value={form.plan}
          disabled={saving}
          onChange={(val) => set({ plan: val as Plan })}
          options={PLANS.map((plan) => ({ value: plan, label: PLAN_LABELS[plan] }))}
          searchPlaceholder="Cari paket…"
        />
        <SearchDropdown
          label="Siklus tagihan"
          value={form.cycle}
          disabled={saving}
          onChange={(val) => set({ cycle: val as PlanForm['cycle'] })}
          options={(Object.keys(CYCLE_LABELS) as PlanForm['cycle'][]).map((cycle) => ({ value: cycle, label: CYCLE_LABELS[cycle] }))}
          searchPlaceholder="Cari siklus…"
        />
      </div>
      {paid ? (
        <TextField subtle label="Berlaku sampai tanggal" type="date" value={form.periodDate} disabled={saving} optional
          hint="Tanggal terakhir paket berlaku (WIB). Kosongkan bila tanpa batas." onChange={(event) => set({ periodDate: event.target.value })} />
      ) : (
        <TextField subtle label="Masa coba sampai tanggal" type="date" value={form.trialDate} disabled={saving} optional
          hint="Selama masa coba, toko Pemula memakai fitur paket Pedagang." onChange={(event) => set({ trialDate: event.target.value })} />
      )}
      <TextField subtle label="Nomor tiket" value={form.ticket} error={errors.ticket} disabled={saving} autoComplete="off" maxLength={60}
        onChange={(event) => set({ ticket: event.target.value })} />
      <TextField subtle label="Alasan" value={form.reason} error={errors.reason} disabled={saving} autoComplete="off" maxLength={300}
        hint="Pemilik toko bisa membaca alasan ini di catatan audit mereka. Jangan tulis catatan internal atau data orang lain."
        onChange={(event) => set({ reason: event.target.value })} />
      <p className="rounded-xl border border-border/70 bg-surface p-3.5 text-sm font-semibold" role="status">{summaryOfChange(form, current as CurrentPlan)}</p>
      <FormError message={formError} />
    </form>
  );
}
