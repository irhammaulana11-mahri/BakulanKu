'use client';

import { formatRupiah, type ProductKind } from '@bakulanku/shared';
import { Package, Plus, Scale, Trash2, Carrot } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { ErrorBlock } from '@/components/error-block';
import { Button } from '@/components/ui/button';
import { AmountField, ChoiceChips, FieldError, RupiahField, SelectField, SwitchField } from '@/components/ui/form-controls';
import { StatusBlock } from '@/components/ui/status-block';
import { TextField } from '@/components/ui/text-field';
import { api, errorMessage } from '@/lib/api';
import { fetchCatalog } from '@/lib/products/fetch';
import { photoBody, photoUrl } from '@/lib/products/photo';
import {
  baseUnitChoices, emptyForm, extraUnitChoices, formFromProduct, newUnit, suggestUnitPrice, toCreateBody, toPatchBody,
  validateProductForm, type FormContext, type FormErrors, type ProductForm, type UnitDraft, type WholesaleDraft,
} from '@/lib/products/form';
import type { Category, Product } from '@/lib/products/list';
import { useLoad } from '@/lib/use-load';
import { cn } from '@/lib/utils';
import { PageHeader } from '../page-header';
import { useMerchantStore } from '../merchant-store';
import { UpgradeHint } from '../upgrade-hint';
import { noPhotoChange, PhotoField, type PhotoDraft } from './photo-field';

const KINDS: { value: ProductKind; title: string; text: string; icon: typeof Scale }[] = [
  { value: 'timbang', title: 'Timbang', text: 'Dijual per kg, harganya bisa berubah tiap hari. Misal cabai, daging, beras curah.', icon: Scale },
  { value: 'satuan', title: 'Satuan atau ikat', text: 'Dijual per ikat, butir, atau buah, harganya bisa berubah tiap hari. Misal kangkung, kelapa.', icon: Carrot },
  { value: 'kemasan', title: 'Kemasan', text: 'Harga tetap dan stoknya dicatat. Misal sabun, kopi sachet, minyak 2 liter.', icon: Package },
];
const OTHER = 'lainnya';

function KindChoice({ value, onChange, error }: { value: ProductKind | null; onChange: (kind: ProductKind) => void; error?: string }) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1 text-lg font-extrabold">Jenis barang</legend>
      {KINDS.map(({ value: kind, title, text, icon: Icon }) => (
        <label
          key={kind}
          className={cn(
            'relative flex min-h-16 cursor-pointer items-start gap-3 rounded-lg border-2 p-3',
            'has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring',
            value === kind ? 'border-primary-strong bg-primary-soft' : 'border-border bg-card',
          )}
        >
          <Icon aria-hidden className="mt-0.5 size-6 shrink-0 text-primary-strong" />
          <span className="flex-1">
            <span className="block font-bold">{title}</span>
            <span className="text-sm text-muted-foreground">{text}</span>
          </span>
          <input
            type="radio"
            name="jenis"
            value={kind}
            checked={value === kind}
            onChange={() => onChange(kind)}
            className="absolute -inset-0.5 cursor-pointer appearance-none rounded-lg opacity-0"
          />
        </label>
      ))}
      <FieldError>{error}</FieldError>
    </fieldset>
  );
}

/** Base unit: one tap on a usual unit, or type another one. Tobacco has no free choice. */
function UnitPicker({ form, tobacco, onUnit, error }: { form: ProductForm; tobacco: boolean; onUnit: (unit: string) => void; error?: string }) {
  const choices = baseUnitChoices(form.kind!, tobacco);
  const [other, setOther] = useState(!choices.includes(form.unit) && form.unit !== '');
  const options = [...choices.map((u) => ({ value: u, label: u })), ...(tobacco ? [] : [{ value: OTHER, label: 'Lainnya' }])];
  return (
    <div className="flex flex-col gap-2">
      <ChoiceChips
        legend="Dijual per"
        name="satuan"
        options={options}
        value={other ? OTHER : choices.includes(form.unit) ? form.unit : ''}
        onChange={(choice) => {
          setOther(choice === OTHER);
          onUnit(choice === OTHER ? '' : choice);
        }}
        hint="Satuan terkecil yang dijual. Stok dihitung dalam satuan ini."
        error={other ? undefined : error}
      />
      {other && <TextField label="Nama satuan" value={form.unit} onChange={(e) => onUnit(e.target.value)} error={error} placeholder="Misal: ekor" />}
    </div>
  );
}

