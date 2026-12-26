'use client';

import { Tag } from 'lucide-react';
import { AmountField, RupiahField, SwitchField } from '@/components/ui/form-controls';
import type { FormContext, FormErrors, ProductForm } from '@/lib/products/form';
import type { Product } from '@/lib/products/list';
import { useMerchantStore, useSay } from '../merchant-store';
import { UpgradeHint } from '../upgrade-hint';
import type { SetProductForm } from './product-form-parts';
import { ExtraUnits, WholesaleFields } from './product-unit-fields';
import { ServiceDurationField } from './service-duration-field';

/** Price, stock, wholesale, service duration and extra units. */
export function ProductPriceStockSection({ form, setForm, errors, product, editing, tobacco }: {
  form: ProductForm;
  setForm: SetProductForm;
  errors: FormErrors;
  product: Product | null;
  editing: boolean;
  tobacco: boolean;
}) {
  const say = useSay();
  const { access } = useMerchantStore();
  const ctx: FormContext = { access, tobacco };
  const tracked = form.kind === 'kemasan' || form.tracksStock || form.isIngredient;
  const fractions = form.kind === 'timbang';
  return (
    <section className="space-y-5 rounded-2xl border bg-card p-5 shadow-card">
      <div className="flex items-center gap-2 border-b pb-3">
        <Tag aria-hidden className="size-4 text-primary-strong" />
        <h2 className="text-base font-extrabold sm:text-lg">Harga &amp; Stok</h2>
      </div>
      <SwitchField
        label="Tandai sebagai bahan baku (tidak dijual)"
        description={product && product.recipeCount > 0
          ? 'Barang ini punya resep sendiri, jadi belum bisa dijadikan bahan.'
          : 'Bahan untuk resep menu, misalnya tepung atau susu. Tidak tampil di katalog dan Kasir; stoknya selalu dicatat.'}
        checked={form.isIngredient}
        disabled={Boolean(product && product.recipeCount > 0) || tobacco}
        onChange={(isIngredient) => setForm((f) => ({ ...f, isIngredient, ...(isIngredient ? { serviceDurationHours: '' } : {}) }))}
      />
      {!form.isIngredient && <RupiahField
        label={form.kind === 'kemasan' ? `Harga jual per ${form.unit || 'satuan'}` : `Harga hari ini per ${form.unit || 'satuan'}`}
        hint={form.kind === 'kemasan' ? undefined : 'Besok bisa diubah cepat di layar Harga hari ini.'}
        value={form.price}
        onChange={(price) => setForm((f) => ({ ...f, price }))}
        error={errors.price}
      />}

      {form.kind !== 'kemasan' && !form.isIngredient && (
        <SwitchField
          label={say("Catat stok barang ini")}
          description="Boleh perkiraan. Stok berkurang sendiri saat pesanan selesai."
          checked={form.tracksStock}
          onChange={(tracksStock) => setForm((f) => ({ ...f, tracksStock }))}
        />
      )}
      {tracked && editing && (
        <p className="text-sm text-muted-foreground">Barang masuk, rusak, atau hitung ulang dicatat dari halaman barang.</p>
      )}
      {tracked && (!editing || access.lowStockAlert) && (
        <div className={!editing && access.lowStockAlert ? 'grid grid-cols-1 gap-4 sm:grid-cols-2' : ''}>
          {!editing && (
            <AmountField
              label="Stok awal"
              unit={form.unit}
              fractions={fractions}
              value={form.initialStock}
              onChange={(initialStock) => setForm((f) => ({ ...f, initialStock }))}
              error={errors.initialStock}
              hint="Boleh dikosongkan."
            />
          )}
          {access.lowStockAlert && (
            <AmountField
              label="Stok minimum"
              unit={form.unit}
              fractions={fractions}
              value={form.minStock}
              onChange={(minStock) => setForm((f) => ({ ...f, minStock }))}
              error={errors.minStock}
              hint="Tanda “Stok menipis”."
            />
          )}
        </div>
      )}

      {access.wholesale && !form.isIngredient && (
        <WholesaleFields
          prefix="wholesale"
          value={form.wholesale}
          onChange={(wholesale) => setForm((f) => ({ ...f, wholesale }))}
          unit={form.unit}
          fractions={fractions}
          errors={errors}
        />
      )}
      {!form.isIngredient && (
        <ServiceDurationField form={form} setForm={setForm} errors={errors} hasSavedDuration={product?.serviceDurationHours != null} />
      )}
      {form.isIngredient ? null : access.multiUnit ? (
        <ExtraUnits form={form} ctx={ctx} errors={errors} setForm={setForm} />
      ) : (
        <UpgradeHint feature="multi_unit" title="Jual per renceng atau dus, dan harga grosir">
          {say('Satu barang bisa dijual dalam beberapa satuan dengan harga masing-masing.')}
        </UpgradeHint>
      )}
    </section>
  );
}
