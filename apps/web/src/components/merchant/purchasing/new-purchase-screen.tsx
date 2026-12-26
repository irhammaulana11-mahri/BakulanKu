'use client';

import { canUse } from '@bakulanku/shared';
import { useRouter } from 'next/navigation';
import { useId, useMemo, useRef, useState, type FormEvent } from 'react';
import { ErrorBlock } from '@/components/error-block';
import { FormError } from '@/components/form-error';
import { useMerchantStore } from '@/components/merchant/merchant-store';
import { PageHeader } from '@/components/merchant/page-header';
import { UpgradeHint } from '@/components/merchant/upgrade-hint';
import { StatusBlock } from '@/components/ui/status-block';
import { api, newIdempotencyKey } from '@/lib/api';
import { storePlan } from '@/lib/merchant/access';
import { todayIsoDate } from '@/lib/merchant/cash';
import { buildPurchaseBody, emptyLine, hasErrors, purchasable, totalOf, validatePurchase, type LineForm, type PurchaseErrors, type PurchaseForm } from '@/lib/merchant/purchase';
import { fetchAllProducts } from '@/lib/products/fetch';
import { useHydrated } from '@/lib/use-hydrated';
import { useLoad } from '@/lib/use-load';
import { NewPurchaseHeader } from './new-purchase-header';
import { PurchaseInfoCard } from './purchase-info-card';
import { PurchaseLineFields } from './purchase-line-fields';
import { PurchaseMobileBar } from './purchase-mobile-bar';
import { PurchaseSummaryCard } from './purchase-summary-card';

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
            <NewPurchaseHeader onAdd={() => change({ ...form, lines: [...form.lines, emptyLine()] })} />

            {form.lines.map((line, index) => (
              <PurchaseLineFields
                key={index} index={index} line={line} error={errors.lines[index] ?? {}} canRemove={form.lines.length > 1}
                products={products} productOptions={productOptions} onPatch={setLine}
                onRemove={(at) => change({ ...form, lines: form.lines.filter((_, i) => i !== at) })}
              />
            ))}

            {errors.form ? <FormError message={errors.form} /> : null}
          </div>

          {/* Right column: Purchase metadata & summary */}
          <aside className="space-y-4 lg:sticky lg:top-6 lg:col-span-4">
            <PurchaseInfoCard form={form} errors={errors} supplierOptions={supplierOptions} change={change} />

            <PurchaseSummaryCard lineCount={form.lines.length} total={total} submitError={submitError} submitting={submitting} hydrated={hydrated} />
          </aside>
        </form>
      )}

      {enabled && products.length > 0 && (
        <PurchaseMobileBar formId={formId} lineCount={form.lines.length} total={total} submitting={submitting} hydrated={hydrated} />
      )}
    </main>
  );
}
