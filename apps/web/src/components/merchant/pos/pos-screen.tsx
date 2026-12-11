'use client';

import { canUse, formatRupiah } from '@bakulanku/shared';
import { History, ShoppingBasket } from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { ErrorBlock } from '@/components/error-block';
import { ProductPhoto } from '@/components/product-photo';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ChoiceChips } from '@/components/ui/form-controls';
import { StatusBlock } from '@/components/ui/status-block';
import { TextField } from '@/components/ui/text-field';
import { addToSale, findByBarcode, isWeighed, priceSale, sellableUnits, unitPrice, unsellableReason, type SaleLine } from '@/lib/pos/sale';
import { filterProducts, type CategoryFilter, type Product } from '@/lib/products/list';
import { fetchCatalog } from '@/lib/products/fetch';
import { photoUrl } from '@/lib/products/photo';
import { useLoad } from '@/lib/use-load';
import { storePlan } from '@/lib/merchant/access';
import { useMerchantStore } from '../merchant-store';
import { PageHeader } from '../page-header';
import { BarcodeScanner } from './barcode-scanner';
import { PosCheckout } from './pos-checkout';
import { PosPicker } from './pos-picker';

function priceLabel(product: Product) {
  const units = sellableUnits(product);
  const base = units.find((u) => u.isBase) ?? units[0];
  if (!base) return 'Belum ada harga';
  return `${formatRupiah(unitPrice(product, base)!)} / ${base.name}`;
}

/** Kasir: the buyer is standing at the stall. Tap goods, take the money, done. Needs a connection: there is no offline sale. */
export function PosScreen() {
  const { store } = useMerchantStore();
  const catalog = useLoad((signal) => fetchCatalog(store.storeId, signal), store.storeId);
  const [lines, setLines] = useState<SaleLine[]>([]);
  const [q, setQ] = useState('');
  const [categoryId, setCategoryId] = useState<CategoryFilter>('semua');
  const [picking, setPicking] = useState<Product | null>(null);
  const [paying, setPaying] = useState(false);
  const [added, setAdded] = useState<string | null>(null);

  const products = catalog.data?.products ?? [];
  const priced = useMemo(() => priceSale(lines, products), [lines, products]);
  const count = priced.lines.length;

  function add(product: Product, unitId: string, quantity: string) {
    const unit = product.units.find((u) => u.id === unitId)!;
    setLines((current) => addToSale(current, product, unit, quantity));
    setAdded(product.name);
    setPicking(null);
  }

  function tap(product: Product) {
    const units = sellableUnits(product);
    const only = units[0]!;
    // One way to sell it and no weight to ask: one tap, one piece.
    if (units.length === 1 && !isWeighed(product, only)) add(product, only.id, '1');
    else setPicking(product);
  }

  const [scanNote, setScanNote] = useState<string | null>(null);

  /** A scanned or typed barcode: the goods go in the sale, or the person is told there are none with that code. */
  function scanned(code: string) {
    const product = findByBarcode(products, code);
    if (!product) { setScanNote(`Tidak ada barang dengan barcode ${code.trim()}.`); return; }
    const reason = unsellableReason(product);
    if (reason) { setScanNote(`${product.name}: ${reason.toLocaleLowerCase('id')}.`); return; }
    setScanNote(null);
    setQ('');
    tap(product);
  }

  let body;
  if (catalog.error) body = <ErrorBlock error={catalog.error} onRetry={catalog.reload} retrying={catalog.loading} />;
  else if (!catalog.data) body = <StatusBlock kind="loading" title="Memuat barang…" />;
  else if (products.length === 0) {
    body = <StatusBlock kind="empty" title="Belum ada barang" description="Tambahkan barang dulu di menu Produk, lalu kembali ke Kasir." />;
  } else {
    const { categories } = catalog.data;
    const used = categories.filter((c) => products.some((p) => p.categoryId === c.id));
    const filters = [{ value: 'semua', label: 'Semua' }, ...used.map((c) => ({ value: c.id, label: c.name }))];
    const shown = filterProducts(products, { q, categoryId }).filter((p) => p.isActive);
    body = (
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          <TextField
            label="Cari barang atau scan barcode"
            type="search"
            value={q}
            onChange={(event) => { setQ(event.target.value); setScanNote(null); }}
            // A barcode scanner types the code and presses Enter.
            onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); if (/^\d{4,}$/.test(q.trim())) scanned(q); } }}
            placeholder="Misal: rokok, gula"
          />
          <BarcodeScanner onScan={scanned} />
          {scanNote && <p role="status" className="text-sm font-semibold text-primary-strong">{scanNote}</p>}
        </div>
        {filters.length > 2 && <ChoiceChips legend="Kategori" name="kategori-kasir" options={filters} value={categoryId} onChange={setCategoryId} />}
        {shown.length === 0 ? (
          <StatusBlock kind="empty" title="Tidak ada barang yang cocok" description="Coba kata lain atau pilih kategori Semua." />
        ) : (
          <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
            {shown.map((product) => {
              const reason = unsellableReason(product);
              return (
                <li key={product.id}>
                  <button
                    type="button"
                    disabled={reason !== null}
                    onClick={() => tap(product)}
                    className="flex h-full min-h-28 w-full cursor-pointer flex-col items-start gap-1.5 rounded-xl border bg-card p-3 text-left transition-colors hover:bg-surface focus-visible:outline-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground"
                  >
                    <ProductPhoto url={product.photoId ? photoUrl(store.storeId, product.id, product.photoId) : null} name={product.name} className="size-14" />
                    <span className="font-bold break-words">{product.name}</span>
                    <span className="text-sm text-muted-foreground">{priceLabel(product)}</span>
                    {reason && <Badge tone="warning">{reason}</Badge>}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    );
  }

  return (
    <main className="mx-auto max-w-4xl px-4 pb-24">
      <PageHeader
        title="Kasir"
        subtitle="Penjualan langsung di lapak"
        backHref="/pedagang/pesanan"
        action={<Button asChild variant="outline"><Link href="/pedagang/kasir/riwayat"><History aria-hidden />Hari ini</Link></Button>}
      />
      <p role="status" className="sr-only">{added ? `${added} ditambahkan` : ''}</p>
      {body}
      {count > 0 && (
        <div className="sticky bottom-20 z-10 mt-4 lg:bottom-4">
          <Button size="lg" className="w-full justify-between shadow-lg" onClick={() => setPaying(true)}>
            <span className="inline-flex items-center gap-2"><ShoppingBasket aria-hidden />{count} jenis barang</span>
            <span className="tabular-nums">{formatRupiah(priced.total)}</span>
          </Button>
        </div>
      )}
      <PosPicker product={picking} onAdd={(unitId, quantity) => picking && add(picking, unitId, quantity)} onClose={() => setPicking(null)} />
      <PosCheckout
        open={paying}
        onOpenChange={setPaying}
        storeId={store.storeId}
        canVoid={store.permissions.includes('pesanan.batalkan')}
        canCredit={store.permissions.includes('bon.kelola') && canUse('customer_credit', storePlan(store))}
        lines={priced.lines}
        total={priced.total}
        onChange={(next) => { setLines(next); if (next.length === 0) setPaying(false); }}
        onDone={() => { setLines([]); setPaying(false); setAdded(null); catalog.reload(); }}
      />
    </main>
  );
}
