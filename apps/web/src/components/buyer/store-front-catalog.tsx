'use client';

import { Search } from 'lucide-react';
import { ErrorBlock } from '@/components/error-block';
import { Button } from '@/components/ui/button';
import { StatusBlock } from '@/components/ui/status-block';
import type { CartItem, PublicProduct } from '@/lib/buyer/cart';
import type { wordsFor } from '@/lib/terms';
import { cn } from '@/lib/utils';
import { ProductCard } from './product-card';
import type { Quantity } from '@bakulanku/shared';

/** The product list: search, category chips, the cards, and a button for more. */
export function StoreFrontCatalog({
  slug, acceptingOrders, say, totalCount, filteredProducts, categories, categoryOptions, categoryId, search, cartByLine,
  hasMore, loadMoreError, loadingMore, onSearch, onCategory, onReset, onSetQuantity, onLoadMore,
}: {
  slug: string;
  acceptingOrders: boolean;
  say: ReturnType<typeof wordsFor>;
  /** All products loaded, before search and category. */
  totalCount: number;
  filteredProducts: readonly PublicProduct[];
  categories: readonly { id: string; name: string }[];
  categoryOptions: readonly { value: string; label: string }[];
  categoryId: string;
  search: string;
  cartByLine: ReadonlyMap<string, CartItem>;
  hasMore: boolean;
  loadMoreError: unknown;
  loadingMore: boolean;
  onSearch: (value: string) => void;
  onCategory: (categoryId: string) => void;
  onReset: () => void;
  onSetQuantity: (product: PublicProduct, unitId: string, quantity: Quantity) => void;
  onLoadMore: () => void;
}) {
  return (
    <section aria-labelledby="catalog-heading" className="space-y-4">
      <div className="rounded-2xl border bg-card p-4 shadow-card">
        <div className="flex items-center justify-between gap-2 pb-3">
          <h2 id="catalog-heading" className="text-base font-extrabold sm:text-lg">{say('Daftar barang')}</h2>
          <span className="text-xs font-semibold text-muted-foreground tabular-nums">
            {say(`${filteredProducts.length} barang`)}
          </span>
        </div>

        <div className="relative">
          <Search
            aria-hidden
            className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <input
            type="search"
            aria-label={say("Cari barang")}
            placeholder="Cari cabai, kopi, beras..."
            value={search}
            onChange={(event) => onSearch(event.target.value)}
            className="min-h-12 w-full rounded-xl border border-border bg-surface/50 pr-3.5 pl-10 text-sm text-foreground placeholder:text-muted-foreground focus-visible:border-ring focus-visible:bg-card focus-visible:outline-2 focus-visible:outline-ring"
          />
        </div>

        {categories.length > 0 && (
          <div
            className="mt-3 flex gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            role="group"
            aria-label="Filter kategori"
          >
            {categoryOptions.map((cat) => {
              const active = categoryId === cat.value;
              return (
                <button
                  key={cat.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onCategory(cat.value)}
                  className={cn(
                    'inline-flex min-h-12 min-w-12 shrink-0 cursor-pointer items-center justify-center rounded-full px-4 py-2 text-xs font-bold whitespace-nowrap transition-colors',
                    'focus-visible:outline-2 focus-visible:outline-ring',
                    active
                      ? 'bg-primary-soft text-primary-strong ring-1 ring-primary/35'
                      : 'bg-chip/80 text-muted-foreground hover:bg-chip hover:text-foreground',
                  )}
                >
                  {cat.label}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {totalCount === 0 ? (
        <StatusBlock
          kind="empty"
          title={say("Belum ada barang yang dijual")}
          description={say("Pedagang belum menambahkan daftar barang hari ini.")}
        />
      ) : filteredProducts.length === 0 ? (
        <StatusBlock
          kind="empty"
          title={say("Tidak ada barang yang cocok")}
          description="Coba kata kunci lain atau pilih kategori Semua."
          action={(
            <Button
              type="button"
              variant="ghost"
              className="border border-border bg-card text-foreground hover:bg-surface"
              onClick={onReset}
            >
              {say('Tampilkan semua barang')}
            </Button>
          )}
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {filteredProducts.map((product) => (
            <ProductCard
              key={product.id}
              product={product}
              cartByLine={cartByLine}
              acceptingOrders={acceptingOrders}
              slug={slug}
              onSetQuantity={onSetQuantity}
            />
          ))}
        </div>
      )}

      {hasMore && (
        <div className="flex flex-col gap-2">
          {loadMoreError ? <ErrorBlock error={loadMoreError} onRetry={onLoadMore} retrying={loadingMore} /> : null}
          <Button
            type="button"
            variant="ghost"
            loading={loadingMore}
            onClick={onLoadMore}
            className="border border-border bg-card text-foreground hover:bg-surface"
          >
            {say('Muat barang lainnya')}
          </Button>
        </div>
      )}
    </section>
  );
}
