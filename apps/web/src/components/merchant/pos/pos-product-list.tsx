'use client';

import { type ComponentProps } from 'react';
import { StatusBlock } from '@/components/ui/status-block';
import { type Product } from '@/lib/products/list';
import { useSay } from '../merchant-store';
import { type ViewMode } from './pos-catalog-toolbar';
import { PosPagination } from './pos-pagination';
import { PosProductCard } from './pos-product-card';
import { PosProductRow } from './pos-product-row';

type ProductProps = (product: Product) => ComponentProps<typeof PosProductRow>;

/** The goods the cashier taps: a grid of cards or a list of rows, with pagination. */
export function PosProductList({ empty, viewMode, visibleProducts, productProps, onAdd, onSetAmount, currentPage, totalPages, onPrevious, onNext }: {
  empty: boolean;
  viewMode: ViewMode;
  visibleProducts: Product[];
  productProps: ProductProps;
  onAdd: (product: Product, unitId: string, quantity: string) => void;
  onSetAmount: (product: Product, unit: Product['units'][number], quantity: string) => void;
  currentPage: number;
  totalPages: number;
  onPrevious: () => void;
  onNext: () => void;
}) {
  const say = useSay();
  return (
    <>
  {empty ? (
    <StatusBlock kind="empty" title={say("Tidak ada barang yang cocok")} description="Coba kata lain atau pilih kategori Semua." />
  ) : (
    <>
      {viewMode === 'list' ? (
        <ul className="divide-y rounded-2xl border bg-card shadow-card">
          {visibleProducts.map((product) => (
            <PosProductRow key={product.id} {...productProps(product)} />
          ))}
        </ul>
      ) : (
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {visibleProducts.map((product) => (
            <PosProductCard
              key={product.id}
              {...productProps(product)}
              onAdd={(unitId, quantity) => onAdd(product, unitId, quantity)}
              onSetAmount={(unit, quantity) => onSetAmount(product, unit, quantity)}
            />
          ))}
        </ul>
      )}
      {totalPages > 1 && (
        <PosPagination
          currentPage={currentPage}
          totalPages={totalPages}
          onPrevious={onPrevious}
          onNext={onNext}
        />
      )}
    </>
  )}
    </>
  );
}
