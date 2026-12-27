'use client';

import { canUse } from '@bakulanku/shared';
import { useMemo, useState } from 'react';
import { ErrorBlock } from '@/components/error-block';
import { NoticeBadge } from '@/components/ui/notice-badge';
import { StatusBlock } from '@/components/ui/status-block';
import { api } from '@/lib/api';
import { storePlan } from '@/lib/merchant/access';
import { billErrorMessage } from '@/lib/pos/bill';
import { addToSale, priceSale, type PricedLine, type SaleLine } from '@/lib/pos/sale';
import { fetchCatalog } from '@/lib/products/fetch';
import { filterProducts, type CategoryFilter, type Product } from '@/lib/products/list';
import { useLoad } from '@/lib/use-load';
import { useMerchantStore, useSay } from '../merchant-store';
import { PageHeader } from '../page-header';
import { PosBillSheets, type BillCatalogMode } from './pos-bill-sheets';
import { PosCartPanel } from './pos-cart-panel';
import { PosCatalogToolbar, type PageSize, type ViewMode } from './pos-catalog-toolbar';
import { PosCheckout } from './pos-checkout';
import { PosHistory } from './pos-history';
import { PosMobileBillSwitcher } from './pos-mobile-bill-switcher';
import { PosMobileCartBar } from './pos-mobile-cart-bar';
import { PosHeaderAction } from './pos-header-action';
import type { PosTab } from './pos-tabs';
import { usePosSale } from './use-pos-sale';
import { useSaveBillDraft } from './use-bill-draft-save';
import { ShiftCard } from './shift-card';
import { PosProductList } from './pos-product-list';
import { PosAddedToast } from './pos-added-toast';

