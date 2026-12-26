'use client';

import { canUse, formatQuantity, formatRupiah, parseQuantity } from '@bakulanku/shared';
import { Calculator, CheckCircle2, ChevronLeft, ChevronRight, Clock, History, LayoutGrid, List, Minus, Plus, ReceiptText, Search, ShoppingBasket, Store, Trash2, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ErrorBlock } from '@/components/error-block';
import { ProductPhoto } from '@/components/product-photo';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { NoticeBadge } from '@/components/ui/notice-badge';
import { StatusBlock } from '@/components/ui/status-block';
import { api, newIdempotencyKey } from '@/lib/api';
import { formatUnitContent, WEIGHED_QUICK_AMOUNTS } from '@/lib/buyer/catalog';
import { storePlan } from '@/lib/merchant/access';
import { activeBillItems, billDisplayTotal, billErrorMessage, type PosBill } from '@/lib/pos/bill';
import { addToSale, findByBarcode, isWeighed, priceSale, sellableUnits, unitPrice, unsellableReason, type PricedLine, type SaleLine } from '@/lib/pos/sale';
import { fetchCatalog } from '@/lib/products/fetch';
import { filterProducts, type CategoryFilter, type Product } from '@/lib/products/list';
import { photoUrl } from '@/lib/products/photo';
import { stepQuantity } from '@/lib/quantity-step';
import { useLoad } from '@/lib/use-load';
import { cn } from '@/lib/utils';
import { useMerchantStore, useSay } from '../merchant-store';
import { PageHeader } from '../page-header';
import { BarcodeScanner } from './barcode-scanner';
import { PosBillDetail } from './pos-bill-detail';
import { PosBillCatalogSheet, PosSaveToBillSheet } from './pos-bill-modals';
import { PosCheckout } from './pos-checkout';
import { PosHistory } from './pos-history';
import { ShiftCard } from './shift-card';

function priceLabel(product: Product) {
  const units = sellableUnits(product);
  const base = units.find((u) => u.isBase) ?? units[0];
  if (!base) return 'Belum ada harga';
  return `${formatRupiah(unitPrice(product, base)!)} / ${base.name}`;
}

function productInitials(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase() ?? '')
    .join('') || '?';
}

type PageSize = 12 | 24 | 48 | 'semua';
type ViewMode = 'grid' | 'list';
const PAGE_SIZE_OPTIONS: { value: PageSize; label: string }[] = [
  { value: 12, label: '12' },
  { value: 24, label: '24' },
  { value: 48, label: '48' },
  { value: 'semua', label: 'Semua' },
];

type PosTab = 'kasir' | 'histori';
type BillCatalogMode = null | { kind: 'new-bill' } | { kind: 'add-to-bill'; bill: PosBill };

