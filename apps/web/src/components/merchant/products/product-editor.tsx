'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { ConfirmDialog } from '@/components/admin/confirm-dialog';
import { ErrorBlock } from '@/components/error-block';
import { Button } from '@/components/ui/button';
import { NoticeBadge } from '@/components/ui/notice-badge';
import { StatusBlock } from '@/components/ui/status-block';
import { api, errorMessage } from '@/lib/api';
import { fetchCatalog } from '@/lib/products/fetch';
import { photoBody } from '@/lib/products/photo';
import {
  baseUnitChoices, emptyForm, formFromProduct, toCreateBody, toPatchBody,
  validateProductForm, type FormContext, type FormErrors, type ProductForm,
} from '@/lib/products/form';
import type { Category, Product } from '@/lib/products/list';
import { useLoad } from '@/lib/use-load';
import { PageHeader } from '../page-header';
import { noPhotoChange, type PhotoDraft } from './photo-field';
import { ProductGuideAside, ProductMobileSaveBar, ProductSettingsAside } from './product-editor-aside';
import { KindChoice } from './product-form-parts';
import { ProductInfoSection } from './product-info-section';
import { ProductPriceStockSection } from './product-price-stock-section';
import { QrScanDrawer } from './qr-scan-drawer';
import { RecipeSection } from './recipe-section';
import { useMerchantStore, useSay } from '../merchant-store';