function WholesaleFields({ prefix, value, onChange, unit, fractions, errors }: {
  prefix: string;
  value: WholesaleDraft | null;
  onChange: (value: WholesaleDraft | null) => void;
  unit: string;
  fractions: boolean;
  errors: FormErrors;
}) {
  return (
    <div className="flex flex-col gap-3">
      <SwitchField
        label={`Ada harga grosir per ${unit || 'satuan'}`}
        description="Lebih murah bila pembeli mengambil banyak."
        checked={value !== null}
        onChange={(on) => onChange(on ? { price: null, minQuantity: '' } : null)}
      />
      {value && (
        <div className="grid grid-cols-1 gap-3">
          <RupiahField label="Harga grosir" value={value.price} onChange={(price) => onChange({ ...value, price })} error={errors[`${prefix}.price`]} />
          <AmountField
            label="Berlaku mulai beli"
            unit={unit}
            fractions={fractions}
            value={value.minQuantity}
            onChange={(minQuantity) => onChange({ ...value, minQuantity })}
            error={errors[`${prefix}.minQuantity`]}
          />
        </div>
      )}
    </div>
  );
}

function UnitCard({ unit, index, form, ctx, errors, onChange, onRemove }: {
  unit: UnitDraft;
  index: number;
  form: ProductForm;
  ctx: FormContext;
  errors: FormErrors;
  onChange: (unit: UnitDraft) => void;
  onRemove: () => void;
}) {
  const suggestion = suggestUnitPrice(form.price, unit.content);
  const name = unit.name || 'satuan ini';
  return (
    <li className="flex flex-col gap-3 rounded-lg border bg-card p-3">
      <div className="flex items-center gap-2">
        <h3 className="flex-1 font-bold">Satuan {index + 1}</h3>
        <Button type="button" variant="ghost" size="icon" aria-label={`Hapus satuan ${unit.name || index + 1}`} onClick={onRemove}>
          <Trash2 aria-hidden />
        </Button>
      </div>
      <TextField label="Nama satuan" value={unit.name} onChange={(e) => onChange({ ...unit, name: e.target.value })} error={errors[`units.${index}.name`]} />
      <AmountField
        label={`Isi 1 ${name}`}
        unit={form.unit}
        fractions={form.kind === 'timbang'}
        value={unit.content}
        onChange={(content) => onChange({ ...unit, content })}
        error={errors[`units.${index}.content`]}
      />
      <RupiahField label={`Harga per ${name}`} value={unit.price} onChange={(price) => onChange({ ...unit, price })} error={errors[`units.${index}.price`]} />
      {suggestion !== null && suggestion !== unit.price && (
        <Button type="button" variant="outline" onClick={() => onChange({ ...unit, price: suggestion })}>
          Pakai {formatRupiah(suggestion)} ({unit.content || 0} × harga {form.unit})
        </Button>
      )}
      {ctx.access.wholesale && (
        <WholesaleFields
          prefix={`units.${index}.wholesale`}
          value={unit.wholesale}
          onChange={(wholesale) => onChange({ ...unit, wholesale })}
          unit={unit.name}
          fractions={false}
          errors={errors}
        />
      )}
    </li>
  );
}

function ExtraUnits({ form, ctx, errors, setForm }: {
  form: ProductForm;
  ctx: FormContext;
  errors: FormErrors;
  setForm: (update: (form: ProductForm) => ProductForm) => void;
}) {
  const used = new Set([form.unit, ...form.units.map((u) => u.name.trim().toLowerCase())]);
  const add = (name: string, content = '') => setForm((f) => ({
    ...f, units: [...f.units, { ...newUnit(), name, content, price: content ? suggestUnitPrice(f.price, content) : null }],
  }));
  return (
    <section aria-labelledby="satuan-lain" className="flex flex-col gap-3">
      <div>
        <h2 id="satuan-lain" className="text-lg font-extrabold">Satuan lain</h2>
        <p className="text-sm text-muted-foreground">Misal 1 renceng isi 10 sachet, atau 1 dus isi 40 pcs. Stok tetap dihitung per {form.unit || 'satuan dasar'}.</p>
      </div>
      {form.units.length > 0 && (
        <ul className="flex flex-col gap-3">
          {form.units.map((unit, index) => (
            <UnitCard
              key={unit.key}
              unit={unit}
              index={index}
              form={form}
              ctx={ctx}
              errors={errors}
              onChange={(next) => setForm((f) => ({ ...f, units: f.units.map((u) => (u.key === unit.key ? next : u)) }))}
              onRemove={() => setForm((f) => ({ ...f, units: f.units.filter((u) => u.key !== unit.key) }))}
            />
          ))}
        </ul>
      )}
      <div className="flex flex-wrap gap-2" role="group" aria-label="Tambah satuan">
        {extraUnitChoices(ctx.tobacco).filter((u) => !used.has(u.name)).map((u) => (
          <Button key={u.name} type="button" variant="outline" onClick={() => add(u.name, u.content)}>
            <Plus aria-hidden />{u.name}
          </Button>
        ))}
        {!ctx.tobacco && (
          <Button type="button" variant="outline" onClick={() => add('')}><Plus aria-hidden />Satuan lain</Button>
        )}
      </div>
    </section>
  );
}