/** Kasir: the buyer is standing at the stall. Tap goods, take the money, done. Needs a connection: there is no offline sale. */
export function PosScreen() {
  const say = useSay();
  const { store } = useMerchantStore();
  const catalog = useLoad((signal) => fetchCatalog(store.storeId, signal, 'sale'), store.storeId);
  const [tab, setTab] = useState<PosTab>('kasir');
  // Light count for the history tab badge: today's completed sales (refreshed when switching tabs).
  const todaySales = useLoad(
    (signal) => api.request('listPosSales', { params: { storeId: store.storeId }, query: {}, signal }),
    `${store.storeId}:${tab}`,
  );
  const todaySalesCount = todaySales.data?.items.filter((sale) => sale.status === 'selesai').length;
  const bills = useLoad(
    (signal) => api.request('listPosBills', { params: { storeId: store.storeId }, signal }),
    store.storeId,
  );
  const openBills = bills.data?.items ?? [];
  const maxBills = bills.data?.max ?? 5;
  const billsFull = (bills.data?.items.length ?? 0) >= maxBills;
  const [saleLines, setSaleLines] = useState<SaleLine[]>([]);
  const [billDraftLines, setBillDraftLines] = useState<SaleLine[]>([]);
  const [activeBillId, setActiveBillId] = useState<string | null>(null);
  const [savingToBillOpen, setSavingToBillOpen] = useState(false);
  const [billCatalogMode, setBillCatalogMode] = useState<BillCatalogMode>(null);
  const [selectedBillId, setSelectedBillId] = useState<string | null>(null);
  const [billNotice, setBillNotice] = useState('');
  const [q, setQ] = useState('');
  const [categoryId, setCategoryId] = useState<CategoryFilter>('semua');
  const [pageSize, setPageSize] = useState<PageSize>(12);
  const [page, setPage] = useState(1);
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const [paying, setPaying] = useState(false);
  const [scanNote, setScanNote] = useState<string | null>(null);


  const products = catalog.data?.products ?? [];
  const activeBill = openBills.find((b) => b.id === activeBillId) ?? null;
  const lines = activeBill ? billDraftLines : saleLines;
  const setLines = activeBill ? setBillDraftLines : setSaleLines;
  const priced = useMemo(() => priceSale(lines, products), [lines, products]);
  const count = priced.lines.length;
  const selectedBill = openBills.find((b) => b.id === selectedBillId) ?? null;
  const canCredit = store.permissions.includes('bon.kelola') && canUse('customer_credit', storePlan(store));
  const reloadBills = () => { bills.reload(); catalog.reload(); };

  const { activeUnitFor, add, tap, scanned, stepLine, added, setAdded, setSelectedUnits } = usePosSale({
    products, setLines, priced, say, setScanNote, setQ,
  });
  const { saving: savingBillDraft, save: saveBillDraftAdditions } = useSaveBillDraft({
    storeId: store.storeId,
    activeBill,
    lines: priced.lines,
    onAdded: (updated) => {
      setBillDraftLines([]);
      setBillNotice(say(`Barang ditambahkan ke bill ${updated.buyerName} (#${updated.number}).`));
      bills.reload();
      catalog.reload();
    },
    onFailed: (failure) => setBillNotice(billErrorMessage(failure)),
  });

  const selectBill = (billId: string | null) => {
    setActiveBillId(billId);
    setBillDraftLines([]);
  };
  const openNewBill = () => setBillCatalogMode({ kind: 'new-bill' });
  const payNow = () => setPaying(true);
  const saveToBill = () => setSavingToBillOpen(true);
  const removeLine = (line: PricedLine) => setLines(priced.lines.filter((l) => l !== line).map((l) => l.line));
  const cancelAdditions = () => setBillDraftLines([]);

  let body;
  if (catalog.error) body = <ErrorBlock error={catalog.error} onRetry={catalog.reload} retrying={catalog.loading} />;
  else if (!catalog.data) body = <StatusBlock kind="loading" title={say("Memuat barang…")} />;
  else if (products.length === 0) {
    body = <StatusBlock kind="empty" title={say("Belum ada barang")} description={say("Tambahkan barang dulu di menu Produk, lalu kembali ke Kasir.")} />;
  } else {
    const { categories } = catalog.data;
    const used = categories.filter((c) => products.some((p) => p.categoryId === c.id));
    const filters: { value: CategoryFilter; label: string }[] = [
      { value: 'semua', label: 'Semua' },
      ...used.map((c) => ({ value: c.id, label: c.name })),
    ];
    const shown = filterProducts(products, { q, categoryId }).filter((p) => p.isActive);
    const totalItems = shown.length;
    const perPage = pageSize === 'semua' ? Math.max(totalItems, 1) : pageSize;
    const totalPages = Math.max(1, Math.ceil(totalItems / perPage));
    const currentPage = Math.min(page, totalPages);
    const startIndex = (currentPage - 1) * perPage;
    const visibleProducts = shown.slice(startIndex, startIndex + perPage);

    /** What each product row or card needs from the sale; the unit it sells in is the one chosen, or the base one. */
    const productProps = (product: Product) => ({
      product,
      activeUnit: activeUnitFor(product),
      pricedLines: priced.lines,
      storeId: store.storeId,
      onTap: () => tap(product),
      onSelectUnit: (unitId: string) => setSelectedUnits((prev) => ({ ...prev, [product.id]: unitId })),
      onStep: stepLine,
    });

    body = (
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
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
            onScan={scanned}
            onCategoryChange={(value) => { setCategoryId(value); setPage(1); }}
            onViewModeChange={setViewMode}
            onPageSizeChange={(size) => { setPageSize(size); setPage(1); }}
          />

          <PosProductList
            empty={shown.length === 0}
            viewMode={viewMode}
            visibleProducts={visibleProducts}
            productProps={productProps}
            onAdd={add}
            onSetAmount={(product, unit, quantity) => setLines((current) => {
              const without = current.filter((l) => !(l.productId === product.id && l.unitId === unit.id));
              return addToSale(without, product, unit, quantity);
            })}
            currentPage={currentPage}
            totalPages={totalPages}
            onPrevious={() => setPage((p) => Math.max(1, p - 1))}
            onNext={() => setPage((p) => Math.min(totalPages, p + 1))}
          />
        </div>

        <PosCartPanel
          openBills={openBills}
          maxBills={maxBills}
          billsFull={billsFull}
          activeBillId={activeBillId}
          activeBill={activeBill}
          saleLineCount={saleLines.length}
          count={count}
          pricedLines={priced.lines}
          total={priced.total}
          savingBillDraft={savingBillDraft}
          onSelectBill={selectBill}
          onNewBill={openNewBill}
          onOpenBill={setSelectedBillId}
          onClearSale={() => setLines([])}
          onStep={stepLine}
          onRemoveLine={removeLine}
          onSaveAdditions={saveBillDraftAdditions}
          onCancelAdditions={cancelAdditions}
          onPay={payNow}
          onSaveToBill={saveToBill}
        />
      </div>
    );
  }

  return (
    <main className="w-full space-y-4 pb-28 lg:pb-6">
      <PageHeader
        title="Kasir"
        subtitle="Penjualan langsung di lapak"
        action={
          <PosHeaderAction
            storeName={store.name}
            tab={tab}
            openBillCount={openBills.length}
            maxBills={maxBills}
            todaySalesCount={todaySalesCount}
            onTabChange={setTab}
          />
        }
      />

      <ShiftCard />

      <NoticeBadge message={billNotice} onDismiss={() => setBillNotice('')} />

      {tab === 'histori' ? (
        <PosHistory embedded />
      ) : (
        <>
          <PosMobileBillSwitcher
            openBills={openBills}
            maxBills={maxBills}
            billsFull={billsFull}
            activeBillId={activeBillId}
            activeBill={activeBill}
            saleLineCount={saleLines.length}
            onSelectBill={selectBill}
            onNewBill={openNewBill}
            onOpenBill={setSelectedBillId}
          />

          {added && <PosAddedToast key={added.at} added={added} billName={activeBill?.buyerName} />}

          {body}

          <PosMobileCartBar
            activeBill={activeBill}
            count={count}
            total={priced.total}
            savingBillDraft={savingBillDraft}
            onOpenBill={setSelectedBillId}
            onSaveAdditions={saveBillDraftAdditions}
            onPay={payNow}
            onSaveToBill={saveToBill}
          />
        </>
      )}

      <PosCheckout
        open={paying}
        onOpenChange={setPaying}
        storeId={store.storeId}
        storeName={store.name}
        canVoid={store.permissions.includes('pesanan.batalkan')}
        canCredit={canCredit}
        lines={priced.lines}
        total={priced.total}
        onChange={(next) => { setLines(next); if (next.length === 0) setPaying(false); }}
        onDone={() => { setLines([]); setPaying(false); setAdded(null); catalog.reload(); }}
      />

      <PosBillSheets
        storeId={store.storeId}
        storeName={store.name}
        canCredit={canCredit}
        products={products}
        lines={priced.lines}
        total={priced.total}
        openBills={openBills}
        maxBills={maxBills}
        savingToBillOpen={savingToBillOpen}
        onSavingToBillOpenChange={setSavingToBillOpen}
        billCatalogMode={billCatalogMode}
        onBillCatalogModeChange={setBillCatalogMode}
        selectedBill={selectedBill}
        selectedBillOpen={selectedBillId !== null}
        onSelectedBillIdChange={setSelectedBillId}
        onSavedToBill={(message) => {
          setSavingToBillOpen(false);
          setLines([]);
          setAdded(null);
          setBillNotice(message);
          reloadBills();
        }}
        onBillCatalogSaved={(message, reopenBillId) => {
          setBillCatalogMode(null);
          setBillNotice(message);
          reloadBills();
          if (reopenBillId) setSelectedBillId(reopenBillId);
        }}
        onBillClosed={(message) => {
          setSelectedBillId(null);
          setActiveBillId(null);
          setBillDraftLines([]);
          setBillNotice(message);
          reloadBills();
        }}
        onReload={reloadBills}
      />
    </main>
  );
}
