'use client';

import { canUse } from '@bakulanku/shared';
import { CheckCircle2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ErrorBlock } from '@/components/error-block';
import { NoticeBadge } from '@/components/ui/notice-badge';
import { StatusBlock } from '@/components/ui/status-block';
import { api, newIdempotencyKey } from '@/lib/api';
import { storePlan } from '@/lib/merchant/access';
import { billErrorMessage, type PosBill } from '@/lib/pos/bill';
import { addToSale, findByBarcode, isWeighed, priceSale, sellableUnits, unsellableReason, type PricedLine, type SaleLine } from '@/lib/pos/sale';
import { fetchCatalog } from '@/lib/products/fetch';
import { filterProducts, type CategoryFilter, type Product } from '@/lib/products/list';
import { stepQuantity } from '@/lib/quantity-step';
import { useLoad } from '@/lib/use-load';
import { useMerchantStore, useSay } from '../merchant-store';
import { PageHeader } from '../page-header';
import { PosBillDetail } from './pos-bill-detail';
import { PosBillCatalogSheet } from './pos-bill-catalog-sheet';
import { PosSaveToBillSheet } from './pos-save-to-bill-sheet';
import { PosCartPanel } from './pos-cart-panel';
import { PosCatalogToolbar, type PageSize, type ViewMode } from './pos-catalog-toolbar';
import { PosCheckout } from './pos-checkout';
import { PosHistory } from './pos-history';
import { PosMobileBillSwitcher } from './pos-mobile-bill-switcher';
import { PosMobileCartBar } from './pos-mobile-cart-bar';
import { PosPagination } from './pos-pagination';
import { PosProductCard } from './pos-product-card';
import { PosProductRow } from './pos-product-row';
import { PosTabs, type PosTab } from './pos-tabs';
import { LiveStoreClock } from './pos-store-clock';
import { ShiftCard } from './shift-card';

