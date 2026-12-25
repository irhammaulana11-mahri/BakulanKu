'use client';

import { canUse } from '@bakulanku/shared';
import { ArrowRightLeft, Boxes } from 'lucide-react';
import { useEffect, useState } from 'react';
import { ErrorBlock } from '@/components/error-block';
import { FormError } from '@/components/form-error';
import { useMerchantStore } from '@/components/merchant/merchant-store';
import { PageHeader } from '@/components/merchant/page-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { PreviewDrawer } from '@/components/ui/preview-drawer';
import { StatusBlock } from '@/components/ui/status-block';
import { TextAreaField } from '@/components/ui/text-area-field';
import { TextField } from '@/components/ui/text-field';
import { api, errorMessage, type ResponseOf } from '@/lib/api';
import { storePlan } from '@/lib/merchant/access';
import { levelText } from '@/lib/merchant/stock-transfer';
import { useLoad } from '@/lib/use-load';
import { cn } from '@/lib/utils';
import { TransferSheet } from './transfer-sheet';

type Transfer = ResponseOf<'listStockTransfers'>['items'][number];
type Tab = 'stok' | 'transfer';

const when = (iso: string) => new Date(iso).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

function TransferRow({ transfer, onVoid }: { transfer: Transfer; onVoid: (transfer: Transfer) => void }) {
  return (
    <li className="rounded-2xl border bg-card p-4 shadow-xs">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="font-bold">#{transfer.number} · {transfer.fromStoreName} → {transfer.toStoreName}</p>
        <p className="text-sm text-muted-foreground">{when(transfer.createdAt)} · {transfer.createdByName}</p>
      </div>
      <ul className="mt-2 flex flex-col gap-1 text-sm">
        {transfer.items.map((item) => (
          <li key={item.fromProductId} className="flex justify-between gap-3">
            <span className="min-w-0 truncate">{item.name}</span>
            <span className="shrink-0 tabular-nums">{item.quantity} {item.unit}</span>
          </li>
        ))}
      </ul>
      {transfer.note && <p className="mt-2 text-sm">Catatan: {transfer.note}</p>}
      {transfer.status === 'dibatalkan' ? (
        <p className="mt-2 text-sm font-semibold text-destructive">Dibatalkan {transfer.cancelledAt ? when(transfer.cancelledAt) : ''}: {transfer.cancelReason}</p>
      ) : (
        <Button type="button" variant="ghost" onClick={() => onVoid(transfer)} className="mt-3 border border-border bg-card text-foreground hover:bg-surface">Batalkan transfer</Button>
      )}
    </li>
  );
}

function VoidSheet({ transfer, storeId, onClose, onDone }: { transfer: Transfer | null; storeId: string; onClose: () => void; onDone: () => void }) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState<unknown>(null);
  const [missing, setMissing] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => { setReason(''); setError(null); setMissing(false); }, [transfer?.id]);

  async function submit() {
    if (!transfer) return;
    if (reason.trim().length < 3) { setMissing(true); return; }
    setBusy(true);
    setError(null);
    try {
      await api.request('voidStockTransfer', { params: { storeId, transferId: transfer.id }, body: { reason: reason.trim() } });
      onDone();
      onClose();
    } catch (failure) {
      setError(failure);
    } finally {
      setBusy(false);
    }
  }

  return (
    <PreviewDrawer
      open={transfer !== null}
      onOpenChange={(next) => !busy && !next && onClose()}
      title="Batalkan transfer"
      subtitle="Barang kembali ke lapak asal. Bisa hanya bila stok di lapak tujuan masih cukup."
      footer={(
        <div className="grid grid-cols-2 gap-2.5">
          <Button type="button" variant="ghost" disabled={busy} onClick={onClose} className="border border-border bg-card text-foreground hover:bg-surface">Kembali</Button>
          <Button type="button" loading={busy} onClick={submit}>Batalkan transfer</Button>
        </div>
      )}
    >
      <div className="flex flex-col gap-4">
        <TextAreaField
          label="Alasan" value={reason} maxLength={300} onChange={(event) => { setReason(event.target.value); setMissing(false); }}
          error={missing ? 'Tulis alasan pembatalan, paling sedikit tiga huruf.' : undefined}
        />
        {error ? <FormError message={errorMessage(error)} /> : null}
      </div>
    </PreviewDrawer>
  );
}

