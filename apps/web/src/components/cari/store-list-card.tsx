'use client';

import { ArrowRight, Clock, MapPin, Store } from 'lucide-react';
import Link from 'next/link';
import { RatingBadge } from '@/components/buyer/store-reviews';
import { Badge } from '@/components/ui/badge';
import { storeLocationText, type Item } from './search-stores-shared';

/** One store in the list view. */
export function StoreListCard({ item }: { item: Item }) {
  const locationText = storeLocationText(item);

  return (
    <Link
      href={`/${item.slug}`}
      className="group flex h-full flex-col justify-between gap-4 rounded-2xl border bg-card p-5 shadow-card transition-colors hover:border-primary/40 hover:bg-surface/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
    >
      <div className="space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 items-center gap-3">
            <span aria-hidden className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary-strong">
              <Store className="size-5" />
            </span>
            <div className="min-w-0">
              <h2 className="truncate text-base font-bold text-foreground">{item.name}</h2>
              {locationText && (
                <p className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
                  <MapPin aria-hidden className="size-3.5 shrink-0" />
                  <span className="truncate">{locationText}</span>
                </p>
              )}
              <div className="mt-1">
                <RatingBadge average={item.rating.average} count={item.rating.count} />
              </div>
            </div>
          </div>
          {item.isOpen !== null && (
            <Badge tone={item.isOpen ? 'success' : 'neutral'} className="shrink-0 gap-1">
              <Clock aria-hidden className="size-3" />
              {item.isOpen ? 'Buka' : 'Tutup'}
            </Badge>
          )}
        </div>

        {item.categories.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {item.categories.slice(0, 4).map((c) => (
              <Badge key={c} tone="neutral">{c}</Badge>
            ))}
          </div>
        )}
      </div>

      <div className="flex items-center justify-between gap-2 border-t pt-3 text-xs">
        <span className="text-muted-foreground">
          {item.isAcceptingOrders ? 'Menerima pesanan online' : 'Tidak menerima pesanan online'}
        </span>
        <span className="inline-flex shrink-0 items-center gap-1 font-bold text-primary-strong transition-transform group-hover:translate-x-0.5">
          Kunjungi
          <ArrowRight className="size-3.5" aria-hidden="true" />
        </span>
      </div>
    </Link>
  );
}
