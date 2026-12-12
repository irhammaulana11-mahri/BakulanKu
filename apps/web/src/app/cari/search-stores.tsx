'use client';

import { Clock, MapPin, Search, Store } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState, type FormEvent } from 'react';
import { ErrorBlock } from '@/components/error-block';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { StatusBlock } from '@/components/ui/status-block';
import { TextField } from '@/components/ui/text-field';
import { api, type ResponseOf } from '@/lib/api';
import { useLoad } from '@/lib/use-load';

type Result = ResponseOf<'searchStores'>;
type Item = Result['items'][number];

/** The search of stalls: one box, optionally one market. The words typed are sent to the server as they are. */
export function SearchStores() {
  const [typed, setTyped] = useState('');
  const [q, setQ] = useState('');
  const [marketId, setMarketId] = useState('');
  const [more, setMore] = useState<Item[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const markets = useLoad((signal) => api.request('listMarkets', { signal }), 'markets');
  const found = useLoad((signal) => api.request('searchStores', {
    query: { ...(q ? { q } : {}), ...(marketId ? { marketId } : {}) }, signal,
  }), `${q}|${marketId}`);

  // Words that came from the landing page: /cari?q=…
  useEffect(() => {
    const first = new URLSearchParams(window.location.search).get('q')?.trim().slice(0, 60);
    if (first) { setTyped(first); setQ(first); }
  }, []);
  useEffect(() => { setMore([]); setCursor(found.data?.nextCursor ?? null); }, [found.data]);

  const submit = (event: FormEvent) => { event.preventDefault(); setQ(typed.trim()); };
  const items = [...(found.data?.items ?? []), ...more];

  async function loadMore() {
    if (!cursor) return;
    setLoadingMore(true);
    try {
      const next = await api.request('searchStores', { query: { ...(q ? { q } : {}), ...(marketId ? { marketId } : {}), cursor } });
      setMore((prev) => [...prev, ...next.items]);
      setCursor(next.nextCursor);
    } finally {
      setLoadingMore(false);
    }
  }

  return (
    <div className="space-y-6">
      <Card className="rounded-2xl p-5 shadow-card sm:p-6">
        <form onSubmit={submit} role="search" aria-label="Cari lapak" className="flex flex-col gap-4 md:flex-row md:items-end">
          <div className="min-w-0 flex-1">
            <TextField subtle label="Nama lapak, pasar, atau barang" placeholder="Contoh: sayur Bu Siti" value={typed} maxLength={60}
              autoComplete="off" onChange={(e) => setTyped(e.target.value)} />
          </div>
          <label className="flex min-w-0 flex-col gap-1.5 text-sm font-semibold md:w-64">
            Pasar
            <select value={marketId} onChange={(e) => setMarketId(e.target.value)}
              className="min-h-12 rounded-xl border bg-card px-3 text-base font-normal focus-visible:outline-2 focus-visible:outline-ring">
              <option value="">Semua pasar</option>
              {markets.data?.items.map((m) => <option key={m.id} value={m.id}>{m.name}, {m.city}</option>)}
            </select>
          </label>
          <Button type="submit" size="lg" className="w-full gap-1.5 md:w-40"><Search aria-hidden className="size-4" />Cari</Button>
        </form>
      </Card>

      {found.error ? <ErrorBlock error={found.error} onRetry={found.reload} retrying={found.loading} />
        : !found.data ? <StatusBlock kind="loading" title="Mencari lapak…" />
          : items.length === 0 ? (
            <Card className="rounded-2xl p-6 text-center shadow-card">
              <p className="font-bold">Lapak tidak ditemukan</p>
              <p className="mt-1 text-sm text-muted-foreground">Coba kata yang lebih pendek, nama pasarnya, atau pilih &quot;Semua pasar&quot;. Lapak juga bisa dibuka lewat link yang dibagikan pedagangnya.</p>
            </Card>
          ) : (
            <ul aria-label="Hasil pencarian lapak" className="grid gap-3 sm:grid-cols-2">
              {items.map((item) => <li key={item.slug}><StoreCard item={item} /></li>)}
            </ul>
          )}
      {cursor && <div className="flex justify-center"><Button type="button" variant="outline" loading={loadingMore} onClick={() => void loadMore()}>Tampilkan lainnya</Button></div>}
    </div>
  );
}

function StoreCard({ item }: { item: Item }) {
  return (
    <Link href={`/${item.slug}`} className="block rounded-2xl border bg-card p-4 shadow-card transition-colors hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
      <div className="flex items-start gap-3">
        <span aria-hidden className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary-strong"><Store className="size-5" /></span>
        <div className="min-w-0 flex-1 space-y-1.5">
          <h2 className="truncate text-base font-extrabold">{item.name}</h2>
          {(item.marketName || item.stall) && (
            <p className="flex items-center gap-1 text-sm text-muted-foreground">
              <MapPin aria-hidden className="size-3.5 shrink-0" />
              <span className="truncate">{[item.marketName, item.city && item.marketName ? item.city : null, item.stall ? `Los ${item.stall}` : null].filter(Boolean).join(' · ')}</span>
            </p>
          )}
          <div className="flex flex-wrap items-center gap-1.5">
            {item.isOpen !== null && (
              <Badge tone={item.isOpen ? 'success' : 'neutral'} className="gap-1"><Clock aria-hidden className="size-3" />{item.isOpen ? 'Buka sekarang' : 'Tutup'}</Badge>
            )}
            {!item.isAcceptingOrders && <Badge tone="neutral">Tidak menerima pesanan online</Badge>}
            {item.categories.map((c) => <Badge key={c} tone="neutral">{c}</Badge>)}
          </div>
        </div>
      </div>
    </Link>
  );
}
