'use client';

import { PLAN_LABELS } from '@bakulanku/shared';
import { Crown, ReceiptText } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { isAccessLost } from '@/app/(admin)/admin/access';
import { formatTime } from '@/app/(admin)/admin/labels';
import { IssueInvoiceSheet, SettleInvoiceSheet } from '@/components/admin/billing-sheets';
import { ErrorBlock } from '@/components/error-block';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { NoticeBadge } from '@/components/ui/notice-badge';
import { PreviewDrawer } from '@/components/ui/preview-drawer';
import { StatusBlock } from '@/components/ui/status-block';
import { CYCLE_LABELS, planNote } from '@/lib/admin/subscription-form';
import { api, type ResponseOf } from '@/lib/api';
import { ChangeForm } from './subscription-change-form';
import { SubscriptionInvoiceList } from './subscription-invoice-list';

type Data = ResponseOf<'getAdminSubscription'>;

/** W-07d: plan and invoices of one store. An admin issues, settles and cancels invoices by hand, and a plan change is manual; all are audited. */
export function SubscriptionPanel({ storeId, onAccessLost, onChanged }: {
  storeId: string; onAccessLost: (error: unknown) => void; onChanged?: (data: Data) => void;
}) {
  const [data, setData] = useState<Data>();
  const [error, setError] = useState<unknown>();
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [editSaving, setEditSaving] = useState(false);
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

  if (!data && error !== undefined) return <ErrorBlock error={error} onRetry={load} retrying={loading} />;
  if (!data) return <StatusBlock kind="loading" title="Memuat paket…" />;

  return (
    <>
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
        <section aria-labelledby="subscription" className="space-y-4 rounded-2xl border bg-card p-5 shadow-card sm:p-6 lg:col-span-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-3">
            <div className="flex items-center gap-2">
              <Crown aria-hidden className="size-4 text-primary-strong" />
              <h2 id="subscription" className="text-base font-extrabold">Paket Langganan</h2>
            </div>
            <Button
              variant="outline"
              className="w-full whitespace-nowrap border border-border bg-card text-xs text-foreground hover:bg-surface sm:w-auto"
              onClick={() => { setSaved(false); setNote(undefined); setEditing(true); }}
            >
              Ubah paket
            </Button>
          </div>

          <dl className="divide-y text-sm">
            <div className="flex items-center justify-between gap-3 py-2.5 first:pt-0">
              <dt className="text-muted-foreground">Paket dibayar</dt>
              <dd className="text-right font-bold text-foreground">{PLAN_LABELS[data.plan]} ({CYCLE_LABELS[data.cycle]})</dd>
            </div>
            <div className="flex items-center justify-between gap-3 py-2.5">
              <dt className="text-muted-foreground">Paket berlaku sekarang</dt>
              <dd className="text-right font-bold text-foreground">{PLAN_LABELS[data.effectivePlan]}{planNote(data.plan, data.effectivePlan)}</dd>
            </div>
            <div className="flex items-center justify-between gap-3 py-2.5">
              <dt className="text-muted-foreground">Masa coba sampai</dt>
              <dd className="text-right font-semibold tabular-nums">{data.trialEndsAt ? formatTime(data.trialEndsAt) : '-'}</dd>
            </div>
            <div className="flex items-center justify-between gap-3 py-2.5 last:pb-0">
              <dt className="text-muted-foreground">Berlaku sampai</dt>
              <dd className="text-right font-semibold tabular-nums">{data.periodEndsAt ? formatTime(data.periodEndsAt) : 'Tanpa batas'}</dd>
            </div>
          </dl>

          <NoticeBadge message={saved ? 'Paket toko sudah diubah dan tercatat di audit.' : undefined} onDismiss={() => setSaved(false)} />

          <p className="rounded-xl bg-surface p-3.5 text-xs leading-relaxed text-muted-foreground">
            Pembayaran langganan tidak dilakukan otomatis lewat aplikasi. Pemilik toko transfer ke rekening platform, lalu Anda menandai tagihan lunas setelah uangnya masuk.
          </p>
        </section>

        <section aria-labelledby="invoices-heading" className="space-y-4 rounded-2xl border bg-card p-5 shadow-card sm:p-6 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-3">
            <div className="flex items-center gap-2">
              <ReceiptText aria-hidden className="size-4 text-primary-strong" />
              <h3 id="invoices-heading" className="text-base font-extrabold">Tagihan</h3>
              <Badge tone="neutral">{data.invoices.length}</Badge>
            </div>
            <Button
              variant="outline"
              className="w-full whitespace-nowrap border border-border bg-card text-xs text-foreground hover:bg-surface sm:w-auto"
              onClick={() => { setNote(undefined); setIssuing(true); }}
            >
              Terbitkan tagihan
            </Button>
          </div>

          <NoticeBadge message={note} onDismiss={() => setNote(undefined)} />

          {data.invoices.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border bg-surface/50 p-5 text-center text-sm text-muted-foreground">
              Belum ada tagihan untuk toko ini.
            </div>
          ) : (
            <SubscriptionInvoiceList
              invoices={data.invoices}
              onSettle={(invoice, mode) => { setNote(undefined); setSettling({ invoice, mode }); }}
            />
          )}

          {error !== undefined && <ErrorBlock error={error} onRetry={load} retrying={loading} />}
        </section>
      </div>

      <IssueInvoiceSheet storeId={storeId} open={issuing} onClose={() => setIssuing(false)} onAccessLost={onAccessLost}
        onDone={afterInvoice('Tagihan diterbitkan dan tercatat di audit.')} />
      <SettleInvoiceSheet storeId={storeId} invoice={settling?.invoice} mode={settling?.mode ?? 'pay'} onClose={() => setSettling(undefined)} onAccessLost={onAccessLost}
        onDone={afterInvoice(settling?.mode === 'cancel' ? 'Tagihan dibatalkan dan tercatat di audit.' : 'Tagihan ditandai lunas. Paket toko ikut diperbarui.')} />
      <PreviewDrawer
        open={editing}
        onOpenChange={(next) => !next && !editSaving && setEditing(false)}
        title="Ubah paket toko"
        subtitle="Perubahan dicatat di catatan audit bersama nomor tiket dan alasan."
        footer={(
          <div className="grid w-full grid-cols-2 gap-2.5">
            <Button
              type="button"
              variant="outline"
              disabled={editSaving}
              onClick={() => setEditing(false)}
              className="border border-border bg-card text-foreground hover:bg-surface"
            >
              Batal
            </Button>
            <Button type="submit" form="change-subscription-form" loading={editSaving}>
              Simpan perubahan
            </Button>
          </div>
        )}
      >
        {editing && (
          <ChangeForm
            storeId={storeId}
            current={data}
            onClose={() => setEditing(false)}
            onAccessLost={onAccessLost}
            onBusyChange={setEditSaving}
            onSaved={(next) => { setData(next); setSaved(true); onChanged?.(next); }}
          />
        )}
      </PreviewDrawer>
    </>
  );
}
