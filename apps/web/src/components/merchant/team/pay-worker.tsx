'use client';

import { formatRupiah, type apiSchema } from '@bakulanku/shared';
import { Plus, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { z } from 'zod';
import { ErrorBlock } from '@/components/error-block';
import { FormError } from '@/components/form-error';
import { useMerchantStore } from '@/components/merchant/merchant-store';
import { ReasonSheet } from '@/components/merchant/cash/reason-sheet';
import { Button } from '@/components/ui/button';
import { RupiahField, SelectField } from '@/components/ui/form-controls';
import { NoticeBadge } from '@/components/ui/notice-badge';
import { TextField } from '@/components/ui/text-field';
import { Badge } from '@/components/ui/badge';
import { api, errorMessage, newIdempotencyKey } from '@/lib/api';
import { defaultPeriod, describeRule, LINE_KIND_LABEL, periodLabel, shiftPeriod, type Period } from '@/lib/payroll';
import { useLoad } from '@/lib/use-load';
import { AdvanceSheet } from './advance-sheet';
import { PayRuleForm } from './pay-rule-form';
import { SlipCard } from './slip-card';

type Line = z.infer<typeof apiSchema.payLine>;
const LINE_KINDS: Line['kind'][] = ['bonus', 'lembur', 'potongan'];

/** One worker's pay: the rule, the advances, the slip of a period to check and pay, and the slips already written. */
export function PayWorker({ worker, today, writable }: { worker: { id: string; name: string }; today: string; writable: boolean }) {
  const { store } = useMerchantStore();
  const canCancel = store.permissions.includes('kas.koreksi') && writable;
  const params = { storeId: store.storeId };
  const rule = useLoad((signal) => api.request('getPayRule', { params: { ...params, workerId: worker.id }, signal }), worker.id);
  const advances = useLoad((signal) => api.request('listAdvances', { params: { ...params, workerId: worker.id }, signal }), worker.id);
  const history = useLoad((signal) => api.request('listPayslips', { params, query: { workerId: worker.id }, signal }), worker.id);

  const current = rule.data?.current ?? null;
  const kind = current?.kind ?? null;
  const [period, setPeriod] = useState<Period | null>(null);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  useEffect(() => { setPeriod(kind ? defaultPeriod(kind, today) : null); }, [kind, today]);
  useEffect(() => { if (period) { setFrom(period.from); setTo(period.to); } }, [period]);

  const [lines, setLines] = useState<Line[]>([]);
  const [instalment, setInstalment] = useState<number | null>(null);
  useEffect(() => { setLines([]); setInstalment(null); }, [worker.id, period?.from, period?.to]);

  const body = period ? { workerId: worker.id, from: period.from, to: period.to, lines, advanceDeduction: instalment ?? 0 } : null;
  const preview = useLoad(
    (signal) => api.request('previewPayslip', { params, body: body!, signal }),
    body ? JSON.stringify(body) : null,
  );

  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState<{ kind: Line['kind']; label: string; amount: number | null }>({ kind: 'bonus', label: '', amount: null });
  const [draftError, setDraftError] = useState('');
  const addLine = () => {
    if (!draft.label.trim()) { setDraftError('Isi keterangan.'); return; }
    if (!draft.amount || draft.amount <= 0) { setDraftError('Isi jumlah.'); return; }
    setLines((prev) => [...prev, { kind: draft.kind, label: draft.label.trim(), amount: draft.amount! }]);
    setDraft({ kind: 'bonus', label: '', amount: null }); setDraftError(''); setAdding(false);
  };

  const [confirming, setConfirming] = useState(false);
  const [paying, setPaying] = useState(false);
  const [payError, setPayError] = useState('');
  const [notice, setNotice] = useState('');
  const payKey = useRef('');
  const [ruleOpen, setRuleOpen] = useState(false);
  const [advanceOpen, setAdvanceOpen] = useState(false);
  const [cancelling, setCancelling] = useState<z.infer<typeof apiSchema.payslip> | null>(null);
  useEffect(() => { setConfirming(false); setPayError(''); }, [worker.id, period?.from, period?.to, lines, instalment]);

  const paidAlready = !!period && (history.data?.items ?? []).some((item) => item.status === 'dibayar' && item.from === period.from && item.to === period.to);
  const balance = preview.data?.advanceBalance ?? advances.data?.totalBalance ?? 0;

  async function pay() {
    if (!body) return;
    setPaying(true); setPayError('');
    try {
      await api.request('payPayslip', { params, body, idempotencyKey: payKey.current });
      setConfirming(false); setNotice('Gaji tercatat sudah dibayar.');
      history.reload(); advances.reload(); preview.reload();
    } catch (error) {
      setPayError(errorMessage(error));
    } finally {
      setPaying(false);
    }
  }

  const gap = 'flex flex-col gap-3 rounded-2xl border bg-card p-4 shadow-card';
  const ghost = 'border border-border bg-card text-foreground hover:bg-surface';
  return (
    <div className="flex flex-col gap-4">
      <NoticeBadge message={notice} onDismiss={() => setNotice('')} />
      <section aria-label="Aturan gaji" className={gap}>
        <p className="text-sm font-semibold text-muted-foreground">Aturan gaji</p>
        {rule.error ? <ErrorBlock error={rule.error} onRetry={rule.reload} retrying={rule.loading} /> : null}
        {!rule.error && !rule.data ? <p className="text-sm text-muted-foreground" role="status">Memuat…</p> : null}
        {rule.data ? <p className="text-base font-extrabold">{current ? describeRule(current) : 'Belum diatur'}</p> : null}
        {current ? <p className="text-xs text-muted-foreground">Berlaku sejak {current.effectiveFrom}. Izin {current.paidLeave ? '' : 'tidak '}dibayar, sakit {current.paidSick ? '' : 'tidak '}dibayar.</p> : null}
        {writable && rule.data ? <Button type="button" variant="ghost" onClick={() => setRuleOpen(true)} className={ghost}>Atur gaji</Button> : null}
      </section>

      <section aria-label="Kasbon" className={gap}>
        <p className="text-sm font-semibold text-muted-foreground">Kasbon</p>
        <p className="text-base font-extrabold">Sisa kasbon {formatRupiah(advances.data?.totalBalance ?? 0)}</p>
        {writable ? <Button type="button" variant="ghost" onClick={() => setAdvanceOpen(true)} className={ghost}>Beri kasbon</Button> : null}
      </section>

      {current && period ? (
        <section aria-label="Periode gaji" className="flex flex-col gap-3">
          {kind === 'bulanan' || kind === 'mingguan' ? (
            <div className="flex items-center justify-between gap-2">
              <Button type="button" variant="ghost" size="icon" aria-label="Periode sebelumnya" onClick={() => setPeriod(shiftPeriod(kind, period, -1))} className={ghost}>‹</Button>
              <p className="text-center text-base font-extrabold">{periodLabel(kind, period)}</p>
              <Button type="button" variant="ghost" size="icon" aria-label="Periode berikutnya" onClick={() => setPeriod(shiftPeriod(kind, period, 1))} className={ghost}>›</Button>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <TextField subtle label="Dari tanggal" type="date" value={from} onChange={(e) => { setFrom(e.target.value); if (e.target.value && to) setPeriod({ from: e.target.value, to }); }} />
              <TextField subtle label="Sampai tanggal" type="date" value={to} onChange={(e) => { setTo(e.target.value); if (from && e.target.value) setPeriod({ from, to: e.target.value }); }} />
            </div>
          )}

          {preview.error ? <ErrorBlock error={preview.error} onRetry={preview.reload} retrying={preview.loading} /> : null}
          {!preview.error && !preview.data ? <p className="text-sm text-muted-foreground" role="status">Menghitung slip…</p> : null}
          {preview.data ? <SlipCard slip={preview.data} /> : null}

          {writable && !paidAlready ? (
            <>
              {lines.length > 0 ? (
                <ul className="flex flex-col gap-2">
                  {lines.map((line, index) => (
                    <li key={`${line.label}-${index}`} className="flex items-center justify-between gap-2 rounded-xl border bg-surface/60 px-3 text-sm">
                      <span className="min-w-0 truncate py-2">{LINE_KIND_LABEL[line.kind]}: {line.label} · {formatRupiah(line.amount)}</span>
                      <Button type="button" variant="ghost" size="icon" aria-label={`Hapus baris ${line.label}`} onClick={() => setLines((prev) => prev.filter((_, i) => i !== index))}><X aria-hidden className="size-4" /></Button>
                    </li>
                  ))}
                </ul>
              ) : null}
              {adding ? (
                <div className={gap}>
                  <SelectField label="Jenis baris" value={draft.kind} onChange={(value) => setDraft((prev) => ({ ...prev, kind: value as Line['kind'] }))}
                    options={LINE_KINDS.map((option) => ({ value: option, label: LINE_KIND_LABEL[option] }))} />
                  <TextField subtle label="Keterangan" maxLength={60} value={draft.label} onChange={(e) => setDraft((prev) => ({ ...prev, label: e.target.value }))} />
                  <RupiahField label="Jumlah baris" value={draft.amount} onChange={(value) => setDraft((prev) => ({ ...prev, amount: value }))} />
                  {draftError ? <FormError message={draftError} /> : null}
                  <div className="grid grid-cols-2 gap-2.5">
                    <Button type="button" variant="ghost" onClick={() => { setAdding(false); setDraftError(''); }} className={ghost}>Batal</Button>
                    <Button type="button" onClick={addLine}>Masukkan baris</Button>
                  </div>
                </div>
              ) : (
                <Button type="button" variant="ghost" onClick={() => setAdding(true)} className={`gap-2 ${ghost}`}><Plus aria-hidden className="size-4" />Tambah baris</Button>
              )}
              {balance > 0 ? (
                <RupiahField label="Cicilan kasbon" hint={`Paling banyak ${formatRupiah(balance)}. Boleh kosong.`} value={instalment}
                  onChange={(value) => setInstalment(value === null ? null : Math.min(value, balance))} />
              ) : null}
              {payError ? <FormError message={payError} /> : null}
              {confirming && preview.data ? (
                <div className={gap}>
                  <p className="text-base font-extrabold">Bayar {formatRupiah(preview.data.total)} kepada {worker.name}?</p>
                  <p className="text-sm text-muted-foreground">Angka slip dibekukan dan tercatat sebagai pengeluaran gaji di buku kas.</p>
                  <div className="grid grid-cols-2 gap-2.5">
                    <Button type="button" variant="ghost" disabled={paying} onClick={() => setConfirming(false)} className={ghost}>Batal</Button>
                    <Button type="button" loading={paying} onClick={pay}>Ya, bayar gaji</Button>
                  </div>
                </div>
              ) : (
                <Button type="button" disabled={!preview.data || preview.loading} onClick={() => { payKey.current = newIdempotencyKey(); setConfirming(true); }}>Bayar gaji</Button>
              )}
            </>
          ) : null}
          {paidAlready ? <Badge tone="success" className="self-start">Sudah dibayar</Badge> : null}
        </section>
      ) : null}

      <section aria-label="Riwayat slip" className="flex flex-col gap-3">
        <h2 className="text-base font-extrabold">Slip yang sudah ada</h2>
        {history.error ? <ErrorBlock error={history.error} onRetry={history.reload} retrying={history.loading} /> : null}
        {history.data && history.data.items.length === 0 ? <p className="rounded-2xl border bg-card p-4 text-sm text-muted-foreground">Belum ada slip yang dibayar.</p> : null}
        <ul className="flex flex-col gap-3">
          {(history.data?.items ?? []).map((item) => {
            const label = periodLabel(item.kind, { from: item.from, to: item.to });
            return (
              <li key={item.id} className="flex items-center justify-between gap-3 rounded-2xl border bg-card p-4 shadow-card">
                <div className="min-w-0">
                  <p className="truncate text-base font-extrabold">{label}</p>
                  <p className="text-sm tabular-nums text-muted-foreground">{formatRupiah(item.total)}</p>
                  <Badge tone={item.status === 'dibayar' ? 'success' : 'warning'} className="mt-1">{item.status === 'dibayar' ? 'Sudah dibayar' : 'Dibatalkan'}</Badge>
                </div>
                {canCancel && item.status === 'dibayar' ? (
                  <Button type="button" variant="ghost" aria-label={`Batalkan slip ${label}`} onClick={() => setCancelling(item)} className={ghost}>Batalkan</Button>
                ) : null}
              </li>
            );
          })}
        </ul>
      </section>

      <PayRuleForm open={ruleOpen} onOpenChange={setRuleOpen} storeId={store.storeId} workerId={worker.id} workerName={worker.name} current={current}
        onSaved={(state) => { rule.setData(state); setNotice('Aturan gaji tersimpan.'); }} />
      <AdvanceSheet open={advanceOpen} onOpenChange={setAdvanceOpen} storeId={store.storeId} workerId={worker.id} workerName={worker.name}
        onSaved={() => { advances.reload(); preview.reload(); setNotice('Kasbon tercatat.'); }} />
      <ReasonSheet
        open={cancelling !== null}
        onOpenChange={(next) => !next && setCancelling(null)}
        title="Batalkan slip gaji?"
        description={cancelling ? `${cancelling.name}, ${periodLabel(cancelling.kind, { from: cancelling.from, to: cancelling.to })}, ${formatRupiah(cancelling.total)}. Uang keluarnya dibalik di buku kas dan kasbon yang dipotong kembali.` : ''}
        label="Alasan pembatalan"
        placeholder="Contoh: Salah hitung"
        submitLabel="Ya, batalkan slip"
        onSubmitReason={async (reason) => {
          if (!cancelling?.id) return;
          await api.request('cancelPayslip', { params: { ...params, payslipId: cancelling.id }, body: { reason } });
          setNotice('Slip dibatalkan.');
          history.reload(); advances.reload(); preview.reload();
        }}
      />
    </div>
  );
}
