'use client';

import { canUse, formatRupiah } from '@bakulanku/shared';
import { Info, PackagePlus, Plus, Receipt, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useId, useMemo, useRef, useState, type FormEvent } from 'react';
import { ErrorBlock } from '@/components/error-block';
import { FormError } from '@/components/form-error';
import { useMerchantStore } from '@/components/merchant/merchant-store';
import { PageHeader } from '@/components/merchant/page-header';
import { UpgradeHint } from '@/components/merchant/upgrade-hint';
import { Button } from '@/components/ui/button';
import { AmountField, RupiahField } from '@/components/ui/form-controls';
import { SearchDropdown } from '@/components/ui/search-dropdown';
import { StatusBlock } from '@/components/ui/status-block';
import { TextField } from '@/components/ui/text-field';
import { api, errorMessage, newIdempotencyKey } from '@/lib/api';
import { storePlan } from '@/lib/merchant/access';
import { todayIsoDate } from '@/lib/merchant/cash';
import {
  buildPurchaseBody,
  emptyLine,
  hasErrors,
  purchasable,
  totalOf,
  validatePurchase,
  type LineForm,
  type PurchaseErrors,
  type PurchaseForm,
} from '@/lib/merchant/purchase';
import { fetchAllProducts } from '@/lib/products/fetch';
import { parseAmountInput } from '@/lib/quantity-input';
import { useHydrated } from '@/lib/use-hydrated';
import { useLoad } from '@/lib/use-load';

const blank = (): PurchaseForm => ({
  supplierId: '',
  newSupplier: '',
  date: todayIsoDate(),
  note: '',
  lines: [emptyLine()],
});