/** The owner's view across stalls (Juragan): what each stall holds, moving stock between them, and the record of every move. */
export function StockTransferScreen() {
  const { store } = useMerchantStore();
  const allowed = store.permissions.includes('lapak.kelola') && canUse('multi_stall', storePlan(store));
  const [tab, setTab] = useState<Tab>('stok');
  const [q, setQ] = useState('');
  const [debounced, setDebounced] = useState('');
  const [attention, setAttention] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [voiding, setVoiding] = useState<Transfer | null>(null);
  useEffect(() => { const timer = setTimeout(() => setDebounced(q.trim()), 300); return () => clearTimeout(timer); }, [q]);

  const stock = useLoad(
    (signal) => api.request('getStallStock', { params: { storeId: store.storeId }, query: { q: debounced || undefined, level: attention ? 'perhatian' : 'semua' }, signal }),
    allowed ? `${store.storeId}:${debounced}:${attention}` : null,
  );
  const everything = useLoad(
    (signal) => api.request('getStallStock', { params: { storeId: store.storeId }, query: { level: 'semua' }, signal }),
    allowed && sheetOpen ? `${store.storeId}:all` : null,
  );
  const history = useLoad(
    (signal) => api.request('listStockTransfers', { params: { storeId: store.storeId }, signal }),
    allowed ? `${store.storeId}:history` : null,
  );
  const refresh = () => { stock.reload(); everything.reload(); history.reload(); };

  return (
    <main className="flex w-full flex-col gap-5 pb-24 lg:pb-4">
      <PageHeader title="Stok semua lapak" subtitle="Lihat stok setiap lapak Anda dan pindahkan barang di antaranya." />
      {!allowed ? (
        <StatusBlock kind="empty" title="Khusus pemilik paket Juragan" description="Transfer stok antar lapak ada di paket Juragan, dan hanya pemilik yang bisa memakainya." />
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <nav aria-label="Bagian stok semua lapak" className="inline-flex flex-wrap gap-1 rounded-xl border border-border bg-card p-1">
              {([['stok', 'Stok', Boxes], ['transfer', 'Transfer', ArrowRightLeft]] as const).map(([id, label, Icon]) => (
                <button
                  key={id} type="button" aria-pressed={tab === id} onClick={() => setTab(id)}
                  className={cn('inline-flex min-h-12 items-center gap-2 rounded-lg px-4 text-sm font-bold', tab === id ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-surface')}
                >
                  <Icon aria-hidden className="size-4" />{label}
                </button>
              ))}
            </nav>
            <Button type="button" onClick={() => setSheetOpen(true)}>Pindahkan stok</Button>
          </div>

          {tab === 'stok' ? (
            <>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                <TextField label="Cari barang" value={q} onChange={(event) => setQ(event.target.value)} className="sm:flex-1" />
                <label className="flex min-h-12 items-center gap-2 text-base font-semibold">
                  <input type="checkbox" checked={attention} onChange={(event) => setAttention(event.target.checked)} className="size-5" />
                  Hanya yang menipis atau habis
                </label>
              </div>
              {stock.error ? (
                <ErrorBlock error={stock.error} onRetry={stock.reload} retrying={stock.loading} />
              ) : !stock.data ? (
                <StatusBlock kind="loading" title="Memuat stok…" />
              ) : (
                stock.data.stalls.map((stall) => (
                  <section key={stall.storeId} aria-label={`Stok ${stall.name}`} className="overflow-hidden rounded-2xl border bg-card shadow-card">
                    <div className="flex items-center gap-2 border-b px-5 py-3">
                      <h2 className="min-w-0 truncate text-base font-extrabold">{stall.name}</h2>
                      {stall.isMain && <Badge tone="neutral">Utama</Badge>}
                    </div>
                    {stall.items.length === 0 ? (
                      <p className="px-5 py-4 text-sm text-muted-foreground">Tidak ada barang yang cocok.</p>
                    ) : (
                      <ul className="divide-y">
                        {stall.items.map((item) => (
                          <li key={item.productId} className="flex items-center justify-between gap-3 px-5 py-3">
                            <span className="min-w-0 truncate font-semibold">{item.name}</span>
                            <span className="flex shrink-0 items-center gap-2">
                              {item.level !== 'ada' && <Badge tone="warning">{levelText(item.level)}</Badge>}
                              <span className="tabular-nums">{item.onHand} {item.unit}</span>
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                    {stall.truncated && <p className="border-t px-5 py-3 text-sm text-muted-foreground">Daftar dipotong. Pakai kolom cari untuk barang lainnya.</p>}
                  </section>
                ))
              )}
            </>
          ) : history.error ? (
            <ErrorBlock error={history.error} onRetry={history.reload} retrying={history.loading} />
          ) : !history.data ? (
            <StatusBlock kind="loading" title="Memuat transfer…" />
          ) : history.data.items.length === 0 ? (
            <StatusBlock kind="empty" title="Belum ada transfer" description="Pindahkan stok dari satu lapak ke lapak lain, lalu riwayatnya muncul di sini." />
          ) : (
            <ul className="flex flex-col gap-3">{history.data.items.map((transfer) => <TransferRow key={transfer.id} transfer={transfer} onVoid={setVoiding} />)}</ul>
          )}

          <TransferSheet
            open={sheetOpen} onOpenChange={setSheetOpen} storeId={store.storeId} stalls={everything.data?.stalls ?? []}
            onStockChanged={everything.reload} onDone={() => { refresh(); setTab('transfer'); }}
          />
          <VoidSheet transfer={voiding} storeId={store.storeId} onClose={() => setVoiding(null)} onDone={refresh} />
        </>
      )}
    </main>
  );
}
