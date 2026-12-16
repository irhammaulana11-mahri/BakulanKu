'use client';

import { Star } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { ErrorBlock } from '@/components/error-block';
import { Button } from '@/components/ui/button';
import { StatusBlock } from '@/components/ui/status-block';
import { cn } from '@/lib/utils';
import { api, type ResponseOf } from '@/lib/api';

type Review = ResponseOf<'listStoreReviews'>['items'][number];

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
}

/** Small, non-interactive star row for an average or a single review's rating. */
export function StarRow({ value, size = 'size-4' }: { value: number; size?: string }) {
  return (
    <div className="flex items-center gap-0.5" aria-hidden>
      {[1, 2, 3, 4, 5].map((i) => (
        <Star key={i} className={cn(size, i <= Math.round(value) ? 'fill-primary text-primary' : 'text-border')} />
      ))}
    </div>
  );
}

/** Rating badge for a store header or search card: stars, the average, and how many buyers rated it. */
export function RatingBadge({ average, count }: { average: number | null; count: number }) {
  if (average === null || count === 0) {
    return <span className="text-xs font-semibold text-muted-foreground">Belum ada rating</span>;
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground sm:text-sm">
      <StarRow value={average} />
      <span className="font-extrabold text-foreground">{average.toFixed(1)}</span>
      <span>({count} pembeli)</span>
    </span>
  );
}

export function StoreReviews({ slug }: { slug: string }) {
  const [items, setItems] = useState<Review[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [loaded, setLoaded] = useState(false);

  const load = useCallback(async (cursorValue?: string) => {
    const more = Boolean(cursorValue);
    if (more) setLoadingMore(true); else setLoading(true);
    setError(null);
    try {
      const page = await api.request('listStoreReviews', { params: { slug }, query: cursorValue ? { cursor: cursorValue } : {} });
      setItems((prev) => (more ? [...prev, ...page.items] : page.items));
      setCursor(page.nextCursor);
    } catch (err) {
      setError(err);
    } finally {
      if (more) setLoadingMore(false); else setLoading(false);
      setLoaded(true);
    }
  }, [slug]);

  useEffect(() => { void load(); }, [load]);

  if (loading) return <StatusBlock kind="loading" title="Memuat ulasan..." />;
  if (error && !loaded) return <ErrorBlock error={error} onRetry={() => void load()} />;
  if (items.length === 0) return <StatusBlock kind="empty" title="Belum ada ulasan" description="Jadilah pembeli pertama yang memberi rating untuk toko ini." />;

  return (
    <div className="space-y-3">
      <ul className="divide-y rounded-2xl border bg-card px-5 shadow-card">
        {items.map((review) => (
          <li key={review.id} className="py-4 first:pt-5 last:pb-5">
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm font-bold text-foreground">{review.buyerName}</p>
              <span className="shrink-0 text-xs text-muted-foreground">{formatDate(review.createdAt)}</span>
            </div>
            <div className="mt-1"><StarRow value={review.rating} /></div>
            {review.comment && <p className="mt-2 text-sm leading-relaxed text-foreground">{review.comment}</p>}
          </li>
        ))}
      </ul>
      {cursor && (
        <Button type="button" variant="ghost" loading={loadingMore} onClick={() => void load(cursor)}
          className="w-full border border-border bg-card text-foreground hover:bg-surface">
          Muat ulasan lainnya
        </Button>
      )}
    </div>
  );
}
