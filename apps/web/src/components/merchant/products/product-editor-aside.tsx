'use client';

import { formatRupiah } from '@bakulanku/shared';
import { Eye, Tag } from 'lucide-react';
import Link from 'next/link';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { FieldError, SwitchField } from '@/components/ui/form-controls';
import { SearchDropdown } from '@/components/ui/search-dropdown';
import { errorMessage } from '@/lib/api';
import { baseUnitChoices, type ProductForm } from '@/lib/products/form';
import type { Category, Product } from '@/lib/products/list';
import { useSay } from '../merchant-store';
import type { SetProductForm } from './product-form-parts';
import { ProductThumbnail } from './product-thumbnail';

/** Right column before a kind is chosen: a short guide and an example card. */
export function ProductGuideAside() {
  const say = useSay();
  return (
    <aside className="space-y-5 lg:col-span-5">
      <section className="space-y-4 rounded-2xl border bg-card p-5 shadow-card">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-extrabold">Langkah 1 dari 2</h2>
          <Badge tone="outline">{say('Pilih jenis barang')}</Badge>
        </div>
        <p className="text-sm leading-relaxed text-muted-foreground">
          {say('Pilih salah satu jenis barang di sebelah kiri untuk membuka isian nama, satuan, harga, dan stok.')}
        </p>
        <ul className="space-y-2.5 text-xs leading-relaxed text-muted-foreground">
          <li className="rounded-xl bg-surface p-3">
            <strong className="block text-foreground">Timbang</strong>
            Cocok untuk barang kiloan/ons yang harganya bisa naik turun setiap hari.
          </li>
          <li className="rounded-xl bg-surface p-3">
            <strong className="block text-foreground">Satuan atau ikat</strong>
            Cocok untuk sayur per ikat, kelapa per butir, atau barang tanpa timbangan.
          </li>
          <li className="rounded-xl bg-surface p-3">
            <strong className="block text-foreground">Kemasan</strong>
            Harga tetap dan stok otomatis dicatat setiap kali transaksi.
          </li>
        </ul>
      </section>

      <section aria-label="Contoh pratinjau katalog" className="space-y-3 rounded-2xl border border-dashed bg-card/70 p-5">
        <div className="flex items-center gap-2">
          <Eye aria-hidden className="size-4 text-muted-foreground" />
          <h2 className="text-sm font-extrabold text-muted-foreground">Contoh Tampilan di Katalog</h2>
        </div>
        <div className="rounded-xl border bg-surface/80 p-4">
          <div className="flex items-center justify-between gap-2">
            <p className="font-bold text-muted-foreground">{say('Nama barang Anda')}</p>
            <Badge tone="outline">Jenis</Badge>
          </div>
          <p className="mt-2 text-base font-extrabold tabular-nums text-muted-foreground">
            Rp 0 <span className="text-xs font-normal">/ satuan</span>
          </p>
        </div>
      </section>
    </aside>
  );
}

export type SaveState = {
  hasErrors: boolean;
  saveError: unknown;
  saving: 'simpan' | 'lagi' | null;
  onSave: () => void;
};