function Editor({ categories, product }: { categories: Category[]; product: Product | null }) {
  const say = useSay();
  const { store, access } = useMerchantStore();
  const router = useRouter();
  const [form, setFormState] = useState<ProductForm>(() => (product ? formFromProduct(product) : emptyForm(null)));
  const [errors, setErrors] = useState<FormErrors>({});
  const [saving, setSaving] = useState<'simpan' | 'lagi' | null>(null);
  const [saveError, setSaveError] = useState<unknown>(null);
  const [savedName, setSavedName] = useState<string | null>(null);
  const [photo, setPhoto] = useState<PhotoDraft>(noPhotoChange);
  const [photoFailed, setPhotoFailed] = useState<{ id: string; name: string } | null>(null);

  const category = categories.find((c) => c.id === form.categoryId);
  const tobacco = Boolean(category?.isTobacco || product?.isTobacco);
  const ctx: FormContext = { access, tobacco };
  const setForm = (update: (f: ProductForm) => ProductForm) => {
    setSavedName(null);
    setFormState(update);
  };
  const editing = product !== null;
  const [confirmSave, setConfirmSave] = useState(false);
  const [scanningQr, setScanningQr] = useState(false);

  async function executeSubmit(mode: 'simpan' | 'lagi') {
    setSaving(mode);
    setConfirmSave(false);
    setPhotoFailed(null);
    // The photo is its own request after the product is saved: a photo that fails never loses the product.
    const sendPhoto = async (productId: string) => {
      const params = { storeId: store.storeId, productId };
      if (photo.blob) await api.request('putProductPhoto', { params, body: await photoBody(photo.blob) });
      else if (photo.remove) await api.request('deleteProductPhoto', { params });
    };
    let saved: { id: string; name: string } | null = null;
    try {
      if (product) {
        const patch = toPatchBody(form, product, ctx);
        if (patch) await api.request('updateProduct', { params: { storeId: store.storeId, productId: product.id }, body: patch });
        saved = { id: product.id, name: form.name.trim() || product.name };
        await sendPhoto(product.id);
        router.push(`/pedagang/produk?notice=${encodeURIComponent(`Perubahan ${form.name.trim() || product.name} tersimpan.`)}`);
        return;
      }
      const created = await api.request('createProduct', { params: { storeId: store.storeId }, body: toCreateBody(form, ctx) });
      saved = { id: created.id, name: created.name };
      await sendPhoto(created.id);
      if (mode === 'lagi') {
        // Keep the kind, category and unit: the next product is usually alike.
        setFormState({ ...emptyForm(form.kind), categoryId: form.categoryId, unit: form.unit });
        setPhoto(noPhotoChange);
        setSavedName(created.name);
        window.scrollTo({ top: 0 });
      } else {
        router.push(`/pedagang/produk?notice=${encodeURIComponent(`${created.name} ditambahkan ke katalog.`)}`);
      }
    } catch (error) {
      // Saved, but the photo did not go: say so instead of a failure that hides the save.
      if (saved && (photo.blob || photo.remove)) setPhotoFailed(saved);
      setSaveError(error);
    } finally {
      setSaving(null);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>, mode: 'simpan' | 'lagi') {
    event.preventDefault();
    const found = validateProductForm(form, ctx);
    setErrors(found);
    setSaveError(null);
    if (Object.keys(found).length > 0) return;
    if (editing) {
      setConfirmSave(true);
      return;
    }
    void executeSubmit(mode);
  }

  const hasErrors = Object.keys(errors).length > 0;
  const [nextMode, setNextMode] = useState<'simpan' | 'lagi'>('simpan');
  const save = { hasErrors, saveError, saving, onSave: () => setNextMode('simpan') };

  if (photoFailed) {
    return (
      <section role="alert" className="flex flex-col gap-3 rounded-2xl border-2 border-primary-strong bg-primary-soft p-5">
        <p className="text-lg font-extrabold">{photoFailed.name} sudah tersimpan, tetapi fotonya belum terunggah</p>
        <p>{errorMessage(saveError)}</p>
        <p className="text-sm text-muted-foreground">Barangnya tidak hilang. Foto bisa dicoba lagi.</p>
        {editing ? (
          // Already on this page: a link to it would change nothing, so go back to the form instead.
          <Button size="lg" onClick={() => { setPhotoFailed(null); setSaveError(null); }}>Coba lagi</Button>
        ) : (
          <Button asChild size="lg"><Link href={`/pedagang/produk/${photoFailed.id}/ubah`}>Pasang foto lagi</Link></Button>
        )}
        <Button asChild variant="outline"><Link href="/pedagang/produk">{say('Ke daftar barang')}</Link></Button>
      </section>
    );
  }
  return (
    <form noValidate onSubmit={(event) => void submit(event, nextMode)} className="space-y-5">
      <NoticeBadge message={savedName ? say(`${savedName} tersimpan. Silakan tambah barang berikutnya.`) : undefined} />

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        {/* Left Column: Carded Form Sections */}
        <div className="space-y-5 lg:col-span-7">
          <section className="space-y-4 rounded-2xl border bg-card p-5 shadow-card">
            <KindChoice
              value={form.kind}
              error={errors.kind}
              onChange={(kind) => setForm((f) => ({
                ...f, kind,
                // A new product starts with the usual unit of its kind; an existing one keeps its unit.
                unit: editing ? f.unit : baseUnitChoices(kind, tobacco)[0]!,
                tracksStock: kind === 'kemasan' ? true : editing ? f.tracksStock : false,
              }))}
            />
          </section>

          {form.kind && (
            <ProductInfoSection
              form={form}
              setForm={setForm}
              errors={errors}
              product={product}
              editing={editing}
              tobacco={tobacco}
              storeId={store.storeId}
              photo={photo}
              onPhotoChange={setPhoto}
              busy={saving !== null}
              onScanQr={() => setScanningQr(true)}
            />
          )}

          {form.kind && (
            <ProductPriceStockSection form={form} setForm={setForm} errors={errors} product={product} editing={editing} tobacco={tobacco} />
          )}

          {form.kind && editing && product && !form.isIngredient && <RecipeSection product={product} />}
        </div>


        {/* Right Column: Initial Guide or Category, Live Preview & Actions */}
        {!form.kind ? (
          <ProductGuideAside />
        ) : (
          <ProductSettingsAside
            form={form}
            setForm={setForm}
            categories={categories}
            product={product}
            editing={editing}
            tobacco={tobacco}
            save={save}
          />
        )}
      </div>

      {form.kind && <ProductMobileSaveBar {...save} />}

      <ConfirmDialog
        open={confirmSave}
        title={say("Simpan perubahan barang?")}
        description={say(`Perubahan data ${form.name.trim() || product?.name || say('barang ini')} akan langsung diperbarui di katalog.`)}
        confirmLabel="Ya, simpan"
        cancelLabel="Periksa lagi"
        loading={saving !== null}
        onCancel={() => setConfirmSave(false)}
        onConfirm={() => void executeSubmit('simpan')}
      />

      <QrScanDrawer
        open={scanningQr}
        onOpenChange={setScanningQr}
        onDetected={(code) => setForm((f) => ({ ...f, barcode: code }))}
      />
    </form>
  );
}

/** Add (no productId) or edit a product. */
export function ProductEditor({ productId }: { productId?: string }) {
  const say = useSay();
  const { store } = useMerchantStore();
  const catalog = useLoad((signal) => fetchCatalog(store.storeId, signal), store.storeId);
  const product = productId ? catalog.data?.products.find((p) => p.id === productId) ?? null : null;
  const back = '/pedagang/produk';

  let body;
  if (catalog.error) body = <ErrorBlock error={catalog.error} onRetry={catalog.reload} retrying={catalog.loading} />;
  else if (!catalog.data) body = <StatusBlock kind="loading" title="Memuat…" />;
  else if (productId && !product) body = <StatusBlock kind="error" title={say("Barang tidak ditemukan")} description="Mungkin sudah dihapus dari daftar." />;
  else body = <Editor categories={catalog.data.categories} product={product} />;

  return (
    <main className="w-full pb-28 lg:pb-4">
      <PageHeader
        title={productId ? say('Ubah barang') : say('Tambah barang')}
        subtitle={productId ? say(`Perbarui informasi, harga, dan satuan ${product?.name ?? say('barang')}.`) : say('Tambahkan barang baru ke katalog lapak Anda.')}
        backHref={back}
      />
      {body}
    </main>
  );
}