function LiveStoreClock({ storeName }: { storeName: string }) {
  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    setNow(new Date());
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  const dateText = now
    ? new Intl.DateTimeFormat('id-ID', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }).format(now)
    : '—';
  const timeText = now
    ? new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(now)
    : '--.--.--';

  return (
    <div className="flex flex-col items-start gap-0.5 rounded-xl border border-border bg-surface/70 px-3.5 py-2 text-left sm:items-end sm:text-right">
      <p className="inline-flex items-center gap-1.5 text-sm font-extrabold text-foreground">
        <Store className="size-3.5 shrink-0 text-primary-strong" aria-hidden="true" />
        <span>{storeName}</span>
      </p>
      <p className="inline-flex items-center gap-1.5 text-xs font-medium tabular-nums text-muted-foreground">
        <Clock className="size-3.5 shrink-0" aria-hidden="true" />
        <span>{dateText} · {timeText}</span>
      </p>
    </div>
  );
}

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

    body = (
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        <div className="flex flex-col gap-4 lg:col-span-8 xl:col-span-8">
          <div className="rounded-2xl border bg-card p-4 shadow-card">
            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
              <div className="relative min-w-0 flex-1">
                <label htmlFor="pos-product-search" className="sr-only">{say('Cari barang atau scan barcode')}</label>
                <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  id="pos-product-search"
                  type="search"
                  autoComplete="off"
                  value={q}
                  title={say("Cari barang atau scan barcode")}
                  onChange={(event) => { setQ(event.target.value); setPage(1); setScanNote(null); }}
                  // A barcode scanner types the code and presses Enter.
                  onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); if (/^\d{4,}$/.test(q.trim())) scanned(q); } }}
                  placeholder={say("Cari barang / barcode…")}
                  className={cn(
                    'h-12 w-full rounded-xl border border-border bg-surface/70 pl-10 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none',
                    q ? 'pr-12' : 'pr-4',
                  )}
                />
                {q && (
                  <button
                    type="button"
                    onClick={() => { setQ(''); setPage(1); setScanNote(null); }}
                    aria-label="Hapus pencarian"
                    className="absolute top-1/2 right-0 flex size-12 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg text-muted-foreground hover:bg-surface hover:text-foreground"
                  >
                    <X aria-hidden className="size-4" />
                  </button>
                )}
              </div>
              <div className="shrink-0">
                <BarcodeScanner onScan={scanned} />
              </div>
            </div>
            {scanNote && <p role="status" className="mt-2 text-sm font-semibold text-primary-strong">{scanNote}</p>}

            {filters.length > 2 && (
              <div className="mt-3 flex gap-2 overflow-x-auto border-t pt-3 pb-0.5" role="radiogroup" aria-label={say("Kategori barang")}>
                {filters.map((filter) => {
                  const selected = categoryId === filter.value;
                  return (
                    <button
                      key={filter.value}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => { setCategoryId(filter.value); setPage(1); }}
                      className={cn(
                        'inline-flex min-h-12 shrink-0 cursor-pointer items-center rounded-full border px-4 text-xs font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
                        selected
                          ? 'border-primary bg-primary text-primary-foreground'
                          : 'border-border bg-surface/60 text-foreground hover:bg-surface',
                      )}
                    >
                      {filter.label}
                    </button>
                  );
                })}
              </div>
            )}

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-xs text-muted-foreground">
              <span className="tabular-nums">
                {totalItems === 0
                  ? say('0 barang')
                  : say(`Menampilkan ${startIndex + 1}–${Math.min(startIndex + perPage, totalItems)} dari ${totalItems} barang`)}
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex rounded-xl border border-border bg-surface/60 p-0.5" role="radiogroup" aria-label={say("Tampilan daftar barang")}>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={viewMode === 'grid'}
                    aria-label="Tampilan kartu"
                    onClick={() => setViewMode('grid')}
                    className={cn(
                      'inline-flex min-h-12 min-w-12 cursor-pointer items-center justify-center gap-1 rounded-lg px-2.5 text-xs font-bold transition-colors',
                      viewMode === 'grid' ? 'bg-card text-primary-strong shadow-xs' : 'text-muted-foreground hover:text-foreground',
                    )}
                  >
                    <LayoutGrid className="size-3.5" aria-hidden="true" />
                    <span className="hidden sm:inline">Grid</span>
                  </button>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={viewMode === 'list'}
                    aria-label="Tampilan daftar"
                    onClick={() => setViewMode('list')}
                    className={cn(
                      'inline-flex min-h-12 min-w-12 cursor-pointer items-center justify-center gap-1 rounded-lg px-2.5 text-xs font-bold transition-colors',
                      viewMode === 'list' ? 'bg-card text-primary-strong shadow-xs' : 'text-muted-foreground hover:text-foreground',
                    )}
                  >
                    <List className="size-3.5" aria-hidden="true" />
                    <span className="hidden sm:inline">Daftar</span>
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-semibold">Tampilkan:</span>
                  <div className="inline-flex rounded-xl border border-border bg-surface/60 p-0.5" role="radiogroup" aria-label={say("Jumlah barang per halaman")}>
                    {PAGE_SIZE_OPTIONS.map((option) => {
                      const active = pageSize === option.value;
                      return (
                        <button
                          key={String(option.value)}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          onClick={() => { setPageSize(option.value); setPage(1); }}
                          className={cn(
                            'min-h-12 min-w-12 cursor-pointer rounded-lg px-2.5 text-xs font-bold transition-colors',
                            active ? 'bg-card text-primary-strong shadow-xs' : 'text-muted-foreground hover:text-foreground',
                          )}
                        >
                          {option.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {shown.length === 0 ? (
            <StatusBlock kind="empty" title={say("Tidak ada barang yang cocok")} description="Coba kata lain atau pilih kategori Semua." />
          ) : (
            <>
              {viewMode === 'list' ? (
                <ul className="divide-y rounded-2xl border bg-card shadow-card">
                  {visibleProducts.map((product) => {
                    const reason = unsellableReason(product);
                    const units = sellableUnits(product);
                    const activeUnit = activeUnitFor(product);
                    const activePrice = activeUnit ? unitPrice(product, activeUnit) : null;
                    const inCartLines = priced.lines.filter((l) => l.line.productId === product.id);
                    const inlineLine = activeUnit ? inCartLines.find((l) => l.line.unitId === activeUnit.id) : undefined;
                    return (
                      <li key={product.id} className={cn('flex flex-col gap-2.5 p-3.5 sm:flex-row sm:items-center sm:justify-between', reason !== null && 'bg-muted/50')}>
                        <button
                          type="button"
                          disabled={reason !== null}
                          onClick={() => tap(product)}
                          className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:text-muted-foreground"
                        >
                          {product.photoId ? (
                            <ProductPhoto url={photoUrl(store.storeId, product.id, product.photoId)} name={product.name} className="size-11 rounded-xl" />
                          ) : (
                            <span aria-hidden="true" className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-border/70 bg-surface text-xs font-extrabold text-primary-strong">
                              {productInitials(product.name)}
                            </span>
                          )}
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-bold text-foreground">{product.name}</p>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-xs font-extrabold tabular-nums text-primary-strong">
                                {activeUnit && activePrice !== null ? `${formatRupiah(activePrice)} / ${activeUnit.name}` : priceLabel(product)}
                              </span>
                              {reason && <Badge tone="warning">{reason}</Badge>}
                              {!inlineLine && inCartLines.length > 0 && (
                                <Badge tone="success">{inCartLines.length} di keranjang</Badge>
                              )}
                            </div>
                          </div>
                        </button>

                        {units.length > 1 && (
                          <div className="flex flex-wrap items-center gap-1" role="group" aria-label={`Pilih satuan ${product.name}`}>
                            {units.map((u) => {
                              const selected = activeUnit?.id === u.id;
                              return (
                                <button
                                  key={u.id}
                                  type="button"
                                  aria-pressed={selected}
                                  onClick={() => setSelectedUnits((prev) => ({ ...prev, [product.id]: u.id }))}
                                  className={cn(
                                    'inline-flex min-h-12 min-w-12 cursor-pointer items-center justify-center rounded-lg border px-3 text-xs font-bold transition-colors',
                                    selected
                                      ? 'border-primary bg-primary-soft text-primary-strong'
                                      : 'border-border bg-surface/60 text-muted-foreground hover:text-foreground',
                                  )}
                                >
                                  {u.name}
                                </button>
                              );
                            })}
                          </div>
                        )}

                        {inlineLine ? (
                          <div className="flex shrink-0 items-center gap-1.5 self-end sm:self-auto">
                            <button
                              type="button"
                              aria-label={`Kurangi ${product.name}`}
                              onClick={() => stepLine(inlineLine, 'down')}
                              className="inline-flex size-12 cursor-pointer items-center justify-center rounded-lg border border-border bg-surface/60 hover:bg-surface"
                            >
                              <Minus className="size-4" aria-hidden="true" />
                            </button>
                            <span className="min-w-8 text-center text-sm font-extrabold tabular-nums">{inlineLine.line.quantity}</span>
                            <button
                              type="button"
                              aria-label={`Tambah ${product.name}`}
                              onClick={() => stepLine(inlineLine, 'up')}
                              className="inline-flex size-12 cursor-pointer items-center justify-center rounded-lg border border-border bg-primary-soft/60 text-primary-strong hover:bg-primary-soft"
                            >
                              <Plus className="size-4" aria-hidden="true" />
                            </button>
                          </div>
                        ) : (
                          <Button
                            type="button"
                            variant="outline"
                            disabled={reason !== null}
                            onClick={() => tap(product)}
                            className="shrink-0 gap-1 self-end border border-border bg-card text-xs text-foreground hover:bg-surface sm:self-auto"
                          >
                            <Plus className="size-3.5" aria-hidden="true" />
                            Tambah
                          </Button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              ) : (
              <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {visibleProducts.map((product) => {
                const reason = unsellableReason(product);
                const units = sellableUnits(product);
                const activeUnit = activeUnitFor(product);
                const baseUnitName = product.units.find((u) => u.isBase)?.name ?? activeUnit?.name ?? '';
                const activePrice = activeUnit ? unitPrice(product, activeUnit) : null;
                const weighed = activeUnit ? isWeighed(product, activeUnit) : false;
                const inCartLines = priced.lines.filter((l) => l.line.productId === product.id);
                const inlineLine = activeUnit ? inCartLines.find((l) => l.line.unitId === activeUnit.id) : undefined;
                const badgeText = inlineLine
                  ? `${inlineLine.line.quantity}×`
                  : inCartLines.length > 0
                    ? `${inCartLines.length} di keranjang`
                    : null;

                return (
                  <li
                    key={product.id}
                    className={cn(
                      'flex h-full flex-col justify-between gap-3 rounded-2xl border bg-card p-4 shadow-card transition-colors',
                      inCartLines.length > 0 && 'border-primary/50 ring-1 ring-primary/15',
                      reason !== null && 'bg-muted/60',
                    )}
                  >
                    <div className="space-y-3">
                      <button
                        type="button"
                        disabled={reason !== null}
                        onClick={() => tap(product)}
                        className="flex w-full cursor-pointer items-start justify-between gap-2.5 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:text-muted-foreground"
                      >
                        <div className="flex min-w-0 items-start gap-3">
                          {product.photoId ? (
                            <ProductPhoto
                              url={photoUrl(store.storeId, product.id, product.photoId)}
                              name={product.name}
                              className="size-12 shrink-0 rounded-xl"
                            />
                          ) : (
                            <span
                              aria-hidden="true"
                              className="flex size-12 shrink-0 items-center justify-center rounded-xl border border-border/70 bg-surface text-xs font-extrabold text-primary-strong"
                            >
                              {productInitials(product.name)}
                            </span>
                          )}
                          <div className="min-w-0 space-y-1">
                            <p className="line-clamp-2 text-sm font-bold leading-snug text-foreground">{product.name}</p>
                            <p className="text-base font-extrabold tabular-nums text-primary-strong">
                              {activeUnit && activePrice !== null ? (
                                <>
                                  {formatRupiah(activePrice)}{' '}
                                  <span className="text-xs font-semibold text-muted-foreground">/ {activeUnit.name}</span>
                                </>
                              ) : (
                                priceLabel(product)
                              )}
                            </p>
                          </div>
                        </div>
                        <div className="shrink-0">
                          {reason ? (
                            <Badge tone="warning">{reason}</Badge>
                          ) : badgeText ? (
                            <span className="rounded-full bg-primary px-2.5 py-0.5 text-[11px] font-extrabold tabular-nums text-primary-foreground">
                              {badgeText}
                            </span>
                          ) : null}
                        </div>
                      </button>

                      {activeUnit?.wholesale && (
                        <p className="rounded-lg bg-surface/70 px-2.5 py-1.5 text-xs font-medium text-muted-foreground">
                          Grosir {formatRupiah(activeUnit.wholesale.price)} / {activeUnit.name} mulai{' '}
                          {formatQuantity(activeUnit.wholesale.minQuantity, activeUnit.name)}
                        </p>
                      )}

                      {units.length > 1 && (
                        <div className="flex flex-wrap gap-1.5" role="group" aria-label={`Pilih satuan ${product.name}`}>
                          {units.map((u) => {
                            const selected = activeUnit?.id === u.id;
                            const content = formatUnitContent(u.content, baseUnitName);
                            return (
                              <button
                                key={u.id}
                                type="button"
                                aria-pressed={selected}
                                onClick={() => setSelectedUnits((prev) => ({ ...prev, [product.id]: u.id }))}
                                className={cn(
                                  'inline-flex min-h-12 min-w-12 cursor-pointer items-center justify-center gap-1 rounded-xl border px-3 py-1.5 text-xs font-bold transition-colors',
                                  selected
                                    ? 'border-primary bg-primary-soft/80 text-primary-strong'
                                    : 'border-border bg-surface/60 text-foreground hover:bg-surface',
                                )}
                              >
                                <span>{u.name}</span>
                                {content && <span className="text-[11px] font-medium text-muted-foreground">({content})</span>}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {reason === null && activeUnit && (
                      inlineLine ? (
                        <div className="space-y-2 border-t pt-2.5">
                          <div className="flex items-center justify-between gap-1">
                            <button
                              type="button"
                              aria-label={`Kurangi ${product.name}`}
                              onClick={() => stepLine(inlineLine, 'down')}
                              className="inline-flex size-12 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-border bg-surface/60 hover:bg-surface"
                            >
                              <Minus className="size-4" aria-hidden="true" />
                            </button>
                            <span className="text-center text-sm font-extrabold tabular-nums text-foreground">
                              {formatQuantity(inlineLine.line.quantity, activeUnit.name)}
                            </span>
                            <button
                              type="button"
                              aria-label={`Tambah ${product.name}`}
                              onClick={() => stepLine(inlineLine, 'up')}
                              className="inline-flex size-12 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-border bg-primary-soft/60 text-primary-strong hover:bg-primary-soft"
                            >
                              <Plus className="size-4" aria-hidden="true" />
                            </button>
                          </div>
                          {weighed && (
                            <div className="grid grid-cols-3 gap-1.5">
                              {WEIGHED_QUICK_AMOUNTS.map((preset) => {
                                const isCurrent = parseQuantity(inlineLine.line.quantity) === parseQuantity(preset.value);
                                return (
                                  <button
                                    key={preset.value}
                                    type="button"
                                    aria-pressed={isCurrent}
                                    onClick={() => setLines((current) => {
                                      const without = current.filter((l) => !(l.productId === product.id && l.unitId === activeUnit.id));
                                      return addToSale(without, product, activeUnit, preset.value);
                                    })}
                                    className={cn(
                                      'min-h-12 cursor-pointer rounded-lg border px-2 text-xs font-bold transition-colors',
                                      isCurrent
                                        ? 'border-primary bg-primary-soft/80 text-primary-strong'
                                        : 'border-border bg-surface/60 text-foreground hover:bg-surface',
                                    )}
                                  >
                                    {preset.label} {activeUnit.name}
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      ) : weighed ? (
                        <div className="grid grid-cols-3 gap-1.5 border-t pt-2.5">
                          {WEIGHED_QUICK_AMOUNTS.map((preset) => (
                            <button
                              key={preset.value}
                              type="button"
                              onClick={() => add(product, activeUnit.id, preset.value)}
                              className="min-h-12 cursor-pointer rounded-xl border border-border bg-surface/60 px-2 text-xs font-bold text-foreground transition-colors hover:border-primary/40 hover:bg-primary-soft/50 hover:text-primary-strong"
                            >
                              + {preset.label} {activeUnit.name}
                            </button>
                          ))}
                        </div>
                      ) : (
                        <Button
                          type="button"
                          variant="ghost"
                          onClick={() => add(product, activeUnit.id, '1')}
                          className="w-full gap-1.5 border border-primary/25 bg-primary-soft/60 text-sm font-bold text-primary-strong hover:bg-primary hover:text-primary-foreground"
                        >
                          <Plus aria-hidden className="size-4" />
                          Tambah ke keranjang
                        </Button>
                      )
                    )}
                  </li>
                );
              })}
              </ul>
              )}
              {totalPages > 1 && (
                <nav aria-label={say("Halaman daftar barang")} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-card px-4 py-3 shadow-card">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={currentPage <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="gap-1.5 border border-border bg-card text-sm text-foreground hover:bg-surface"
                  >
                    <ChevronLeft className="size-4" aria-hidden="true" />
                    Sebelumnya
                  </Button>
                  <span className="text-xs font-bold tabular-nums text-muted-foreground">
                    Halaman {currentPage} dari {totalPages}
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={currentPage >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="gap-1.5 border border-border bg-card text-sm text-foreground hover:bg-surface"
                  >
                    Berikutnya
                    <ChevronRight className="size-4" aria-hidden="true" />
                  </Button>
                </nav>
              )}
            </>
          )}
        </div>

        <aside aria-label="Keranjang kasir" className="hidden lg:sticky lg:top-6 lg:col-span-4 lg:block xl:col-span-4">
          <div className="overflow-hidden rounded-2xl border bg-card shadow-card">
            <div className="space-y-2 border-b bg-surface/80 px-4 py-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold tracking-wide text-muted-foreground uppercase">
                  Pesanan / Bill Aktif
                </span>
                <span className="text-[11px] font-semibold text-muted-foreground tabular-nums">
                  {openBills.length > 0 ? `${openBills.length} bill terbuka` : 'Transaksi baru'}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <select
                  aria-label="Pilih transaksi atau bill aktif"
                  value={activeBillId ?? ''}
                  onChange={(e) => {
                    const nextId = e.target.value || null;
                    setActiveBillId(nextId);
                    setBillDraftLines([]);
                  }}
                  className="min-h-12 min-w-0 flex-1 cursor-pointer rounded-xl border border-border bg-card px-3 text-sm font-bold text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                >
                  <option value="">
                    Transaksi Baru{saleLines.length > 0 ? ` (${saleLines.length} item)` : ''}
                  </option>
                  {openBills.map((bill) => (
                    <option key={bill.id} value={bill.id}>
                      {bill.buyerName} (#{bill.number}) · {formatRupiah(billDisplayTotal(bill))}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={openBills.length >= maxBills}
                  title={openBills.length >= maxBills ? `Maksimal ${maxBills} bill terbuka` : 'Buat bill terbuka baru'}
                  onClick={() => setBillCatalogMode({ kind: 'new-bill' })}
                  className="inline-flex min-h-12 shrink-0 cursor-pointer items-center gap-1 rounded-xl border border-dashed border-primary/50 bg-card px-3 text-xs font-bold text-primary-strong transition-colors hover:bg-primary-soft/50 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Plus aria-hidden className="size-3.5" />
                  <span>Bill ({openBills.length}/{maxBills})</span>
                </button>
              </div>
              {billsFull && (
                <p role="status" className="px-1 pt-1 text-xs font-semibold text-primary-strong">
                  Bill terbuka sudah {maxBills}. Bayar atau batalkan salah satu dulu.
                </p>
              )}
            </div>

            <div className="flex items-center justify-between gap-2 border-b bg-surface/40 px-4 py-2 text-xs">
              {activeBill ? (
                <>
                  <span className="inline-flex items-center gap-1.5 font-semibold text-muted-foreground">
                    <ReceiptText className="size-3.5 shrink-0 text-primary-strong" aria-hidden="true" />
                    <span>Bill terbuka · {activeBillItems(activeBill).length} item</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelectedBillId(activeBill.id)}
                    className="shrink-0 cursor-pointer font-bold text-primary-strong hover:underline"
                  >
                    Detail / Cetak
                  </button>
                </>
              ) : (
                <>
                  <span className="inline-flex items-center gap-1.5 font-semibold text-muted-foreground">
                    <ShoppingBasket className="size-3.5 shrink-0 text-primary-strong" aria-hidden="true" />
                    <span>{count > 0 ? say(`${count} jenis barang`) : 'Penjualan langsung'}</span>
                  </span>
                  {count > 0 && (
                    <button
                      type="button"
                      onClick={() => setLines([])}
                      className="cursor-pointer font-bold text-muted-foreground transition-colors hover:text-destructive"
                    >
                      Kosongkan
                    </button>
                  )}
                </>
              )}
            </div>

            {activeBill ? (
              <>
                <div className="max-h-[52vh] divide-y overflow-y-auto">
                  {activeBillItems(activeBill).map((item) => (
                    <div key={item.id} className="flex items-center justify-between gap-2 px-4 py-3 text-sm">
                      <div className="min-w-0">
                        <p className="truncate font-bold text-foreground">{item.productName}</p>
                        <p className="text-xs text-muted-foreground tabular-nums">
                          {formatQuantity(item.finalQuantity ?? item.requestedQuantity, item.unit)} × {formatRupiah(item.unitPrice)}
                        </p>
                      </div>
                      <span className="shrink-0 font-bold tabular-nums text-foreground">
                        {formatRupiah(item.finalSubtotal ?? item.estimatedSubtotal)}
                      </span>
                    </div>
                  ))}
                  {priced.lines.map((line) => (
                    <div key={`draft:${line.line.productId}:${line.line.unitId}`} className="space-y-2 bg-primary-soft/25 p-4">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <p className="truncate text-sm font-bold text-foreground">{line.product.name}</p>
                            <Badge tone="warning">Baru</Badge>
                          </div>
                          <p className="text-xs text-muted-foreground">
                            {formatRupiah(line.unitPrice)} / {line.unit.name}
                          </p>
                        </div>
                        <p className="shrink-0 text-sm font-extrabold tabular-nums text-foreground">
                          {formatRupiah(line.subtotal)}
                        </p>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            aria-label={`Kurangi ${line.product.name}`}
                            onClick={() => stepLine(line, 'down')}
                            className="inline-flex size-12 cursor-pointer items-center justify-center rounded-lg border border-border bg-card hover:bg-surface"
                          >
                            <Minus className="size-4" aria-hidden="true" />
                          </button>
                          <span className="min-w-14 text-center text-xs font-bold tabular-nums">
                            {formatQuantity(line.line.quantity, line.unit.name)}
                          </span>
                          <button
                            type="button"
                            aria-label={`Tambah ${line.product.name}`}
                            onClick={() => stepLine(line, 'up')}
                            className="inline-flex size-12 cursor-pointer items-center justify-center rounded-lg border border-border bg-card hover:bg-surface"
                          >
                            <Plus className="size-4" aria-hidden="true" />
                          </button>
                        </div>
                        <button
                          type="button"
                          aria-label={`Hapus ${line.product.name}`}
                          onClick={() => setLines(priced.lines.filter((l) => l !== line).map((l) => l.line))}
                          className="inline-flex size-12 cursor-pointer items-center justify-center rounded-lg border border-border bg-card text-destructive hover:bg-surface"
                        >
                          <Trash2 className="size-4" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="space-y-3 border-t bg-surface/60 p-4">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-muted-foreground">Total bill</span>
                    <span className="text-xl font-extrabold tabular-nums text-foreground">
                      {formatRupiah(billDisplayTotal(activeBill) + priced.total)}
                    </span>
                  </div>
                  {count > 0 ? (
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
                      <Button
                        type="button"
                        size="lg"
                        loading={savingBillDraft}
                        disabled={savingBillDraft}
                        onClick={() => void saveBillDraftAdditions()}
                        className="w-full"
                      >
                        Simpan tambahan ({count})
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="lg"
                        disabled={savingBillDraft}
                        onClick={() => setBillDraftLines([])}
                        className="w-full border border-border bg-card text-foreground hover:bg-surface"
                      >
                        Batal
                      </Button>
                    </div>
                  ) : (
                    <Button size="lg" className="w-full" onClick={() => setSelectedBillId(activeBill.id)}>
                      Bayar &amp; tutup bill
                    </Button>
                  )}
                </div>
              </>
            ) : count === 0 ? (
              <div className="flex flex-col items-center gap-2 px-5 py-10 text-center">
                <ShoppingBasket className="size-8 text-muted-foreground/50" aria-hidden="true" />
                <p className="text-sm font-bold text-foreground">Keranjang masih kosong</p>
                <p className="text-xs text-muted-foreground">{say('Ketuk barang di sebelah kiri untuk mulai mencatat penjualan.')}</p>
              </div>
            ) : (
              <>
                <ul className="max-h-[52vh] divide-y overflow-y-auto">
                  {priced.lines.map((line) => (
                    <li key={`${line.line.productId}:${line.line.unitId}`} className="space-y-2 p-4">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-bold text-foreground">{line.product.name}</p>
                          <p className="text-xs text-muted-foreground">
                            {formatRupiah(line.unitPrice)} / {line.unit.name}
                          </p>
                        </div>
                        <p className="shrink-0 text-sm font-extrabold tabular-nums text-foreground">
                          {formatRupiah(line.subtotal)}
                        </p>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            aria-label={`Kurangi ${line.product.name}`}
                            onClick={() => stepLine(line, 'down')}
                            className="inline-flex size-12 cursor-pointer items-center justify-center rounded-lg border border-border bg-card hover:bg-surface"
                          >
                            <Minus className="size-4" aria-hidden="true" />
                          </button>
                          <span className="min-w-16 text-center text-sm font-bold tabular-nums">
                            {formatQuantity(line.line.quantity, line.unit.name)}
                          </span>
                          <button
                            type="button"
                            aria-label={`Tambah ${line.product.name}`}
                            onClick={() => stepLine(line, 'up')}
                            className="inline-flex size-12 cursor-pointer items-center justify-center rounded-lg border border-border bg-card hover:bg-surface"
                          >
                            <Plus className="size-4" aria-hidden="true" />
                          </button>
                        </div>
                        <button
                          type="button"
                          aria-label={`Hapus ${line.product.name}`}
                          onClick={() => setLines(priced.lines.filter((l) => l !== line).map((l) => l.line))}
                          className="inline-flex size-12 cursor-pointer items-center justify-center rounded-lg border border-border bg-card text-destructive hover:bg-surface"
                        >
                          <Trash2 className="size-4" aria-hidden="true" />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>

                <div className="space-y-3 border-t bg-surface/60 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-muted-foreground">Total</span>
                    <span className="text-2xl font-extrabold tracking-tight tabular-nums text-foreground">{formatRupiah(priced.total)}</span>
                  </div>
                  <div className="grid grid-cols-1 gap-2">
                    <Button size="lg" className="w-full" onClick={() => setPaying(true)}>
                      Bayar · {formatRupiah(priced.total)}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="lg"
                      onClick={() => setSavingToBillOpen(true)}
                      className="w-full gap-1.5 border border-border bg-card text-foreground hover:bg-surface"
                    >
                      <ReceiptText aria-hidden className="size-4 text-primary-strong" />
                      Simpan ke bill
                    </Button>
                  </div>
                </div>
              </>
            )}
          </div>
        </aside>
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

      <div
        role="tablist"
        aria-label="Menu kasir"
        className="mb-4 flex w-full flex-wrap items-center gap-1 rounded-xl border border-border bg-card p-1"
      >
        {([
          { id: 'kasir', label: 'Kasir', icon: Calculator, badge: openBills.length > 0 ? `${openBills.length}/${maxBills} bill` : undefined },
          { id: 'histori', label: 'Histori Transaksi', icon: History, badge: todaySalesCount },
        ] as const).map(({ id, label, icon: Icon, badge }) => {
          const active = tab === id;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(id)}
              className={cn(
                'inline-flex min-h-12 flex-1 cursor-pointer items-center justify-center gap-2 rounded-lg px-3.5 py-2 text-xs font-bold transition-colors sm:flex-initial sm:text-sm',
                'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
                active
                  ? 'bg-primary text-primary-foreground shadow-xs'
                  : 'text-muted-foreground hover:bg-surface hover:text-foreground',
              )}
            >
              <Icon className="size-4 shrink-0" aria-hidden="true" />
              <span>{label}</span>
              {badge !== undefined && (typeof badge === 'string' || badge > 0) && (
                <span
                  className={cn(
                    'inline-flex min-w-5 items-center justify-center rounded-full px-1.5 py-0.5 text-[11px] font-bold tabular-nums',
                    active ? 'bg-primary-foreground text-primary-strong' : 'bg-chip text-foreground',
                  )}
                >
                  {badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      <ShiftCard />

      <NoticeBadge message={billNotice} onDismiss={() => setBillNotice('')} />

      {tab === 'histori' ? (
        <PosHistory embedded />
      ) : (
        <>
          {/* Mobile & Tablet Bill Switcher */}
          <div className="mb-4 rounded-2xl border bg-card p-3 shadow-xs lg:hidden">
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold tracking-wide text-muted-foreground uppercase">
                Pesanan / Bill Aktif
              </span>
              {activeBill && (
                <button
                  type="button"
                  onClick={() => setSelectedBillId(activeBill.id)}
                  className="inline-flex min-h-12 cursor-pointer items-center px-1 text-xs font-bold text-primary-strong hover:underline"
                >
                  Detail / Cetak
                </button>
              )}
            </div>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <select
                aria-label="Pilih transaksi atau bill aktif"
                value={activeBillId ?? ''}
                onChange={(e) => {
                  const nextId = e.target.value || null;
                  setActiveBillId(nextId);
                  setBillDraftLines([]);
                }}
                className="min-h-12 w-full min-w-0 cursor-pointer rounded-xl border border-border bg-surface/60 px-3 text-sm font-bold text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 sm:flex-1"
              >
                <option value="">
                  Transaksi Baru{saleLines.length > 0 ? ` (${saleLines.length} item)` : ''}
                </option>
                {openBills.map((bill) => (
                  <option key={bill.id} value={bill.id}>
                    {bill.buyerName} (#{bill.number}) · {formatRupiah(billDisplayTotal(bill))}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={openBills.length >= maxBills}
                title={openBills.length >= maxBills ? `Maksimal ${maxBills} bill terbuka` : 'Buat bill terbuka baru'}
                onClick={() => setBillCatalogMode({ kind: 'new-bill' })}
                className="inline-flex min-h-12 w-full shrink-0 cursor-pointer items-center justify-center gap-1 rounded-xl border border-dashed border-primary/50 bg-card px-3 text-xs font-bold text-primary-strong transition-colors hover:bg-primary-soft/50 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
              >
                <Plus aria-hidden className="size-3.5" />
                <span>Bill ({openBills.length}/{maxBills})</span>
              </button>
            </div>
            {billsFull && (
                <p role="status" className="px-1 pt-1 text-xs font-semibold text-primary-strong">
                  Bill terbuka sudah {maxBills}. Bayar atau batalkan salah satu dulu.
                </p>
              )}
          </div>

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

          {/* Mobile & Tablet Sticky Bottom Cart Bar */}
          {activeBill ? (
            <div className="sticky bottom-16 z-10 mt-4 rounded-2xl border border-border bg-card/95 p-3 shadow-lg backdrop-blur lg:hidden">
              <div className="mb-2 flex items-center justify-between gap-2 px-1">
                <span className="truncate text-xs font-semibold text-muted-foreground">
                  Bill {activeBill.buyerName} (#{activeBill.number})
                </span>
                <span className="shrink-0 text-xl font-extrabold tracking-tight tabular-nums text-foreground">
                  {formatRupiah(billDisplayTotal(activeBill) + priced.total)}
                </span>
              </div>
              {count > 0 ? (
                <Button
                  size="lg"
                  loading={savingBillDraft}
                  disabled={savingBillDraft}
                  onClick={() => void saveBillDraftAdditions()}
                  className="w-full justify-between rounded-xl px-4 shadow-sm"
                >
                  <span>Simpan tambahan ke {activeBill.buyerName}</span>
                  <span className="tabular-nums">{count} item</span>
                </Button>
              ) : (
                <Button
                  size="lg"
                  onClick={() => setSelectedBillId(activeBill.id)}
                  className="w-full justify-between rounded-xl px-4 shadow-sm"
                >
                  <span className="inline-flex items-center gap-2">
                    <ReceiptText aria-hidden className="size-4" />
                    <span>{activeBill.buyerName}</span>
                  </span>
                  <span className="tabular-nums">Bayar · {formatRupiah(billDisplayTotal(activeBill))}</span>
                </Button>
              )}
            </div>
          ) : count > 0 ? (
            <div className="sticky bottom-16 z-10 mt-4 rounded-2xl border border-border bg-card/95 p-3 shadow-lg backdrop-blur lg:hidden">
              <div className="mb-2 flex items-center justify-between gap-2 px-1">
                <span className="text-xs font-semibold text-muted-foreground">{say(`${count} jenis barang`)}</span>
                <span className="text-xl font-extrabold tracking-tight tabular-nums text-foreground">
                  {formatRupiah(priced.total)}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  size="lg"
                  className="min-h-14 flex-1 justify-between gap-2 rounded-xl px-4 shadow-sm"
                  onClick={() => setPaying(true)}
                >
                  <span className="inline-flex shrink-0 items-center gap-2 whitespace-nowrap text-sm font-bold">
                    <ShoppingBasket aria-hidden className="size-4 shrink-0" />
                    <span>Bayar</span>
                  </span>
                  <span className="shrink-0 whitespace-nowrap text-base font-extrabold tabular-nums">
                    {formatRupiah(priced.total)}
                  </span>
                  <span className="sr-only">, {count} jenis</span>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="lg"
                  onClick={() => setSavingToBillOpen(true)}
                  className="min-h-14 shrink-0 gap-1.5 rounded-xl border border-border bg-card px-3.5 text-sm font-bold text-foreground hover:bg-surface"
                >
                  <ReceiptText aria-hidden className="size-4 text-primary-strong" />
                  Bill
                </Button>
              </div>
            </div>
          ) : null}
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
