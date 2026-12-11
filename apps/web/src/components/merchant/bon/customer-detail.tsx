'use client';

import { formatRupiah } from '@bakulanku/shared';
import { Bell, Phone, Plus, RotateCcw, Wallet } from 'lucide-react';
import { useState } from 'react';
import { ErrorBlock } from '@/components/error-block';
import { ReasonSheet } from '@/components/merchant/cash/reason-sheet';
import { useMerchantStore } from '@/components/merchant/merchant-store';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { PreviewDrawer } from '@/components/ui/preview-drawer';
import { StatusBlock } from '@/components/ui/status-block';
import { ApiError, api } from '@/lib/api';
import { roomLeft, type CreditEntry } from '@/lib/merchant/bon';
import { useLoad } from '@/lib/use-load';
import { AmountSheet } from './amount-sheet';

const whenOf = (iso: string) => new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));

interface Props { customerId: string; onClose: () => void; onChanged: () => void }

/** One customer: what they owe, the history, and (with the right permission) giving bon, taking payment and cancelling a wrong entry. */
export function CustomerDetail({ customerId, onClose, onChanged }: Props) {
  const { store } = useMerchantStore();
  const canManage = store.permissions.includes('bon.kelola');
  const canCancel = store.permissions.includes('kas.koreksi');
  const params = { storeId: store.storeId, customerId };
  const customer = useLoad((signal) => api.request('getCustomer', { params, signal }), `${store.storeId}:${customerId}`);
  const entries = useLoad((signal) => api.request('listCreditEntries', { params, query: { limit: 50 }, signal }), `${store.storeId}:${customerId}:e`);
  const [mode, setMode] = useState<'debt' | 'payment' | null>(null);
  const [cancelling, setCancelling] = useState<CreditEntry | null>(null);
  const [toggling, setToggling] = useState(false);
  const [toggleError, setToggleError] = useState<unknown>(null);
  const data = customer.data;

  const reload = () => { customer.reload(); entries.reload(); onChanged(); };
  const cancelled = new Set((entries.data?.items ?? []).filter((e) => e.reversesId).map((e) => e.reversesId));

  async function toggleReminders() {
    if (!data || toggling) return;
    setToggling(true);
    setToggleError(null);
    try {
      await api.request('changeCustomer', { params, body: { remindersOn: !data.remindersOn } });
      reload();
    } catch (error) {
      setToggleError(error);
    } finally {
      setToggling(false);
    }
  }

  const limitPct = data?.creditLimit && data.creditLimit > 0
    ? Math.min(100, Math.round((data.balance / data.creditLimit) * 100))
    : 0;

  return (
    <PreviewDrawer
      open
      onOpenChange={(open) => !open && onClose()}
      title={data?.name ?? 'Detail Pelanggan'}
      subtitle={data ? (data.phone ? `WhatsApp ${data.phone}` : 'Nomor WhatsApp belum diisi') : 'Memuat…'}
      footer={(
        <Button type="button" variant="outline" className="w-full sm:w-auto" onClick={onClose}>
          Tutup
        </Button>
      )}
    >
      {customer.error ? <ErrorBlock error={customer.error} onRetry={customer.reload} retrying={customer.loading} /> : null}
      {customer.loading && !data ? <StatusBlock kind="loading" title="Memuat data pelanggan…" /> : null}
      {data ? (
        <div className="flex flex-col gap-4">
          {!data.isActive ? <Badge tone="neutral">Pelanggan nonaktif</Badge> : null}

          {/* Balance Summary Card */}
          <div className="rounded-2xl border bg-surface p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Sisa bon</p>
                <p className={data.balance > 0 ? 'mt-0.5 text-2xl font-extrabold tabular-nums text-primary-strong' : 'mt-0.5 text-2xl font-extrabold tabular-nums text-success-strong'}>
                  {formatRupiah(data.balance)}
                </p>
              </div>
              <Badge tone={data.balance > 0 ? 'warning' : 'success'}>
                {data.balance > 0 ? 'Belum lunas' : 'Lunas'}
              </Badge>
            </div>
            {data.creditLimit !== null ? (
              <div className="mt-3 space-y-1.5">
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>Batas bon: {formatRupiah(data.creditLimit)}</span>
                  <span className="font-semibold tabular-nums">{limitPct}% terpakai</span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-card" aria-hidden>
                  <div
                    className={limitPct >= 90 ? 'h-full rounded-full bg-primary-strong' : 'h-full rounded-full bg-primary'}
                    style={{ width: `${Math.max(limitPct > 0 ? 4 : 0, limitPct)}%` }}
                  />
                </div>
              </div>
            ) : null}
          </div>

          {canManage ? (
            <div className="grid grid-cols-2 gap-2.5">
              <Button type="button" variant="outline" disabled={!data.isActive} onClick={() => setMode('debt')} className="gap-1.5">
                <Plus aria-hidden className="size-4" />
                Catat bon
              </Button>
              <Button type="button" disabled={data.balance <= 0} onClick={() => setMode('payment')} className="gap-1.5">
                <Wallet aria-hidden className="size-4" />
                Terima bayar
              </Button>
            </div>
          ) : null}

          {canManage && data.phone ? (
            <div className="flex items-center justify-between gap-3 rounded-xl border bg-card p-3.5">
              <div className="flex items-start gap-2.5">
                <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-surface text-primary-strong">
                  <Bell aria-hidden className="size-4" />
                </span>
                <div className="text-xs leading-relaxed">
                  <p className="font-bold text-foreground">Pengingat WhatsApp</p>
                  <p className="text-muted-foreground">
                    {data.remindersOn ? 'Aktif: maksimal 3x tiap 3 hari, berhenti saat lunas.' : 'Dimatikan untuk pelanggan ini.'}
                  </p>
                </div>
              </div>
              <Button
                type="button"
                variant="outline"
                loading={toggling}
                aria-label={data.remindersOn ? 'Matikan pengingat WhatsApp' : 'Nyalakan pengingat WhatsApp'}
                onClick={toggleReminders}
              >
                {data.remindersOn ? 'Matikan' : 'Nyalakan'}
              </Button>
            </div>
          ) : canManage && !data.phone ? (
            <div className="flex items-center gap-2.5 rounded-xl border border-border/70 bg-surface px-3.5 py-2.5 text-xs text-muted-foreground">
              <Phone aria-hidden className="size-4 shrink-0" />
              <span>Tambahkan nomor WhatsApp jika ingin mengirim pengingat otomatis.</span>
            </div>
          ) : null}

          {toggleError ? <ErrorBlock error={toggleError} onRetry={toggleReminders} retrying={toggling} /> : null}

          {/* Ledger History */}
          <div className="space-y-2.5">
            <h3 className="text-sm font-extrabold">Riwayat Transaksi Bon</h3>
            {entries.error ? <ErrorBlock error={entries.error} onRetry={entries.reload} retrying={entries.loading} /> : null}
            {entries.data && entries.data.items.length === 0 ? (
              <StatusBlock kind="empty" title="Belum ada catatan bon" description="Catat bon atau pembayaran pelanggan di sini." />
            ) : null}
            {entries.data && entries.data.items.length > 0 ? (
              <div className="overflow-hidden rounded-xl border bg-card">
                <ul className="divide-y">
                  {entries.data.items.map((entry) => {
                    const isReversed = cancelled.has(entry.id);
                    const isReversal = Boolean(entry.reversesId);
                    const isDebt = entry.kind === 'utang';
                    return (
                      <li key={entry.id} className="flex items-start justify-between gap-3 px-4 py-3">
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge tone={isReversal || isReversed ? 'neutral' : isDebt ? 'warning' : 'success'}>
                              {isReversal ? 'Pembatalan' : isDebt ? 'Bon' : 'Bayar'}
                            </Badge>
                            {isReversed ? <span className="text-xs font-semibold text-muted-foreground">(dibatalkan)</span> : null}
                          </div>
                          <p className="text-xs text-muted-foreground">
                            {whenOf(entry.createdAt)}
                            {entry.orderNumber ? ` · Pesanan ${entry.orderNumber}` : ''}
                          </p>
                          {entry.note ? <p className="text-xs text-foreground">{entry.note}</p> : null}
                        </div>
                        <div className="shrink-0 text-right">
                          <p className={isDebt ? 'text-sm font-extrabold tabular-nums text-primary-strong' : 'text-sm font-extrabold tabular-nums text-success-strong'}>
                            {isDebt ? '+' : '−'}{formatRupiah(entry.amount)}
                          </p>
                          {canCancel && !isReversal && !isReversed ? (
                            <Button
                              type="button"
                              variant="ghost"
                              aria-label={`Batalkan ${isDebt ? 'bon' : 'pembayaran'} ${formatRupiah(entry.amount)}`}
                              onClick={() => setCancelling(entry)}
                              className="mt-1 gap-1 px-2.5 text-xs text-muted-foreground hover:text-destructive"
                            >
                              <RotateCcw aria-hidden className="size-3" />
                              Batalkan
                            </Button>
                          ) : null}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ) : null}
          </div>

          <AmountSheet
            open={mode === 'debt'}
            onOpenChange={(open) => !open && setMode(null)}
            title="Catat bon"
            description="Barang dibawa sekarang, dibayar nanti. Belum ada uang masuk di buku kas."
            submitLabel="Simpan bon"
            max={roomLeft(data)}
            overMessage="Melewati batas bon pelanggan."
            onSubmit={async (amount, note, key) => {
              await api.request('addDebt', { params, body: { amount, ...(note ? { note } : {}) }, idempotencyKey: key });
              reload();
            }}
          />
          <AmountSheet
            open={mode === 'payment'}
            onOpenChange={(open) => !open && setMode(null)}
            title="Terima bayar"
            description="Boleh dicicil. Uang masuk otomatis tercatat di buku kas."
            submitLabel="Simpan pembayaran"
            max={data.balance}
            initialAmount={data.balance}
            overMessage="Lebih besar dari sisa bon."
            onSubmit={async (amount, note, key) => {
              await api.request('addPayment', { params, body: { amount, ...(note ? { note } : {}) }, idempotencyKey: key });
              reload();
            }}
          />
          <ReasonSheet
            open={cancelling !== null}
            onOpenChange={(open) => !open && setCancelling(null)}
            title="Batalkan catatan ini?"
            description={cancelling?.kind === 'bayar' ? 'Uang masuknya di buku kas ikut dibalik dan sisa bon naik lagi.' : 'Sisa bon berkurang. Tidak bisa bila bon ini sebagian sudah dibayar.'}
            label="Alasan pembatalan"
            placeholder="Contoh: Salah ketik jumlah"
            submitLabel="Ya, batalkan"
            onSubmitReason={async (reason) => {
              if (!cancelling) return;
              try {
                await api.request('reverseCreditEntry', { params: { ...params, entryId: cancelling.id }, body: { reason } });
                reload();
              } catch (error) {
                if (error instanceof ApiError && error.status === 409) reload();
                throw error;
              }
            }}
          />
        </div>
      ) : null}
    </PreviewDrawer>
  );
}
