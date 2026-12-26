'use client';

import { Clock, MapPin, MessageCircle, Store } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import type { ResponseOf } from '@/lib/api';
import type { wordsFor } from '@/lib/terms';
import { RatingBadge } from './store-reviews';

/** The store's name, whether it takes orders, its rating, place and hours, and a WhatsApp button when it does not. */
export function StoreFrontHeader({ store, location, hours, waUrl, say }: {
  store: ResponseOf<'getStore'>;
  location: string;
  hours: string | null;
  waUrl: string;
  say: ReturnType<typeof wordsFor>;
}) {
  return (
    <header className="rounded-2xl border bg-card p-5 shadow-card sm:p-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3.5">
          <span className="inline-flex size-12 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary-strong">
            <Store aria-hidden className="size-6" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-extrabold tracking-tight sm:text-2xl">{store.name}</h1>
              <Badge tone={store.isAcceptingOrders ? 'success' : 'warning'}>
                {store.isAcceptingOrders ? 'Terima pesanan' : 'Tutup online'}
              </Badge>
            </div>
            <div className="mt-1.5">
              <RatingBadge average={store.rating.average} count={store.rating.count} />
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground sm:text-sm">
              {location && (
                <span className="inline-flex items-center gap-1.5">
                  <MapPin aria-hidden className="size-3.5 shrink-0" />
                  <span>{location}</span>
                </span>
              )}
              {hours && (
                <span className="inline-flex items-center gap-1.5">
                  <Clock aria-hidden className="size-3.5 shrink-0" />
                  <span>{hours}</span>
                </span>
              )}
            </div>
          </div>
        </div>

        {!store.isAcceptingOrders && (
          <Button asChild variant="ghost" className="gap-2 border border-border bg-card text-foreground hover:bg-surface">
            <a href={waUrl} target="_blank" rel="noreferrer">
              <MessageCircle aria-hidden className="size-4 text-primary-strong" />
              Hubungi lewat WhatsApp
            </a>
          </Button>
        )}
      </div>

      {!store.isAcceptingOrders && (
        <p className="mt-3 rounded-xl bg-primary-soft/70 px-3.5 py-2.5 text-xs font-semibold text-primary-strong">
          {say('Sedang tidak menerima pesanan online. Anda tetap bisa melihat daftar barang atau menghubungi pedagang langsung lewat WhatsApp.')}
        </p>
      )}
    </header>
  );
}
