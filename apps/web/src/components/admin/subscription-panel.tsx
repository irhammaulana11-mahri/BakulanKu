'use client';

import { INVOICE_STATUSES, PLANS, PLAN_LABELS, formatRupiah, type Plan } from '@bakulanku/shared';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { isAccessLost } from '@/app/(admin)/admin/access';
import { formatTime } from '@/app/(admin)/admin/labels';
import { ErrorBlock } from '@/components/error-block';
import { FormError } from '@/components/form-error';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { NoticeBadge } from '@/components/ui/notice-badge';
import { IssueInvoiceSheet, SettleInvoiceSheet } from '@/components/admin/billing-sheets';
import { PreviewDrawer } from '@/components/ui/preview-drawer';
import { SearchDropdown } from '@/components/ui/search-dropdown';
import { StatusBlock } from '@/components/ui/status-block';
import { TextField } from '@/components/ui/text-field';
import { api, errorMessage, type ResponseOf } from '@/lib/api';
import {
  CYCLE_LABELS, changeBody, dateInputOf, summaryOfChange, type CurrentPlan, type PlanForm, planNote } from '@/lib/admin/subscription-form';
import { suggestTicket } from '@/lib/admin/billing';

type Data = ResponseOf<'getAdminSubscription'>;

const INVOICE_LABELS: Record<(typeof INVOICE_STATUSES)[number], string> = {
  belum_dibayar: 'Belum dibayar', lunas: 'Lunas', batal: 'Dibatalkan',
};
const dateOnly = new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeZone: 'Asia/Jakarta' });
const day = (isoDate: string) => dateOnly.format(new Date(`${isoDate}T00:00:00+07:00`));

