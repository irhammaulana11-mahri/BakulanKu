'use client';

import { formatRupiah } from '@bakulanku/shared';
import { useState } from 'react';
import { ErrorBlock } from '@/components/error-block';
import { useMerchantStore } from '@/components/merchant/merchant-store';
import { ReasonSheet } from '@/components/merchant/cash/reason-sheet';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Sheet } from '@/components/ui/sheet';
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

  return (
    <Sheet open onOpenChange={(open) => !open && onClose()} title={data?.name ?? 'Pelanggan'} description={data ? `Nomor ${data.phone ?? 'belum diisi'}` : 'Memuat…'}>
      {customer.error ? <ErrorBlock error={customer.error} onRetry={customer.reload} retrying={customer.loading} /> : null}
      {data ? (
        <div className="flex flex-col gap-4">
          <div className="rounded-lg border bg-card p-3">
            <p className="text-sm text-muted-foreground">Sisa bon</p>
            <p className="text-2xl font-extrabold">{formatRupiah(data.balance)}</p>
            {data.creditLimit !== null ? <p className="text-sm text-muted-foreground">Batas bon {formatRupiah(data.creditLimit)}</p> : null}
          </div>
          {canManage ? (
            <div className="grid grid-cols-2 gap-2">
              <Button type="button" size="lg" variant="outline" disabled={!data.isActive} onClick={() => setMode('debt')}>Catat bon</Button>
              <Button type="button" size="lg" disabled={data.balance <= 0} onClick={() => setMode('payment')}>Terima bayar</Button>
            </div>
          ) : null}
          {canManage && data.phone ? (
            <div className="flex items-center justify-between gap-3 rounded-lg border bg-card p-3">
              <p className="text-sm"><span className="font-bold">Pengingat WhatsApp</span><br />{data.remindersOn ? 'Menyala: paling banyak 3 kali, jarak 3 hari, berhenti saat lunas.' : 'Dimatikan untuk pelanggan ini.'}</p>
              <Button type="button" variant="outline" loading={toggling} aria-label={data.remindersOn ? 'Matikan pengingat WhatsApp' : 'Nyalakan pengingat WhatsApp'} onClick={toggleReminders}>{data.remindersOn ? 'Matikan' : 'Nyalakan'}</Button>
            </div>
          ) : null}
          {toggleError ? <ErrorBlock error={toggleError} onRetry={toggleReminders} retrying={toggling} /> : null}
          <h3 className="font-bold">Riwayat</h3>
          {entries.error ? <ErrorBlock error={entries.error} onRetry={entries.reload} retrying={entries.loading} /> : null}
          {entries.data && entries.data.items.length === 0 ? <p className="text-sm text-muted-foreground">Belum ada catatan bon.</p> : null}
          <ul className="flex flex-col gap-2">
            {entries.data?.items.map((entry) => (
              <li key={entry.id} className="flex items-start justify-between gap-3 rounded-lg border bg-card p-3">
                <div>
                  <p className="font-bold">
                    {entry.reversesId ? 'Pembatalan' : entry.kind === 'utang' ? 'Bon' : 'Bayar'}
                    {cancelled.has(entry.id) ? ' (dibatalkan)' : ''}
                  </p>
                  <p className="text-sm text-muted-foreground">{whenOf(entry.createdAt)}{entry.orderNumber ? ` · Pesanan ${entry.orderNumber}` : ''}</p>
                  {entry.note ? <p className="text-sm text-muted-foreground">{entry.note}</p> : null}
                </div>
                <div className="text-right">
                  <p className="font-bold">{entry.kind === 'utang' ? '+' : '−'}{formatRupiah(entry.amount)}</p>
                  {canCancel && !entry.reversesId && !cancelled.has(entry.id) ? (
                    <Button type="button" variant="ghost" aria-label={`Batalkan ${entry.kind === 'utang' ? 'bon' : 'pembayaran'} ${formatRupiah(entry.amount)}`} onClick={() => setCancelling(entry)}>Batalkan</Button>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
          {!data.isActive ? <Badge>Dinonaktifkan</Badge> : null}

          <AmountSheet open={mode === 'debt'} onOpenChange={(open) => !open && setMode(null)} title="Catat bon"
            description="Barang dibawa sekarang, dibayar nanti. Belum ada uang masuk di buku kas."
            submitLabel="Simpan bon" max={roomLeft(data)} overMessage="Melewati batas bon pelanggan."
            onSubmit={async (amount, note, key) => { await api.request('addDebt', { params, body: { amount, ...(note ? { note } : {}) }, idempotencyKey: key }); reload(); }} />
          <AmountSheet open={mode === 'payment'} onOpenChange={(open) => !open && setMode(null)} title="Terima bayar"
            description="Boleh dicicil. Uang masuk tercatat di buku kas."
            submitLabel="Simpan pembayaran" max={data.balance} initialAmount={data.balance} overMessage="Lebih besar dari sisa bon."
            onSubmit={async (amount, note, key) => { await api.request('addPayment', { params, body: { amount, ...(note ? { note } : {}) }, idempotencyKey: key }); reload(); }} />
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
    </Sheet>
  );
}
