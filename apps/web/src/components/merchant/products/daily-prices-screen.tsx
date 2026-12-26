'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { useWide } from '@/components/admin/use-wide';
import { ErrorBlock } from '@/components/error-block';
import { Button } from '@/components/ui/button';
import { FieldError } from '@/components/ui/form-controls';
import { NoticeBadge } from '@/components/ui/notice-badge';
import { StatusBlock } from '@/components/ui/status-block';
import { api, errorMessage } from '@/lib/api';
import { changedPrices, checkedCount, initialDrafts, type Drafts } from '@/lib/products/daily-prices';
import { useLoad } from '@/lib/use-load';
import { cn } from '@/lib/utils';
import { PageHeader } from '../page-header';
import { useMerchantStore } from '../merchant-store';
import { dayLabel } from './daily-price-shared';
import { PriceMobileRow } from './price-mobile-row';
import { PriceStats } from './price-stats';
import { PriceTable } from './price-table';
import { PriceToolbar } from './price-toolbar';

export function DailyPricesScreen() {
  const { store, access } = useMerchantStore();
  const wide = useWide();
  const prices = useLoad((signal) => api.request('listDailyPrices', { params: { storeId: store.storeId }, signal }), store.storeId);
  const [drafts, setDrafts] = useState<Drafts>({});
  const [search, setSearch] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<unknown>(null);
  const [savedCount, setSavedCount] = useState<number | null>(null);

  useEffect(() => {
    if (prices.data) setDrafts(initialDrafts(prices.data));
  }, [prices.data]);

  const list = prices.data;
  const changes = list ? changedPrices(list, drafts) : [];
  const filteredItems = useMemo(() => {
    if (!list) return [];
    const needle = search.trim().toLowerCase();
    if (!needle) return list.items;
    return list.items.filter((item) => item.name.toLowerCase().includes(needle) || item.unit.toLowerCase().includes(needle));
  }, [list, search]);

  const update = (fn: (d: Drafts) => Drafts) => {
    setSavedCount(null);
    setDrafts(fn);
  };

  async function save() {
    if (!list || changes.length === 0) return;
    setSaving(true);
    setSaveError(null);
    try {
      const result = await api.request('saveDailyPrices', { params: { storeId: store.storeId }, body: { items: changes } });
      prices.setData(result);
      setSavedCount(changes.length);
    } catch (error) {
      setSaveError(error);
    } finally {
      setSaving(false);
    }
  }

  let body;
  if (prices.error) body = <ErrorBlock error={prices.error} onRetry={prices.reload} retrying={prices.loading} />;
  else if (!list) body = <StatusBlock kind="loading" title="Memuat harga…" />;
  else if (list.items.length === 0) {
    body = (
      <StatusBlock
        kind="empty"
        title="Belum ada barang timbang atau satuan"
        description="Harga harian dipakai untuk barang seperti sayur, daging, atau kangkung per ikat. Barang kemasan memakai harga tetap."
        action={access.canEditProducts && <Button asChild><Link href="/pedagang/produk/baru">Tambah barang</Link></Button>}
      />
    );
  } else {
    const checkedTotal = checkedCount(drafts);
    const uncheckedTotal = Math.max(0, list.items.length - checkedTotal);
    body = (
      <div className="space-y-4">
        <PriceStats total={list.items.length} checkedTotal={checkedTotal} uncheckedTotal={uncheckedTotal} changesCount={changes.length} />

        {!access.canEditProducts && (
          <p className="rounded-2xl border bg-surface/60 px-4 py-3 text-xs text-muted-foreground">
            Hanya lihat. Minta pemilik lapak memberi izin ubah harga.
          </p>
        )}

        <div className="overflow-hidden rounded-2xl border bg-card shadow-card">
          <PriceToolbar
            search={search} onSearchChange={setSearch} showSave={access.canEditProducts && wide}
            changesCount={changes.length} saving={saving} onSave={save}
          />

          {filteredItems.length === 0 ? (
            <div className="p-4">
              <StatusBlock kind="empty" title="Barang tidak ditemukan" description="Coba kata pencarian yang lain." />
            </div>
          ) : wide ? (
            <PriceTable items={filteredItems} drafts={drafts} canEdit={access.canEditProducts} onDrafts={update} />
          ) : (
            <ul className="divide-y">
              {filteredItems.map((item) => (
                <PriceMobileRow
                  key={item.productId}
                  item={item}
                  draft={drafts[item.productId] ?? { price: item.price, checked: item.checkedToday }}
                  editable={access.canEditProducts}
                  onDrafts={update}
                />
              ))}
            </ul>
          )}
        </div>

        {saveError !== null && <FieldError>{errorMessage(saveError)}</FieldError>}
      </div>
    );
  }

  return (
    <main className={cn('w-full', access.canEditProducts && list?.items.length ? 'pb-36 lg:pb-6' : 'pb-24 lg:pb-6')}>
      <NoticeBadge
        message={savedCount !== null && changes.length === 0 ? `${savedCount} harga hari ini tersimpan.` : undefined}
        onDismiss={() => setSavedCount(null)}
      />

      <PageHeader
        title="Harga hari ini"
        subtitle={list ? `Perbarui harga jual harian barang timbang dan satuan · ${dayLabel(list.date)}.` : 'Perbarui harga jual harian barang timbang dan satuan.'}
      />
      {body}

      {access.canEditProducts && list && list.items.length > 0 && !wide && (
        <div className="fixed inset-x-0 bottom-16 z-30 border-t bg-card px-4 py-3 shadow-card">
          <Button className="w-full" size="lg" onClick={save} loading={saving} disabled={changes.length === 0}>
            {changes.length === 0 ? 'Belum ada perubahan' : `Simpan ${changes.length} harga`}
          </Button>
        </div>
      )}
    </main>
  );
}
