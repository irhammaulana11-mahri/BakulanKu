'use client';

import type { ResponseOf } from '@/lib/api';
import type { wordsFor } from '@/lib/terms';

export type StoreTab = 'katalog' | 'ulasan';

/** The switch between the product list and the reviews. */
export function StoreFrontTabs({ activeTab, productCount, rating, say, onTab }: {
  activeTab: StoreTab;
  productCount: number;
  rating: ResponseOf<'getStore'>['rating'];
  say: ReturnType<typeof wordsFor>;
  onTab: (tab: StoreTab) => void;
}) {
  return (
    <div
      role="tablist"
      aria-label="Tampilan toko"
      className="flex w-full items-center gap-1 rounded-t-2xl border-b border-border bg-card px-2"
    >
      <button
        type="button"
        role="tab"
        aria-selected={activeTab === 'katalog'}
        onClick={() => onTab('katalog')}
        className={
          activeTab === 'katalog'
            ? 'inline-flex min-h-12 flex-1 cursor-pointer items-center justify-center gap-2 border-b-2 border-primary px-4 text-sm font-extrabold text-primary-strong transition-colors'
            : 'inline-flex min-h-12 flex-1 cursor-pointer items-center justify-center gap-2 border-b-2 border-transparent px-4 text-sm font-bold text-muted-foreground transition-colors hover:text-foreground'
        }
      >
        <span>{say('Daftar Barang')}</span>
        <span
          className={
            activeTab === 'katalog'
              ? 'rounded-full bg-primary-soft px-2 py-0.5 text-[11px] font-extrabold text-primary-strong tabular-nums'
              : 'rounded-full bg-surface px-2 py-0.5 text-[11px] font-extrabold text-muted-foreground tabular-nums'
          }
        >
          {productCount}
        </span>
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={activeTab === 'ulasan'}
        onClick={() => onTab('ulasan')}
        className={
          activeTab === 'ulasan'
            ? 'inline-flex min-h-12 flex-1 cursor-pointer items-center justify-center gap-2 border-b-2 border-primary px-4 text-sm font-extrabold text-primary-strong transition-colors'
            : 'inline-flex min-h-12 flex-1 cursor-pointer items-center justify-center gap-2 border-b-2 border-transparent px-4 text-sm font-bold text-muted-foreground transition-colors hover:text-foreground'
        }
      >
        <span>Rating & Ulasan</span>
        {rating.count > 0 && rating.average !== null && (
          <span
            className={
              activeTab === 'ulasan'
                ? 'rounded-full bg-primary-soft px-2 py-0.5 text-[11px] font-extrabold text-primary-strong tabular-nums'
                : 'rounded-full bg-surface px-2 py-0.5 text-[11px] font-extrabold text-muted-foreground tabular-nums'
            }
          >
            ★ {rating.average.toFixed(1)} ({rating.count})
          </span>
        )}
      </button>
    </div>
  );
}
