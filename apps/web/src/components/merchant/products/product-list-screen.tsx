'use client';

import { ChevronRight, Plus, Tags } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { ErrorBlock } from '@/components/error-block';
import { ProductPhoto } from '@/components/product-photo';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ChoiceChips } from '@/components/ui/form-controls';
import { StatusBlock } from '@/components/ui/status-block';
import { TextField } from '@/components/ui/text-field';
import { fetchCatalog } from '@/lib/products/fetch';
import { photoUrl } from '@/lib/products/photo';
import {
  KIND_LABELS, filterProducts, formatStockAmount, groupByCategory, priceLabel, stockLevel, type CategoryFilter, type Product,
} from '@/lib/products/list';
import { useLoad } from '@/lib/use-load';
import { cn } from '@/lib/utils';
import { PageHeader } from '../page-header';
import { useMerchantStore } from '../merchant-store';

const STOCK_BADGES = {
  habis: { label: 'Stok habis', tone: 'warning' },
  menipis: { label: 'Stok menipis', tone: 'warning' },
} as const;

function ProductRow({ product, lowStockAlert, storeId }: { product: Product; lowStockAlert: boolean; storeId: string }) {
  const level = stockLevel(product, { lowStockAlert });
  return (
    <li>
      <Link
        href={`/pedagang/produk/${product.id}`}
        className={cn(
          'flex min-h-16 items-center gap-3 rounded-lg border p-3 focus-visible:outline-2 focus-visible:outline-ring',
          // Dimmed without opacity, so the text keeps its contrast.
          product.isActive ? 'bg-card' : 'border-dashed bg-muted text-muted-foreground',
        )}
      >
        <ProductPhoto url={product.photoId ? photoUrl(storeId, product.id, product.photoId) : null} name={product.name} className="size-14" />
        <div className="min-w-0 flex-1">
          <p className="font-bold break-words">{product.name}</p>
          <p className="text-sm text-muted-foreground">
            {priceLabel(product)}
            {product.stock !== null && <> · Stok {formatStockAmount(product.stock, product.unit)}</>}
          </p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            <Badge tone="outline">{KIND_LABELS[product.kind]}</Badge>
            {!product.isActive && <Badge>Nonaktif</Badge>}
            {!product.inStock && !product.tracksStock && <Badge tone="warning">Kosong</Badge>}
            {level && level !== 'aman' && <Badge tone={STOCK_BADGES[level].tone}>{STOCK_BADGES[level].label}</Badge>}
          </div>
        </div>
        <ChevronRight aria-hidden className="size-5 shrink-0 text-muted-foreground" />
      </Link>
    </li>
  );
}

export function ProductListScreen() {
  const { store, access } = useMerchantStore();
  const catalog = useLoad((signal) => fetchCatalog(store.storeId, signal), store.storeId);
  const [q, setQ] = useState('');
  const [categoryId, setCategoryId] = useState<CategoryFilter>('semua');

  const products = catalog.data?.products ?? [];
  const activeCount = products.filter((p) => p.isActive).length;
  const atLimit = access.productLimit !== null && activeCount >= access.productLimit;
  const canAdd = access.canEditProducts && !atLimit;
  const addButton = canAdd && (
    <Button asChild>
      <Link href="/pedagang/produk/baru"><Plus aria-hidden />Tambah</Link>
    </Button>
  );

  let body;
  if (catalog.error) body = <ErrorBlock error={catalog.error} onRetry={catalog.reload} retrying={catalog.loading} />;
  else if (!catalog.data) body = <StatusBlock kind="loading" title="Memuat barang…" />;
  else if (products.length === 0) {
    body = (
      <StatusBlock
        kind="empty"
        title="Belum ada barang"
        description={access.canEditProducts ? 'Tambahkan barang yang Anda jual. Harga bisa diubah kapan saja.' : 'Pemilik lapak belum menambahkan barang.'}
        action={canAdd && <Button asChild><Link href="/pedagang/produk/baru"><Plus aria-hidden />Tambah barang</Link></Button>}
      />
    );
  } else {
    const { categories } = catalog.data;
    const used = categories.filter((c) => products.some((p) => p.categoryId === c.id));
    const filters = [
      { value: 'semua', label: 'Semua' },
      ...used.map((c) => ({ value: c.id, label: c.name })),
      ...(products.some((p) => !p.categoryId) ? [{ value: 'tanpa', label: 'Tanpa kategori' }] : []),
    ];
    const groups = groupByCategory(filterProducts(products, { q, categoryId }), categories);
    const hasDailyPrices = products.some((p) => p.isActive && p.kind !== 'kemasan');
    body = (
      <div className="flex flex-col gap-4">
        {hasDailyPrices && (
          <Link
            href="/pedagang/produk/harga"
            className="flex min-h-16 items-center gap-3 rounded-lg bg-primary-soft p-3 text-primary-strong focus-visible:outline-2 focus-visible:outline-ring"
          >
            <Tags aria-hidden className="size-6 shrink-0" />
            <span className="flex-1">
              <span className="block font-bold">Harga hari ini</span>
              <span className="text-sm">Cek harga barang timbang dan satuan</span>
            </span>
            <ChevronRight aria-hidden className="size-5 shrink-0" />
          </Link>
        )}
        <TextField label="Cari barang" type="search" value={q} onChange={(event) => setQ(event.target.value)} placeholder="Misal: cabai" />
        {filters.length > 2 && (
          <ChoiceChips legend="Kategori" name="kategori" options={filters} value={categoryId} onChange={setCategoryId} />
        )}
        {groups.length === 0 ? (
          <StatusBlock kind="empty" title="Tidak ada barang yang cocok" description="Coba kata lain atau pilih kategori Semua." />
        ) : groups.map((group) => (
          <section key={group.key} aria-labelledby={`grup-${group.key}`} className="flex flex-col gap-2">
            <h2 id={`grup-${group.key}`} className="text-lg font-extrabold">{group.title}</h2>
            <ul className="flex flex-col gap-2">
              {group.items.map((p) => <ProductRow key={p.id} product={p} lowStockAlert={access.lowStockAlert} storeId={store.storeId} />)}
            </ul>
          </section>
        ))}
      </div>
    );
  }

  return (
    <main className="mx-auto max-w-md px-4 pb-24">
      <PageHeader title="Produk" subtitle={store.name} action={catalog.data && products.length > 0 && addButton} />
      {access.productLimit !== null && catalog.data && (
        <p className={cn('mb-3 text-sm', atLimit ? 'font-semibold text-primary-strong' : 'text-muted-foreground')}>
          {activeCount} dari {access.productLimit} barang aktif.
          {atLimit && access.canEditProducts && ' Batas paket Pemula sudah penuh: nonaktifkan barang yang jarang laku, atau naikkan paket.'}
        </p>
      )}
      {body}
    </main>
  );
}
