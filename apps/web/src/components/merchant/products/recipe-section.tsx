'use client';

import { formatRupiah } from '@bakulanku/shared';
import { ChevronDown, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { ErrorBlock } from '@/components/error-block';
import { FormError } from '@/components/form-error';
import { Button } from '@/components/ui/button';
import { SelectField } from '@/components/ui/select-field';
import { StatusBlock } from '@/components/ui/status-block';
import { TextField } from '@/components/ui/text-field';
import { api, errorMessage } from '@/lib/api';
import { fetchAllProducts } from '@/lib/products/fetch';
import type { Product } from '@/lib/products/list';
import { formatMargin, parseRecipeAmount } from '@/lib/recipe';
import { useLoad } from '@/lib/use-load';
import { cn } from '@/lib/utils';
import { useMerchantStore } from '../merchant-store';

type Row = { ingredientId: string; name: string; unit: string; text: string; error?: string };

const toText = (quantity: string) => quantity.replace('.', ',');

/** What goes into one portion of a menu: the stock of these ingredients drops when the menu sells. Collapsed until opened. */
export function RecipeSection({ product }: { product: Product }) {
  const { store, access } = useMerchantStore();
  const [open, setOpen] = useState(false);
  const params = { storeId: store.storeId, productId: product.id };
  const recipe = useLoad((signal) => api.request('getRecipe', { params, signal }), open ? product.id : null);
  const ingredients = useLoad((signal) => fetchAllProducts(store.storeId, signal, 'ingredient'), open ? store.storeId : null);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [adding, setAdding] = useState('');
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState('');
  const [savedCost, setSavedCost] = useState<{ cost: number | null } | null>(null);

  const current: Row[] | null = rows ?? (recipe.data
    ? recipe.data.items.map((item) => ({ ingredientId: item.ingredientId, name: item.ingredientName, unit: item.unit, text: toText(item.quantity) }))
    : null);
  const available = (ingredients.data ?? []).filter((i) => i.isActive && i.isIngredient && !current?.some((row) => row.ingredientId === i.id));
  const cost = savedCost ? savedCost.cost : recipe.data?.estimatedCost ?? null;
  const canEdit = access.canEditProducts;
  const ownStock = product.tracksStock && product.kind !== 'kemasan';

  const update = (next: Row[]) => {
    setRows(next);
    setSavedCost(null);
  };

  async function save() {
    if (!current) return;
    const checked = current.map((row) => {
      const parsed = parseRecipeAmount(row.text, row.unit);
      return { row, parsed };
    });
    if (checked.some(({ parsed }) => !parsed.ok)) {
      update(checked.map(({ row, parsed }) => ({ ...row, error: parsed.ok ? undefined : parsed.error })));
      return;
    }
    setSaving(true);
    setFailure('');
    try {
      const saved = await api.request('setRecipe', {
        params,
        body: { items: checked.map(({ row, parsed }) => ({ ingredientId: row.ingredientId, quantity: parsed.ok ? parsed.value : '' })) },
      });
      setRows(saved.items.map((item) => ({ ingredientId: item.ingredientId, name: item.ingredientName, unit: item.unit, text: toText(item.quantity) })));
      setSavedCost({ cost: saved.estimatedCost });
    } catch (error) {
      setFailure(errorMessage(error));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section aria-labelledby="resep-judul" className="rounded-2xl border bg-card p-5 shadow-card">
      <h2 id="resep-judul" className="text-base font-extrabold sm:text-lg">
        <button
          type="button"
          aria-expanded={open}
          aria-controls="resep-isi"
          onClick={() => setOpen((v) => !v)}
          className="flex min-h-12 w-full cursor-pointer items-center justify-between gap-3 text-left focus-visible:outline-2 focus-visible:outline-ring"
        >
          <span>Resep &amp; bahan baku{product.recipeCount > 0 && <span className="font-semibold text-muted-foreground"> · {product.recipeCount} bahan</span>}</span>
          <ChevronDown aria-hidden className={cn('size-5 shrink-0 transition-transform', open && 'rotate-180')} />
        </button>
      </h2>

      {open && (
        <div id="resep-isi" className="mt-3 space-y-4">
          {ownStock ? (
            <p className="text-sm text-muted-foreground">
              Menu ini mencatat stoknya sendiri. Matikan “Catat stok barang ini” di atas bila stoknya mau diambil dari bahan resep.
            </p>
          ) : recipe.error ? (
            <ErrorBlock error={recipe.error} onRetry={recipe.reload} retrying={recipe.loading} />
          ) : !current || !ingredients.data ? (
            <StatusBlock kind="loading" title="Memuat resep…" />
          ) : (
            <>
              <p className="text-sm text-muted-foreground">
                Isi bahan untuk satu {product.unit}. Saat menu terjual, stok bahan berkurang sendiri dan modalnya ikut terhitung.
              </p>

              {current.length === 0 && <p className="text-sm font-semibold">Belum ada bahan di resep ini.</p>}
              <ul className="space-y-3">
                {current.map((row, index) => (
                  <li key={row.ingredientId} className="flex items-start gap-2">
                    <TextField
                      className="min-w-0 flex-1"
                      label={`${row.name} (${row.unit})`}
                      inputMode="decimal"
                      autoComplete="off"
                      value={row.text}
                      disabled={!canEdit}
                      hint="Boleh 200 g atau 150 ml."
                      error={row.error}
                      onChange={(event) => update(current.map((r, i) => (i === index ? { ...r, text: event.target.value, error: undefined } : r)))}
                    />
                    {canEdit && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={`Hapus ${row.name} dari resep`}
                        className="mt-8 size-12 shrink-0"
                        onClick={() => update(current.filter((_, i) => i !== index))}
                      >
                        <Trash2 aria-hidden className="size-5" />
                      </Button>
                    )}
                  </li>
                ))}
              </ul>

              {canEdit && (available.length > 0 ? (
                <div className="flex items-end gap-2">
                  <SelectField className="min-w-0 flex-1" label="Tambah bahan" value={adding} onChange={(event) => setAdding(event.target.value)}>
                    <option value="">Pilih bahan baku</option>
                    {available.map((i) => <option key={i.id} value={i.id}>{i.name} ({i.unit})</option>)}
                  </SelectField>
                  <Button
                    type="button"
                    variant="ghost"
                    className="size-12 shrink-0 border border-border bg-card"
                    aria-label="Masukkan bahan ke resep"
                    disabled={!adding}
                    onClick={() => {
                      const item = available.find((i) => i.id === adding);
                      if (!item) return;
                      update([...current, { ingredientId: item.id, name: item.name, unit: item.unit, text: '' }]);
                      setAdding('');
                    }}
                  >
                    <Plus aria-hidden className="size-5" />
                  </Button>
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">
                  {(ingredients.data.length === 0 ? 'Belum ada bahan baku. ' : 'Semua bahan baku sudah masuk resep. ')}
                  Tambah barang baru lalu nyalakan “Tandai sebagai bahan baku”.
                </p>
              ))}

              {current.length > 0 && (
                <div className="rounded-xl bg-surface p-3.5 text-sm">
                  <p className="font-bold">
                    Perkiraan modal per {product.unit}: {cost === null ? 'belum lengkap' : formatRupiah(cost)}
                  </p>
                  {formatMargin(product.price, cost) && <p className="mt-0.5 text-muted-foreground">{formatMargin(product.price, cost)}</p>}
                </div>
              )}

              <FormError message={failure} />
              {canEdit && (
                <Button type="button" loading={saving} onClick={() => void save()} className="w-full sm:w-auto">
                  Simpan resep
                </Button>
              )}
              {savedCost && <p role="status" className="text-sm font-semibold text-success-strong">Resep tersimpan.</p>}
            </>
          )}
        </div>
      )}
    </section>
  );
}