type BillCatalogMode = null | { kind: 'new-bill' } | { kind: 'add-to-bill'; bill: PosBill };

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
  const [savingBillDraft, setSavingBillDraft] = useState(false);
  const [savingToBillOpen, setSavingToBillOpen] = useState(false);
  const [billCatalogMode, setBillCatalogMode] = useState<BillCatalogMode>(null);
  const [selectedBillId, setSelectedBillId] = useState<string | null>(null);
  const [billNotice, setBillNotice] = useState('');
  const draftBillKey = useRef<{ for: string; value: string } | null>(null);
  const [q, setQ] = useState('');
  const [categoryId, setCategoryId] = useState<CategoryFilter>('semua');
  const [pageSize, setPageSize] = useState<PageSize>(12);
  const [page, setPage] = useState(1);
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const [selectedUnits, setSelectedUnits] = useState<Record<string, string>>({});
  const [paying, setPaying] = useState(false);
  const [added, setAdded] = useState<{ name: string; at: number } | null>(null);
  const [scanNote, setScanNote] = useState<string | null>(null);

  useEffect(() => {
    if (!added) return;
    const timer = setTimeout(() => setAdded(null), 2200);
    return () => clearTimeout(timer);
  }, [added]);

  const products = catalog.data?.products ?? [];
  const activeBill = openBills.find((b) => b.id === activeBillId) ?? null;
  const lines = activeBill ? billDraftLines : saleLines;
  const setLines = activeBill ? setBillDraftLines : setSaleLines;
  const priced = useMemo(() => priceSale(lines, products), [lines, products]);
  const count = priced.lines.length;
  const selectedBill = openBills.find((b) => b.id === selectedBillId) ?? null;

  async function saveBillDraftAdditions() {
    if (!activeBill || priced.lines.length === 0 || savingBillDraft) return;
    const items = priced.lines.map((l) => ({
      productId: l.line.productId,
      unitId: l.line.unitId,
      quantity: l.line.quantity,
    }));
    const signature = JSON.stringify(['add', activeBill.id, items]);
    if (draftBillKey.current?.for !== signature) {
      draftBillKey.current = { for: signature, value: newIdempotencyKey() };
    }
    setSavingBillDraft(true);
    try {
      const updated = await api.request('addPosBillItems', {
        params: { storeId: store.storeId, orderId: activeBill.id },
        body: { items },
        idempotencyKey: draftBillKey.current.value,
      });
      draftBillKey.current = null;
      setBillDraftLines([]);
      setBillNotice(say(`Barang ditambahkan ke bill ${updated.buyerName} (#${updated.number}).`));
      bills.reload();
      catalog.reload();
    } catch (failure) {
      setBillNotice(billErrorMessage(failure));
    } finally {
      setSavingBillDraft(false);
    }
  }

  function activeUnitFor(product: Product) {
    const units = sellableUnits(product);
    const chosenId = selectedUnits[product.id];
    return units.find((u) => u.id === chosenId) ?? units.find((u) => u.isBase) ?? units[0];
  }

  function add(product: Product, unitId: string, quantity: string) {
    const unit = product.units.find((u) => u.id === unitId)!;
    setLines((current) => addToSale(current, product, unit, quantity));
    setAdded({ name: product.name, at: Date.now() });
  }

  function tap(product: Product) {
    const unit = activeUnitFor(product);
    if (!unit) return;
    add(product, unit.id, '1');
  }

  /** A scanned or typed barcode: the goods go in the sale, or the person is told there are none with that code. */
  function scanned(code: string) {
    const product = findByBarcode(products, code);
    if (!product) { setScanNote(say(`Tidak ada barang dengan barcode ${code.trim()}.`)); return; }
    const reason = unsellableReason(product);
    if (reason) { setScanNote(`${product.name}: ${reason.toLocaleLowerCase('id')}.`); return; }
    setScanNote(null);
    setQ('');
    tap(product);
  }

  function stepLine(target: PricedLine, direction: 'up' | 'down') {
    const step = isWeighed(target.product, target.unit) ? '0.1' : '1';
    const next = stepQuantity(target.line.quantity, direction, { step, min: '0', max: '999999' });
    setLines(
      priced.lines
        .map((l) => (l === target ? { ...l.line, quantity: next } : l.line))
        .filter((l) => /[1-9]/.test(l.quantity)),
    );
    if (direction === 'up') {
      setAdded({ name: target.product.name, at: Date.now() });
    }
  }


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

          {shown.length === 0 ? (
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
                      onAdd={(unitId, quantity) => add(product, unitId, quantity)}
                      onSetAmount={(unit, quantity) => setLines((current) => {
                        const without = current.filter((l) => !(l.productId === product.id && l.unitId === unit.id));
                        return addToSale(without, product, unit, quantity);
                      })}
                    />
                  ))}
                </ul>
              )}
              {totalPages > 1 && (
                <PosPagination
                  currentPage={currentPage}
                  totalPages={totalPages}
                  onPrevious={() => setPage((p) => Math.max(1, p - 1))}
                  onNext={() => setPage((p) => Math.min(totalPages, p + 1))}
                />
              )}
            </>
          )}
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
    <main className="w-full pb-28 lg:pb-6">
      <PageHeader
        title="Kasir"
        subtitle="Penjualan langsung di lapak"
        action={<LiveStoreClock storeName={store.name} />}
      />

      <PosTabs
        tab={tab}
        openBillCount={openBills.length}
        maxBills={maxBills}
        todaySalesCount={todaySalesCount}
        onTabChange={setTab}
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

          {added && (
            <div
              key={added.at}
              role="status"
              className="mb-4 flex items-center gap-2 rounded-xl border border-success/30 bg-success-soft px-4 py-2.5 text-sm font-bold text-success-strong"
            >
              <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
              <span>{added.name} ditambahkan ke {activeBill ? `bill ${activeBill.buyerName}` : 'keranjang'}</span>
            </div>
          )}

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
        canCredit={store.permissions.includes('bon.kelola') && canUse('customer_credit', storePlan(store))}
        lines={priced.lines}
        total={priced.total}
        onChange={(next) => { setLines(next); if (next.length === 0) setPaying(false); }}
        onDone={() => { setLines([]); setPaying(false); setAdded(null); catalog.reload(); }}
      />

      <PosSaveToBillSheet
        open={savingToBillOpen}
        onOpenChange={setSavingToBillOpen}
        storeId={store.storeId}
        lines={priced.lines}
        total={priced.total}
        openBills={openBills}
        maxBills={maxBills}
        onDone={(message) => {
          setSavingToBillOpen(false);
          setLines([]);
          setAdded(null);
          setBillNotice(message);
          bills.reload();
          catalog.reload();
        }}
        onReloadBills={() => { bills.reload(); catalog.reload(); }}
      />

      <PosBillCatalogSheet
        mode={billCatalogMode}
        onClose={() => setBillCatalogMode(null)}
        storeId={store.storeId}
        products={products}
        onSaved={(message, reopenBillId) => {
          setBillCatalogMode(null);
          setBillNotice(message);
          bills.reload();
          catalog.reload();
          if (reopenBillId) setSelectedBillId(reopenBillId);
        }}
        onReloadBills={() => { bills.reload(); catalog.reload(); }}
      />

      <PosBillDetail
        bill={selectedBill}
        open={selectedBillId !== null}
        onOpenChange={(open) => { if (!open) setSelectedBillId(null); }}
        storeId={store.storeId}
        storeName={store.name}
        canCredit={store.permissions.includes('bon.kelola') && canUse('customer_credit', storePlan(store))}
        onAddItems={(bill) => {
          setSelectedBillId(null);
          setBillCatalogMode({ kind: 'add-to-bill', bill });
        }}
        onBillUpdated={() => { bills.reload(); catalog.reload(); }}
        onBillClosed={(message) => {
          setSelectedBillId(null);
          setActiveBillId(null);
          setBillDraftLines([]);
          setBillNotice(message);
          bills.reload();
          catalog.reload();
        }}
        onReloadBills={() => { bills.reload(); catalog.reload(); }}
      />
    </main>
  );
}
