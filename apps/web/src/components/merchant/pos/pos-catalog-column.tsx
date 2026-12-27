import type { ComponentProps, Dispatch, SetStateAction } from 'react';
import { viewSaleCatalog } from '@/lib/pos/catalog-view';
import type { CategoryFilter, Product } from '@/lib/products/list';
import { PosCatalogToolbar, type PageSize, type ViewMode } from './pos-catalog-toolbar';
import { PosProductList } from './pos-product-list';

/** Search, filters and the product grid or list of the Kasir. The sale itself lives in the screen. */
export function PosCatalogColumn({
  products, categories, q, scanNote, categoryId, pageSize, page, viewMode,
  setQ, setScanNote, setCategoryId, setPageSize, setPage, setViewMode,
  productProps, onAdd, onScan, onSetAmount,
}: {
  products: Product[];
  categories: Parameters<typeof viewSaleCatalog>[1];
  q: string;
  scanNote: string | null;
  categoryId: CategoryFilter;
  pageSize: PageSize;
  page: number;
  viewMode: ViewMode;
  setQ: (q: string) => void;
  setScanNote: (note: string | null) => void;
  setCategoryId: Dispatch<SetStateAction<CategoryFilter>>;
  setPageSize: Dispatch<SetStateAction<PageSize>>;
  setPage: Dispatch<SetStateAction<number>>;
  setViewMode: Dispatch<SetStateAction<ViewMode>>;
  productProps: ComponentProps<typeof PosProductList>['productProps'];
  onAdd: ComponentProps<typeof PosProductList>['onAdd'];
  onScan: ComponentProps<typeof PosCatalogToolbar>['onScan'];
  onSetAmount: ComponentProps<typeof PosProductList>['onSetAmount'];
}) {
  const { filters, shown, totalItems, perPage, totalPages, currentPage, startIndex, visibleProducts } = viewSaleCatalog(
    products, categories, { q, categoryId, pageSize, page },
  );

  return (
    <div className="flex flex-col gap-4 lg:col-span-8">
      <PosCatalogToolbar
        q={q}
        scanNote={scanNote}
        filters={filters}
        categoryId={categoryId}
        totalItems={totalItems}
        startIndex={startIndex}
        perPage={perPage}
        viewMode={viewMode}
        pageSize={pageSize}
        onSearchChange={(value) => { setQ(value); setPage(1); setScanNote(null); }}
        onScan={onScan}
        onCategoryChange={(value) => { setCategoryId(value); setPage(1); }}
        onViewModeChange={setViewMode}
        onPageSizeChange={(size) => { setPageSize(size); setPage(1); }}
      />

      <PosProductList
        empty={shown.length === 0}
        viewMode={viewMode}
        visibleProducts={visibleProducts}
        productProps={productProps}
        onAdd={onAdd}
        onSetAmount={onSetAmount}
        currentPage={currentPage}
        totalPages={totalPages}
        onPrevious={() => setPage((p) => Math.max(1, p - 1))}
        onNext={() => setPage((p) => Math.min(totalPages, p + 1))}
      />
    </div>
  );
}
