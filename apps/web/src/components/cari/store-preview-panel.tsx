'use client';

import { ArrowRight, ExternalLink, MapPin, Store, X } from 'lucide-react';
import Link from 'next/link';
import { RatingBadge } from '@/components/buyer/store-reviews';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { storeLocationText, type Item } from './search-stores-shared';

/** The store picked on the map: where it is, its rating and categories, and the way to visit it. */
export function StorePreviewPanel({
  item,
  onClose,
  onNavigate,
}: {
  item: Item;
  onClose: () => void;
  onNavigate: () => void;
}) {
  const locationText = storeLocationText(item);
  const hasCoords = item.latitude !== null && item.longitude !== null;
  const googleMapsUrl = hasCoords ? `https://www.google.com/maps?q=${item.latitude},${item.longitude}` : null;

  return (
    <Card className="rounded-2xl border-border bg-card/95 p-4 shadow-xl backdrop-blur-md">
      <div className="flex items-start justify-between gap-3">
        <div
          role="button"
          tabIndex={0}
          onClick={onNavigate}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onNavigate();
            }
          }}
          className="flex min-w-0 flex-1 cursor-pointer items-start gap-3 rounded-xl text-left transition-opacity hover:opacity-85"
        >
          <span aria-hidden className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary-strong">
            <Store className="size-5" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="truncate text-base font-bold text-foreground">{item.name}</h2>
              {item.isOpen !== null && (
                <Badge tone={item.isOpen ? 'success' : 'neutral'} className="shrink-0">
                  {item.isOpen ? 'Buka' : 'Tutup'}
                </Badge>
              )}
            </div>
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
        <button
          type="button"
          aria-label="Tutup pratinjau lapak"
          onClick={onClose}
          className="flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-muted-foreground hover:bg-surface hover:text-foreground"
        >
          <X aria-hidden className="size-4" />
        </button>
      </div>

      {item.categories.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {item.categories.slice(0, 4).map((c) => (
            <Badge key={c} tone="neutral">{c}</Badge>
          ))}
        </div>
      )}

      {!hasCoords && (
        <p className="mt-2.5 text-xs text-muted-foreground">
          Lapak ini belum menandai titik koordinat di peta.
        </p>
      )}

      <div className={cn('mt-4 grid gap-2 border-t pt-3', googleMapsUrl ? 'grid-cols-[1fr_auto]' : 'grid-cols-1')}>
        <Button asChild className="w-full gap-2 px-4">
          <Link href={`/${item.slug}`}>
            <span>Kunjungi Lapak</span>
            <ArrowRight aria-hidden className="size-4" />
          </Link>
        </Button>
        {googleMapsUrl && (
          <Button asChild variant="outline" className="gap-1.5 border border-border bg-card px-3 text-foreground hover:bg-surface">
            <a href={googleMapsUrl} target="_blank" rel="noopener noreferrer">
              <span>Google Maps</span>
              <ExternalLink aria-hidden className="size-3.5" />
            </a>
          </Button>
        )}
      </div>
    </Card>
  );
}