export function NewPurchaseScreen() {
  const router = useRouter();
  const hydrated = useHydrated();
  const formId = useId();
  const { store } = useMerchantStore();
  const allowed = store.permissions.includes('kulakan.catat');
  const inPlan = canUse('purchasing', storePlan(store));
  const enabled = allowed && inPlan;

  const productsLoad = useLoad(
    (signal) => fetchAllProducts(store.storeId, signal),
    enabled ? `${store.storeId}:p` : null,
  );
  const suppliersLoad = useLoad(
    (signal) => api.request('listSuppliers', { params: { storeId: store.storeId }, query: { limit: 100, includeInactive: 'false' }, signal }),
    enabled ? `${store.storeId}:s` : null,
  );

  const products = useMemo(() => purchasable(productsLoad.data ?? []), [productsLoad.data]);
  const suppliers = useMemo(() => suppliersLoad.data?.items ?? [], [suppliersLoad.data?.items]);

  const [form, setForm] = useState<PurchaseForm>(blank);
  const [errors, setErrors] = useState<PurchaseErrors>({ lines: {} });
  const [submitError, setSubmitError] = useState<unknown>(null);
  const [submitting, setSubmitting] = useState(false);
  const keyRef = useRef<string | null>(null);

  const change = (next: PurchaseForm) => {
    keyRef.current = null;
    setForm(next);
    setSubmitError(null);
  };

  const setLine = (index: number, patch: Partial<LineForm>) =>
    change({ ...form, lines: form.lines.map((line, i) => (i === index ? { ...line, ...patch } : line)) });

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const checked = validatePurchase(form, products, todayIsoDate());
    setErrors(checked);
    if (hasErrors(checked) || submitting) return;
    setSubmitting(true);
    setSubmitError(null);
    const key = (keyRef.current ??= newIdempotencyKey());
    try {
      let supplierId = form.supplierId || null;
      if (!supplierId && form.newSupplier.trim()) {
        const typed = form.newSupplier.trim().toLowerCase();
        supplierId = suppliers.find((s) => s.name.trim().toLowerCase() === typed)?.id ?? null;
        if (!supplierId) {
          supplierId = (await api.request('addSupplier', { params: { storeId: store.storeId }, body: { name: form.newSupplier.trim() } })).id;
          suppliersLoad.reload();
        }
        const chosen = supplierId;
        setForm((prev) => ({ ...prev, supplierId: chosen, newSupplier: '' }));
      }
      await api.request('addPurchase', {
        params: { storeId: store.storeId },
        body: buildPurchaseBody(form, supplierId),
        idempotencyKey: key,
      });
      keyRef.current = null;
      router.push('/pedagang/kulakan?saved=1');
    } catch (error) {
      setSubmitError(error);
    } finally {
      setSubmitting(false);
    }
  }

  const total = totalOf(form);
  const productOptions = useMemo(
    () => products.map((p) => ({ value: p.id, label: p.name, hint: `Stok saat ini: ${p.stock ?? '0'} ${p.unit}` })),
    [products],
  );
  const supplierOptions = useMemo(
    () => [{ value: '', label: 'Tanpa pemasok' }, ...suppliers.map((s) => ({ value: s.id, label: s.name }))],
    [suppliers],
  );

  return (
    <main className="flex w-full flex-col gap-5 pb-28 lg:pb-8">
      <PageHeader
        title="Catat kulakan"
        subtitle={`Belanja stok masuk dan hitung harga modal otomatis untuk ${store.name}.`}
        backHref="/pedagang/kulakan"
      />

      {!allowed ? (
        <StatusBlock kind="empty" title="Akses kulakan dibatasi" description="Anda belum punya izin mencatat kulakan. Hubungi pemilik lapak." />
      ) : !inPlan ? (
        <UpgradeHint feature="purchasing" title="Catat kulakan">Catat belanja barang: stok bertambah dan harga modal dihitung otomatis.</UpgradeHint>
      ) : productsLoad.error ? (
        <ErrorBlock error={productsLoad.error} onRetry={productsLoad.reload} retrying={productsLoad.loading} />
      ) : !productsLoad.data ? (
        <StatusBlock kind="loading" title="Memuat daftar barang…" />
      ) : products.length === 0 ? (
        <StatusBlock
          kind="empty"
          title="Belum ada barang yang dicatat stoknya"
          description="Nyalakan pencatatan stok di pengaturan barang terlebih dahulu, lalu catat kulakannya di sini."
        />
      ) : (
        <form id={formId} noValidate onSubmit={submit} className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
          {/* Left column: Purchased items */}
          <div className="space-y-4 lg:col-span-8">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-card px-5 py-4 shadow-card">
              <div className="flex items-center gap-2.5">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary-strong">
                  <PackagePlus aria-hidden className="size-4" />
                </span>
                <div>
                  <h2 className="text-base font-extrabold">Daftar Barang Belanjaan</h2>
                  <p className="text-xs text-muted-foreground">Pilih barang yang dibeli beserta jumlah dan total harganya.</p>
                </div>
              </div>
              <Button
                type="button"
                variant="outline"
                onClick={() => change({ ...form, lines: [...form.lines, emptyLine()] })}
                className="gap-1.5"
              >
                <Plus aria-hidden className="size-4" />
                Tambah barang
              </Button>
            </div>

            {form.lines.map((line, index) => {
              const product = products.find((p) => p.id === line.productId);
              const error = errors.lines[index] ?? {};
              const unitOptions = (product?.units ?? [])
                .filter((u) => u.isActive)
                .map((u) => ({ value: u.isBase ? '' : u.id, label: u.name }));
              const unitLabel = unitOptions.find((o) => o.value === line.unitId)?.label ?? product?.unit ?? '';
              const parsedQty = parseAmountInput(line.quantity, { fractions: product?.kind === 'timbang' });
              const numericQty = parsedQty.ok && parsedQty.value ? Number(parsedQty.value) : 0;
              const unitCostEstimate = numericQty > 0 && line.totalCost && line.totalCost > 0
                ? Math.round(line.totalCost / numericQty)
                : null;

              return (
                <fieldset key={index} className="space-y-4 rounded-2xl border bg-card p-5 shadow-card">
                  <div className="flex items-center justify-between gap-2 border-b pb-3">
                    <legend className="text-xs font-extrabold uppercase tracking-wider text-muted-foreground">
                      Barang {index + 1}
                    </legend>
                    {form.lines.length > 1 ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={`Hapus barang ${index + 1}`}
                        title="Hapus barang ini"
                        onClick={() => change({ ...form, lines: form.lines.filter((_, i) => i !== index) })}
                        className="size-9 text-muted-foreground hover:text-destructive"
                      >
                        <Trash2 aria-hidden className="size-4" />
                      </Button>
                    ) : null}
                  </div>

                  <SearchDropdown
                    label="Barang"
                    value={line.productId}
                    onChange={(value) => setLine(index, { productId: value, unitId: '' })}
                    options={productOptions}
                    placeholder="Pilih barang yang dibeli…"
                    searchPlaceholder="Cari nama barang…"
                    error={error.product}
                  />

                  <div className={product && unitOptions.length > 1 ? 'grid grid-cols-1 gap-4 sm:grid-cols-2' : ''}>
                    {product && unitOptions.length > 1 ? (
                      <SearchDropdown
                        label="Dibeli per"
                        value={line.unitId}
                        onChange={(value) => setLine(index, { unitId: value })}
                        options={unitOptions}
                        placeholder="Pilih satuan…"
                        searchPlaceholder="Cari satuan…"
                      />
                    ) : null}

                    <AmountField
                      label="Jumlah dibeli"
                      value={line.quantity}
                      onChange={(value) => setLine(index, { quantity: value })}
                      unit={unitLabel}
                      fractions={product?.kind === 'timbang'}
                      error={error.quantity}
                    />
                  </div>

                  <RupiahField
                    label="Total harga beli"
                    hint="Harga untuk seluruh jumlah di atas. Harga modal per satuan dihitung otomatis."
                    value={line.totalCost}
                    onChange={(value) => setLine(index, { totalCost: value })}
                    error={error.cost}
                  />

                  {unitCostEstimate !== null && unitLabel ? (
                    <div className="flex items-center justify-between rounded-xl bg-surface px-3.5 py-2.5 text-xs">
                      <span className="font-semibold text-muted-foreground">Perkiraan modal per {unitLabel}</span>
                      <span className="font-extrabold tabular-nums text-foreground">
                        {formatRupiah(unitCostEstimate)} / {unitLabel}
                      </span>
                    </div>
                  ) : null}
                </fieldset>
              );
            })}

            {errors.form ? <FormError message={errors.form} /> : null}
          </div>

          {/* Right column: Purchase metadata & summary */}
          <aside className="space-y-4 lg:sticky lg:top-6 lg:col-span-4">
            <section aria-labelledby="info-kulakan" className="space-y-4 rounded-2xl border bg-card p-5 shadow-card">
              <div className="flex items-center gap-2 border-b pb-3">
                <Receipt aria-hidden className="size-4 text-primary-strong" />
                <h2 id="info-kulakan" className="text-base font-extrabold">Informasi Kulakan</h2>
              </div>

              <TextField
                subtle
                type="date"
                label="Tanggal belanja"
                max={todayIsoDate()}
                value={form.date}
                error={errors.date}
                onChange={(event) => change({ ...form, date: event.target.value })}
              />

              <SearchDropdown
                label="Pemasok (opsional)"
                value={form.supplierId}
                onChange={(value) => change({ ...form, supplierId: value })}
                options={supplierOptions}
                placeholder="Tanpa pemasok"
                searchPlaceholder="Cari nama pemasok…"
              />

              {!form.supplierId ? (
                <TextField
                  subtle
                  label="Atau pemasok baru"
                  optional
                  placeholder="Contoh: Pak Haji"
                  value={form.newSupplier}
                  onChange={(event) => change({ ...form, newSupplier: event.target.value })}
                />
              ) : null}

              <TextField
                subtle
                label="Catatan"
                optional
                placeholder="Contoh: Belanja pasar subuh"
                value={form.note}
                onChange={(event) => change({ ...form, note: event.target.value })}
              />
            </section>

            <section aria-labelledby="ringkasan-kulakan" className="space-y-4 rounded-2xl border bg-card p-5 shadow-card">
              <h2 id="ringkasan-kulakan" className="text-base font-extrabold">Ringkasan Belanja</h2>
              <dl className="divide-y text-sm">
                <div className="flex items-center justify-between py-2 first:pt-0">
                  <dt className="text-muted-foreground">Jumlah barang</dt>
                  <dd className="font-bold tabular-nums">{form.lines.length} item</dd>
                </div>
                <div className="flex items-center justify-between py-2 last:pb-0">
                  <dt className="font-bold text-foreground">Total kulakan</dt>
                  <dd className="text-lg font-extrabold tabular-nums text-primary-strong">{formatRupiah(total)}</dd>
                </div>
              </dl>

              <div className="flex items-start gap-2 rounded-xl bg-surface p-3 text-xs leading-relaxed text-muted-foreground">
                <Info aria-hidden className="mt-0.5 size-4 shrink-0 text-primary-strong" />
                <span>Stok bertambah otomatis, harga modal dihitung ulang, dan uang keluar dicatat di buku kas.</span>
              </div>

              {submitError ? <FormError message={errorMessage(submitError)} /> : null}

              <div className="hidden grid-cols-2 gap-2.5 lg:grid">
                <Button type="button" variant="outline" asChild disabled={submitting}>
                  <Link href="/pedagang/kulakan">Batal</Link>
                </Button>
                <Button type="submit" loading={submitting} disabled={!hydrated}>
                  Simpan kulakan
                </Button>
              </div>
            </section>
          </aside>
        </form>
      )}

      {enabled && products.length > 0 && (
        <div className="fixed inset-x-0 bottom-16 z-30 border-t bg-card/95 px-4 py-3 shadow-card backdrop-blur lg:hidden">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs text-muted-foreground">Total ({form.lines.length} barang)</p>
              <p className="truncate text-base font-extrabold tabular-nums text-foreground">{formatRupiah(total)}</p>
            </div>
            <Button type="submit" form={formId} loading={submitting} disabled={!hydrated} className="shrink-0">
              Simpan kulakan
            </Button>
          </div>
        </div>
      )}
    </main>
  );
}