function Editor({ categories, product }: { categories: Category[]; product: Product | null }) {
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
  const tracked = form.kind === 'kemasan' || form.tracksStock;
  const fractions = form.kind === 'timbang';

  async function submit(event: FormEvent<HTMLFormElement>, mode: 'simpan' | 'lagi') {
    event.preventDefault();
    const found = validateProductForm(form, ctx);
    setErrors(found);
    setSaveError(null);
    setPhotoFailed(null);
    if (Object.keys(found).length > 0) return;
    setSaving(mode);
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
        saved = { id: product.id, name: form.name };
        await sendPhoto(product.id);
        router.push(`/pedagang/produk/${product.id}`);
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
        router.push('/pedagang/produk');
      }
    } catch (error) {
      // Saved, but the photo did not go: say so and keep the person here with the product's link, instead of a failure that hides the save.
      if (saved && (photo.blob || photo.remove)) {
        setPhotoFailed(saved);
        setSaveError(error);
        return;
      }
      setSaveError(error);
    } finally {
      setSaving(null);
    }
  }

  const hasErrors = Object.keys(errors).length > 0;
  const categoryOptions = [
    { value: '', label: 'Tanpa kategori' },
    ...categories.map((c) => ({ value: c.id, label: c.isTobacco ? `${c.name} (hanya kasir)` : c.name })),
  ];
  const [nextMode, setNextMode] = useState<'simpan' | 'lagi'>('simpan');

  if (photoFailed) {
    return (
      <section role="alert" className="flex flex-col gap-3 rounded-lg border-2 border-primary-strong bg-primary-soft p-4">
        <p className="text-lg font-extrabold">{photoFailed.name} sudah tersimpan, tetapi fotonya belum terunggah</p>
        <p>{errorMessage(saveError)}</p>
        <p className="text-sm text-muted-foreground">Barangnya tidak hilang. Foto bisa dicoba lagi.</p>
        {editing ? (
          // Already on this page: a link to it would change nothing, so go back to the form instead.
          <Button size="lg" onClick={() => { setPhotoFailed(null); setSaveError(null); }}>Coba lagi</Button>
        ) : (
          <Button asChild size="lg"><Link href={`/pedagang/produk/${photoFailed.id}/ubah`}>Pasang foto lagi</Link></Button>
        )}
        <Button asChild variant="outline"><Link href="/pedagang/produk">Ke daftar barang</Link></Button>
      </section>
    );
  }

  return (
    <form noValidate onSubmit={(event) => void submit(event, nextMode)} className="flex flex-col gap-5">
      {savedName && (
        <p role="status" className="rounded-lg bg-success-soft p-3 font-semibold text-success-strong">
          {savedName} tersimpan. Silakan tambah barang berikutnya.
        </p>
      )}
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
      {form.kind && (
        <>
          <TextField label="Nama barang" value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} error={errors.name} placeholder="Misal: Sabun Lifebuoy 85 g" />
          <SelectField
            label="Kategori"
            value={form.categoryId}
            options={categoryOptions}
            onChange={(categoryId) => setForm((f) => {
              const next = categories.find((c) => c.id === categoryId);
              const nextTobacco = Boolean(next?.isTobacco || product?.isTobacco);
              const units = baseUnitChoices(f.kind!, nextTobacco);
              return { ...f, categoryId, unit: !editing && nextTobacco && !units.includes(f.unit) ? units[0]! : f.unit };
            })}
          />
          {tobacco && (
            <p className="rounded-lg bg-primary-soft p-3 text-sm font-semibold text-primary-strong">
              Rokok hanya dijual lewat kasir (tatap muka): tidak tampil di toko online dan tidak bisa dipesan. Satuannya hanya bungkus, slop, atau dus.
            </p>
          )}
          {editing ? (
            <p className="text-base"><span className="font-semibold">Dijual per {form.unit}.</span> <span className="text-muted-foreground">Satuan dasar tidak bisa diubah karena stok dihitung dengannya.</span></p>
          ) : (
            <UnitPicker form={form} tobacco={tobacco} onUnit={(unit) => setForm((f) => ({ ...f, unit }))} error={errors.unit} />
          )}
          <RupiahField
            label={form.kind === 'kemasan' ? `Harga jual per ${form.unit || 'satuan'}` : `Harga hari ini per ${form.unit || 'satuan'}`}
            hint={form.kind === 'kemasan' ? undefined : 'Besok bisa diubah cepat di layar Harga hari ini.'}
            value={form.price}
            onChange={(price) => setForm((f) => ({ ...f, price }))}
            error={errors.price}
          />

          {form.kind !== 'kemasan' && (
            <SwitchField
              label="Catat stok barang ini"
              description="Boleh perkiraan. Stok berkurang sendiri saat pesanan selesai."
              checked={form.tracksStock}
              onChange={(tracksStock) => setForm((f) => ({ ...f, tracksStock }))}
            />
          )}
          {tracked && !editing && (
            <AmountField label="Stok awal" unit={form.unit} fractions={fractions} value={form.initialStock}
              onChange={(initialStock) => setForm((f) => ({ ...f, initialStock }))} error={errors.initialStock}
              hint="Jumlah barang yang ada sekarang. Boleh dikosongkan." />
          )}
          {tracked && editing && (
            <p className="text-sm text-muted-foreground">Barang masuk, rusak, atau hitung ulang dicatat dari halaman barang.</p>
          )}
          {tracked && access.lowStockAlert && (
            <AmountField label="Stok minimum" unit={form.unit} fractions={fractions} value={form.minStock}
              onChange={(minStock) => setForm((f) => ({ ...f, minStock }))} error={errors.minStock}
              hint="Barang ditandai “Stok menipis” bila stoknya sampai di angka ini." />
          )}

          {access.wholesale && (
            <WholesaleFields prefix="wholesale" value={form.wholesale} onChange={(wholesale) => setForm((f) => ({ ...f, wholesale }))}
              unit={form.unit} fractions={fractions} errors={errors} />
          )}
          {access.multiUnit ? (
            <ExtraUnits form={form} ctx={ctx} errors={errors} setForm={setForm} />
          ) : (
            <UpgradeHint feature="multi_unit" title="Jual per renceng atau dus, dan harga grosir">
              Satu barang bisa dijual dalam beberapa satuan dengan harga masing-masing.
            </UpgradeHint>
          )}

          {editing && (
            <section aria-labelledby="status-barang" className="flex flex-col gap-3">
              <h2 id="status-barang" className="text-lg font-extrabold">Status</h2>
              <SwitchField label="Tampil dan dijual" description="Matikan untuk barang yang tidak dijual lagi. Datanya tetap tersimpan."
                checked={form.isActive} onChange={(isActive) => setForm((f) => ({ ...f, isActive }))} />
              {!form.tracksStock && form.kind !== 'kemasan' && (
                <SwitchField label="Barang sedang ada" description="Matikan bila barang sedang kosong, agar pembeli tidak memesannya."
                  checked={form.inStock} onChange={(inStock) => setForm((f) => ({ ...f, inStock }))} />
              )}
            </section>
          )}

          <PhotoField
            currentUrl={product?.photoId ? photoUrl(store.storeId, product.id, product.photoId) : null}
            draft={photo}
            onChange={setPhoto}
            disabled={saving !== null}
          />

          <div className="flex flex-col gap-2">
            {hasErrors && <FieldError>Periksa lagi isian yang ditandai.</FieldError>}
            {saveError !== null && <FieldError>{errorMessage(saveError)}</FieldError>}
            <Button type="submit" size="lg" loading={saving === 'simpan'} disabled={saving !== null} onClick={() => setNextMode('simpan')}>
              Simpan barang
            </Button>
            {!editing && (
              <Button type="submit" variant="outline" loading={saving === 'lagi'} disabled={saving !== null} onClick={() => setNextMode('lagi')}>
                Simpan lalu tambah lagi
              </Button>
            )}
          </div>
        </>
      )}
    </form>
  );
}

/** Add (no productId) or edit a product. */
export function ProductEditor({ productId }: { productId?: string }) {
  const { store } = useMerchantStore();
  const catalog = useLoad((signal) => fetchCatalog(store.storeId, signal), store.storeId);
  const product = productId ? catalog.data?.products.find((p) => p.id === productId) ?? null : null;
  const back = productId ? `/pedagang/produk/${productId}` : '/pedagang/produk';

  let body;
  if (catalog.error) body = <ErrorBlock error={catalog.error} onRetry={catalog.reload} retrying={catalog.loading} />;
  else if (!catalog.data) body = <StatusBlock kind="loading" title="Memuat…" />;
  else if (productId && !product) body = <StatusBlock kind="error" title="Barang tidak ditemukan" description="Mungkin sudah dihapus dari daftar." />;
  else body = <Editor categories={catalog.data.categories} product={product} />;

  return (
    <main className="mx-auto max-w-md px-4 pb-28">
      <PageHeader title={productId ? 'Ubah barang' : 'Tambah barang'} subtitle={product?.name} backHref={back} />
      {body}
    </main>
  );
}