/** Right column once a kind is chosen: category and status, live preview, and desktop save buttons. */
export function ProductSettingsAside({ form, setForm, categories, product, editing, tobacco, save }: {
  form: ProductForm;
  setForm: SetProductForm;
  categories: Category[];
  product: Product | null;
  editing: boolean;
  tobacco: boolean;
  save: SaveState;
}) {
  const say = useSay();
  const { hasErrors, saveError, saving, onSave } = save;
  const categoryOptions = [
    { value: '', label: 'Tanpa kategori' },
    ...categories.map((c) => ({ value: c.id, label: c.isTobacco ? `${c.name} (hanya kasir)` : c.name })),
  ];
  const selectedCategoryName = categories.find((c) => c.id === form.categoryId)?.name;
  return (
    <aside className="space-y-5 lg:sticky lg:top-20 lg:col-span-5">
      <section className="space-y-4 rounded-2xl border bg-card p-5 shadow-card">
        <div className="flex items-center gap-2">
          <Tag aria-hidden className="size-4 text-primary-strong" />
          <h2 className="text-base font-extrabold">Kategori &amp; Status</h2>
        </div>
        <SearchDropdown
          label="Kategori"
          value={form.categoryId}
          options={categoryOptions}
          placeholder="Tanpa kategori"
          searchPlaceholder="Cari kategori…"
          onChange={(categoryId) => setForm((f) => {
            const next = categories.find((c) => c.id === categoryId);
            const nextTobacco = Boolean(next?.isTobacco || product?.isTobacco);
            const units = baseUnitChoices(f.kind!, nextTobacco);
            return { ...f, categoryId, unit: !editing && nextTobacco && !units.includes(f.unit) ? units[0]! : f.unit };
          })}
        />
        {tobacco && (
          <p className="rounded-xl bg-primary-soft p-3 text-xs font-semibold leading-relaxed text-primary-strong">
            Rokok hanya dijual lewat kasir (tatap muka): tidak tampil di toko online dan tidak bisa dipesan. Satuannya hanya bungkus, slop, atau dus.
          </p>
        )}
        {editing && (
          <div className="space-y-3 border-t pt-3">
            <SwitchField
              label="Tampil dan dijual"
              description="Matikan untuk barang yang tidak dijual lagi. Datanya tetap tersimpan."
              checked={form.isActive}
              onChange={(isActive) => setForm((f) => ({ ...f, isActive }))}
            />
            {!form.tracksStock && form.kind !== 'kemasan' && (
              <SwitchField
                label="Barang sedang ada"
                description="Matikan bila barang sedang kosong, agar pembeli tidak memesannya."
                checked={form.inStock}
                onChange={(inStock) => setForm((f) => ({ ...f, inStock }))}
              />
            )}
          </div>
        )}
      </section>

      {/* Live Catalog Preview */}
      <section aria-label="Pratinjau katalog" className="space-y-3 rounded-2xl border bg-card p-5 shadow-card">
        <div className="flex items-center gap-2">
          <Eye aria-hidden className="size-4 text-primary-strong" />
          <h2 className="text-base font-extrabold">Pratinjau di Katalog</h2>
        </div>
        <div className="flex items-start gap-3 rounded-xl border bg-surface p-4">
          <ProductThumbnail
            url={null}
            name={form.name.trim() || say('Nama barang Anda')}
            muted={!form.isActive}
            className="size-12 rounded-xl text-sm"
          />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-extrabold break-words">{form.name.trim() || say('Nama barang Anda')}</p>
              <Badge tone={tobacco ? 'warning' : 'success'}>
                {tobacco ? 'Hanya kasir' : form.kind === 'kemasan' ? 'Kemasan' : 'Harian'}
              </Badge>
            </div>
            {selectedCategoryName && (
              <p className="mt-0.5 text-xs text-muted-foreground">{selectedCategoryName}</p>
            )}
            <p className="mt-2 text-lg font-extrabold tabular-nums text-primary-strong">
              {form.price !== null ? formatRupiah(form.price) : 'Rp 0'}{' '}
              <span className="text-xs font-normal text-muted-foreground">/ {form.unit || 'satuan'}</span>
            </p>
          </div>
        </div>
      </section>

      {/* Save Actions (Desktop/Tablet; mobile uses sticky bottom bar) */}
      <section className="hidden flex-col gap-3 rounded-2xl border bg-card p-5 shadow-card lg:flex">
        {hasErrors && <FieldError>Periksa lagi isian yang ditandai.</FieldError>}
        {saveError !== null && <FieldError>{errorMessage(saveError)}</FieldError>}
        <div className="grid grid-cols-2 gap-2.5">
          <Button type="button" variant="outline" asChild disabled={saving !== null}>
            <Link href="/pedagang/produk">Batal</Link>
          </Button>
          <Button type="submit" loading={saving === 'simpan'} disabled={saving !== null} onClick={onSave}>
            {say('Simpan barang')}
          </Button>
        </div>
      </section>
    </aside>
  );
}

/** Sticky save bar for phones (the desktop buttons live in the settings aside). */
export function ProductMobileSaveBar({ hasErrors, saveError, saving, onSave }: SaveState) {
  const say = useSay();
  return (
    <div className="fixed inset-x-0 bottom-16 z-30 flex flex-col gap-2 border-t bg-card/95 px-4 py-3 shadow-card backdrop-blur lg:hidden">
      {hasErrors && <FieldError>Periksa lagi isian yang ditandai.</FieldError>}
      {saveError !== null && <FieldError>{errorMessage(saveError)}</FieldError>}
      <div className="grid grid-cols-2 gap-2.5">
        <Button type="button" variant="outline" asChild disabled={saving !== null}>
          <Link href="/pedagang/produk">Batal</Link>
        </Button>
        <Button type="submit" loading={saving === 'simpan'} disabled={saving !== null} onClick={onSave}>
          {say('Simpan barang')}
        </Button>
      </div>
    </div>
  );
}