function ChangeForm({ storeId, current, onClose, onSaved, onAccessLost }: {
  storeId: string; current: Data; onClose: () => void; onSaved: (data: Data) => void; onAccessLost: (error: unknown) => void;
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
    try {
      onSaved(await api.request('changeSubscription', { params: { targetStoreId: storeId }, body: changeBody(form, current) }));
      onClose();
    } catch (error) {
      if (isAccessLost(error)) onAccessLost(error);
      else setFormError(errorMessage(error));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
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
      <p className="rounded-xl bg-surface p-3.5 text-sm font-semibold" role="status">{summaryOfChange(form, current as CurrentPlan)}</p>
      <FormError message={formError} />
      <div className="grid grid-cols-2 gap-2.5 pt-1">
        <Button type="button" variant="outline" disabled={saving} onClick={onClose}>Batal</Button>
        <Button type="submit" loading={saving}>Simpan perubahan</Button>
      </div>
    </form>
  );
}

/** W-07d: plan and invoices of one store. An admin issues, settles and cancels invoices by hand, and a plan change is manual; all are audited. */
export function SubscriptionPanel({ storeId, onAccessLost, onChanged }: {
  storeId: string; onAccessLost: (error: unknown) => void; onChanged?: (data: Data) => void;
}) {
  const [data, setData] = useState<Data>();
  const [error, setError] = useState<unknown>();
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [saved, setSaved] = useState(false);
  const [issuing, setIssuing] = useState(false);
  const [settling, setSettling] = useState<{ invoice: Data['invoices'][number]; mode: 'pay' | 'cancel' }>();
  const [note, setNote] = useState<string>();
  const latest = useRef(0);
  const afterInvoice = (message: string) => (next: Data) => { setData(next); setSaved(false); setNote(message); onChanged?.(next); };

  const load = useCallback(async () => {
    const ticket = ++latest.current;
    setLoading(true);
    try {
      const next = await api.request('getAdminSubscription', { params: { targetStoreId: storeId } });
      if (ticket === latest.current) { setData(next); setError(undefined); }
    } catch (failure) {
      if (ticket !== latest.current) return;
      if (isAccessLost(failure)) onAccessLost(failure);
      else setError(failure);
    } finally {
      if (ticket === latest.current) setLoading(false);
    }
  }, [storeId, onAccessLost]);
  useEffect(() => void load(), [load]);

  return (
    <section aria-labelledby="subscription" className="mt-6 flex flex-col gap-4">
      <h2 id="subscription" className="text-xl font-extrabold">Paket dan tagihan</h2>
      {!data && error !== undefined && <ErrorBlock error={error} onRetry={load} retrying={loading} />}
      {!data && error === undefined && <StatusBlock kind="loading" title="Memuat paket…" />}
      {data && (
        <>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2">
            <div className="contents"><dt className="text-sm font-semibold text-muted-foreground">Paket dibayar</dt>
              <dd className="font-semibold">{PLAN_LABELS[data.plan]} ({CYCLE_LABELS[data.cycle]})</dd></div>
            <div className="contents"><dt className="text-sm font-semibold text-muted-foreground">Paket berlaku sekarang</dt>
              <dd className="font-semibold">{PLAN_LABELS[data.effectivePlan]}{planNote(data.plan, data.effectivePlan)}</dd></div>
            <div className="contents"><dt className="text-sm font-semibold text-muted-foreground">Masa coba sampai</dt>
              <dd className="font-semibold">{data.trialEndsAt ? formatTime(data.trialEndsAt) : '-'}</dd></div>
            <div className="contents"><dt className="text-sm font-semibold text-muted-foreground">Berlaku sampai</dt>
              <dd className="font-semibold">{data.periodEndsAt ? formatTime(data.periodEndsAt) : 'Tanpa batas'}</dd></div>
          </dl>
          <NoticeBadge message={saved ? 'Paket toko sudah diubah dan tercatat di audit.' : undefined} onDismiss={() => setSaved(false)} />
          <NoticeBadge message={note} onDismiss={() => setNote(undefined)} />
          <Button variant="outline" onClick={() => { setSaved(false); setNote(undefined); setEditing(true); }}>Ubah paket</Button>
          <p className="text-sm text-muted-foreground">
            Pembayaran langganan tidak bisa dilakukan lewat aplikasi. Pemilik toko transfer ke rekening platform, lalu Anda menandai tagihan lunas setelah uangnya masuk.
          </p>
          <h3 className="text-lg font-bold">Tagihan</h3>
          <Button variant="outline" onClick={() => { setNote(undefined); setIssuing(true); }}>Terbitkan tagihan</Button>
          {data.invoices.length === 0 ? <p>Belum ada tagihan untuk toko ini.</p> : (
            <ul className="flex flex-col gap-2">
              {data.invoices.map((invoice) => (
                <li key={invoice.id} className="rounded-xl border border-border bg-card p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold tabular-nums">{formatRupiah(invoice.amount)}</span>
                    <Badge tone={invoice.status === 'lunas' ? 'success' : invoice.status === 'batal' ? 'neutral' : 'warning'}>{INVOICE_LABELS[invoice.status]}</Badge>
                  </div>
                  <p className="text-sm text-muted-foreground">
                    Paket {PLAN_LABELS[invoice.plan]}{invoice.cycle ? ` (${CYCLE_LABELS[invoice.cycle]})` : ''}, {day(invoice.periodStart)} sampai {day(invoice.periodEnd)}. Jatuh tempo {day(invoice.dueDate)}
                    {invoice.paidAt ? `, dibayar ${formatTime(invoice.paidAt)}` : ''}.
                    {invoice.reference ? ` Catatan transfer: ${invoice.reference}.` : ''}
                  </p>
                  {invoice.status === 'belum_dibayar' && (
                    <div className="mt-2 flex flex-wrap gap-2">
                      <Button size="default" onClick={() => { setNote(undefined); setSettling({ invoice, mode: 'pay' }); }}>Tandai lunas</Button>
                      <Button size="default" variant="outline" onClick={() => { setNote(undefined); setSettling({ invoice, mode: 'cancel' }); }}>Batalkan</Button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
          {error !== undefined && <ErrorBlock error={error} onRetry={load} retrying={loading} />}
          <IssueInvoiceSheet storeId={storeId} open={issuing} onClose={() => setIssuing(false)} onAccessLost={onAccessLost}
            onDone={afterInvoice('Tagihan diterbitkan dan tercatat di audit.')} />
          <SettleInvoiceSheet storeId={storeId} invoice={settling?.invoice} mode={settling?.mode ?? 'pay'} onClose={() => setSettling(undefined)} onAccessLost={onAccessLost}
            onDone={afterInvoice(settling?.mode === 'cancel' ? 'Tagihan dibatalkan dan tercatat di audit.' : 'Tagihan ditandai lunas. Paket toko ikut diperbarui.')} />
          <PreviewDrawer
            open={editing}
            onOpenChange={(next) => !next && setEditing(false)}
            title="Ubah paket toko"
            subtitle="Perubahan dicatat di catatan audit bersama nomor tiket dan alasan."
          >
            {editing && (
              <ChangeForm storeId={storeId} current={data} onClose={() => setEditing(false)} onAccessLost={onAccessLost}
                onSaved={(next) => { setData(next); setSaved(true); onChanged?.(next); }} />
            )}
          </PreviewDrawer>
        </>
      )}
    </section>
  );
}
