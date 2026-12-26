'use client';

import { formatRupiah, LAUNDRY_DURATION_MAX_HOURS, LAUNDRY_DURATION_MIN_HOURS, LAUNDRY_DURATION_PRESETS, type ProductKind } from '@bakulanku/shared';
import { Carrot, Check, ChevronDown, Clock, Eye, Package, Plus, QrCode, Scale, Tag, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { ConfirmDialog } from '@/components/admin/confirm-dialog';
import { ErrorBlock } from '@/components/error-block';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { NoticeBadge } from '@/components/ui/notice-badge';
import { AmountField, FieldError, RupiahField, SwitchField } from '@/components/ui/form-controls';
import { SearchDropdown } from '@/components/ui/search-dropdown';
import { StatusBlock } from '@/components/ui/status-block';
import { TextField } from '@/components/ui/text-field';
import { api, errorMessage } from '@/lib/api';
import { fetchCatalog } from '@/lib/products/fetch';
import { photoBody, photoUrl } from '@/lib/products/photo';
import {
  baseUnitChoices, emptyForm, formFromProduct, newUnit, suggestUnitPrice, toCreateBody, toPatchBody,
  validateProductForm, type FormContext, type FormErrors, type ProductForm, type UnitDraft, type WholesaleDraft,
} from '@/lib/products/form';
import type { Category, Product } from '@/lib/products/list';
import { useLoad } from '@/lib/use-load';
import { cn } from '@/lib/utils';
import { PageHeader } from '../page-header';
import { noPhotoChange, PhotoField, type PhotoDraft } from './photo-field';
import { ProductThumbnail } from './product-thumbnail';
import { QrScanDrawer } from './qr-scan-drawer';
import { RecipeSection } from './recipe-section';
import { useMerchantStore, useSay } from '../merchant-store';
import { UpgradeHint } from '../upgrade-hint';

const KINDS: { value: ProductKind; title: string; text: string; icon: typeof Scale }[] = [
  { value: 'timbang', title: 'Timbang', text: 'Dijual per kg, harganya bisa berubah tiap hari. Misal cabai, daging, beras curah.', icon: Scale },
  { value: 'satuan', title: 'Satuan atau ikat', text: 'Dijual per ikat, butir, atau buah, harganya bisa berubah tiap hari. Misal kangkung, kelapa.', icon: Carrot },
  { value: 'kemasan', title: 'Kemasan', text: 'Harga tetap dan stoknya dicatat. Misal sabun, kopi sachet, minyak 2 liter.', icon: Package },
];
const OTHER = 'lainnya';

function KindChoice({ value, onChange, error }: { value: ProductKind | null; onChange: (kind: ProductKind) => void; error?: string }) {
  const say = useSay();
  return (
    <fieldset className="flex flex-col gap-2.5">
      <legend className="mb-1 text-base font-extrabold sm:text-lg">{say('Jenis barang')}</legend>
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
        {KINDS.map(({ value: kind, title, text, icon: Icon }) => (
          <label
            key={kind}
            className={cn(
              'relative flex min-h-16 cursor-pointer flex-col gap-2 rounded-xl border p-3.5 transition-colors',
              'has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring',
              value === kind ? 'border-primary bg-primary-soft/80 shadow-xs' : 'border-border bg-surface hover:bg-card',
            )}
          >
            <div className="flex items-center gap-2">
              <Icon aria-hidden className="size-5 shrink-0 text-primary-strong" />
              <span className="font-bold">{title}</span>
            </div>
            <span className="text-xs leading-relaxed text-muted-foreground">{text}</span>
            <input
              type="radio"
              name="jenis"
              value={kind}
              checked={value === kind}
              onChange={() => onChange(kind)}
              className="absolute -inset-0.5 cursor-pointer appearance-none rounded-xl opacity-0"
            />
          </label>
        ))}
      </div>
      <FieldError>{error}</FieldError>
    </fieldset>
  );
}

/** Base unit: one tap on a usual unit, or type another one. Tobacco has no free choice. */
function UnitPicker({ form, tobacco, onUnit, error }: { form: ProductForm; tobacco: boolean; onUnit: (unit: string) => void; error?: string }) {
  const choices = baseUnitChoices(form.kind!, tobacco);
  const [other, setOther] = useState(!choices.includes(form.unit) && form.unit !== '');
  const options = [...choices.map((u) => ({ value: u, label: u })), ...(tobacco ? [] : [{ value: OTHER, label: 'Lainnya' }])];
  const selected = other ? OTHER : choices.includes(form.unit) ? form.unit : '';

  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="text-sm font-semibold text-foreground">Dijual per</legend>
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Dijual per">
        {options.map((opt) => {
          const active = selected === opt.value;
          return (
            <button
              key={opt.value}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => {
                setOther(opt.value === OTHER);
                onUnit(opt.value === OTHER ? '' : opt.value);
              }}
              className={cn(
                'inline-flex min-h-12 min-w-12 items-center justify-center gap-1.5 rounded-xl border px-3.5 py-2 text-sm transition-colors',
                active
                  ? 'border-primary bg-primary-soft font-bold text-primary-strong'
                  : 'border-border bg-card font-medium text-foreground hover:bg-surface',
              )}
            >
              {active && <Check aria-hidden className="size-3.5 shrink-0" />}
              {opt.label}
            </button>
          );
        })}
      </div>
      <p className="text-xs text-muted-foreground">Satuan terkecil yang dijual. Stok dihitung dalam satuan ini.</p>
      {!other && <FieldError>{error}</FieldError>}
      {other && (
        <TextField
          subtle
          label="Nama satuan"
          value={form.unit}
          onChange={(e) => onUnit(e.target.value)}
          error={error}
          placeholder="Misal: ekor"
        />
      )}
    </fieldset>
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
        <div className="grid grid-cols-1 gap-4 rounded-xl border bg-surface/60 p-4 sm:grid-cols-2">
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
    <li className="flex flex-col gap-3 rounded-2xl border bg-surface/60 p-4">
      <div className="flex items-center justify-between gap-2 border-b pb-2.5">
        <h3 className="text-xs font-extrabold uppercase tracking-wider text-muted-foreground">Satuan {index + 1}</h3>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={`Hapus satuan ${unit.name || index + 1}`}
          onClick={onRemove}
          className="min-h-12 min-w-12 text-muted-foreground hover:text-destructive"
        >
          <Trash2 aria-hidden className="size-4" />
        </Button>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <TextField
          subtle
          label="Nama satuan"
          value={unit.name}
          onChange={(e) => onChange({ ...unit, name: e.target.value })}
          error={errors[`units.${index}.name`]}
        />
        <AmountField
          label={`Isi 1 ${name}`}
          unit={form.unit}
          fractions={form.kind === 'timbang'}
          value={unit.content}
          onChange={(content) => onChange({ ...unit, content })}
          error={errors[`units.${index}.content`]}
        />
      </div>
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
  const enabled = form.units.length > 0;
  return (
    <section aria-label="Satuan lain" className="flex flex-col gap-3">
      <SwitchField
        label={`Jual dalam satuan lain (selain ${form.unit || 'satuan dasar'})`}
        description={`Misal 1 renceng isi 10 ${form.unit || 'satuan'}, atau 1 dus isi 40 ${form.unit || 'satuan'}. Stok tetap dihitung per ${form.unit || 'satuan dasar'}.`}
        checked={enabled}
        onChange={(on) => setForm((f) => ({ ...f, units: on ? (f.units.length > 0 ? f.units : [newUnit()]) : [] }))}
      />
      {enabled && (
        <div className="space-y-3">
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
          <Button
            type="button"
            variant="outline"
            onClick={() => setForm((f) => ({ ...f, units: [...f.units, newUnit()] }))}
            className="w-full gap-1.5 sm:w-auto"
          >
            <Plus aria-hidden className="size-4" />
            Tambah satuan lain
          </Button>
        </div>
      )}
    </section>
  );
}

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
  const tracked = form.kind === 'kemasan' || form.tracksStock || form.isIngredient;
  const fractions = form.kind === 'timbang';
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
  const categoryOptions = [
    { value: '', label: 'Tanpa kategori' },
    ...categories.map((c) => ({ value: c.id, label: c.isTobacco ? `${c.name} (hanya kasir)` : c.name })),
  ];
  const [nextMode, setNextMode] = useState<'simpan' | 'lagi'>('simpan');

  const selectedCategoryName = categories.find((c) => c.id === form.categoryId)?.name;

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
            <section className="space-y-5 rounded-2xl border bg-card p-5 shadow-card">
              <div className="flex items-center gap-2 border-b pb-3">
                <Package aria-hidden className="size-4 text-primary-strong" />
                <h2 className="text-base font-extrabold sm:text-lg">{say('Informasi & Foto Barang')}</h2>
              </div>
              <TextField
                subtle
                label={say("Nama barang")}
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                error={errors.name}
                placeholder="Misal: Sabun Lifebuoy 85 g"
              />
              <div className="flex flex-col gap-1.5">
                <div className="flex items-end gap-2">
                  <div className="min-w-0 flex-1">
                    <TextField
                      subtle
                      label="Kode Barcode / QR"
                      optional
                      value={form.barcode}
                      onChange={(e) => setForm((f) => ({ ...f, barcode: e.target.value }))}
                      error={errors.barcode}
                      placeholder="Ketik atau pindai kode kemasan"
                      maxLength={64}
                    />
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setScanningQr(true)}
                    className="shrink-0 gap-1.5"
                  >
                    <QrCode aria-hidden className="size-4" />
                    Scan QR
                  </Button>
                </div>
              </div>
              <PhotoField
                currentUrl={product?.photoId ? photoUrl(store.storeId, product.id, product.photoId) : null}
                draft={photo}
                onChange={setPhoto}
                disabled={saving !== null}
              />
              {editing ? (
                <p className="rounded-xl bg-surface p-3 text-sm">
                  <span className="font-semibold">Dijual per {form.unit}.</span>{' '}
                  <span className="text-muted-foreground">Satuan dasar tidak bisa diubah karena stok dihitung dengannya.</span>
                </p>
              ) : (
                <UnitPicker form={form} tobacco={tobacco} onUnit={(unit) => setForm((f) => ({ ...f, unit }))} error={errors.unit} />
              )}
            </section>
          )}

          {form.kind && (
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
                <details
                  open={form.serviceDurationHours !== '' || product?.serviceDurationHours != null}
                  className="group rounded-xl border border-border bg-surface/50"
                >
                  <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-2 px-4 py-2.5 text-sm font-bold text-foreground [&::-webkit-details-marker]:hidden">
                    <span className="inline-flex items-center gap-2">
                      <Clock aria-hidden className="size-4 text-primary-strong" />
                      <span>Durasi layanan (opsional)</span>
                    </span>
                    <ChevronDown aria-hidden className="size-4 text-muted-foreground transition-transform group-open:rotate-180" />
                  </summary>
                  <div className="space-y-3 border-t p-4">
                    <p className="text-xs text-muted-foreground">
                      Khusus jasa seperti laundry: waktu selesai pesanan otomatis dihitung dari jam sekarang ditambah durasi ini.
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {LAUNDRY_DURATION_PRESETS.map((preset) => {
                        const selected = form.serviceDurationHours.trim() === String(preset.hours);
                        return (
                          <button
                            key={preset.hours}
                            type="button"
                            onClick={() => setForm((f) => ({ ...f, serviceDurationHours: String(preset.hours) }))}
                            className={cn(
                              'inline-flex min-h-12 cursor-pointer items-center rounded-xl border px-3 text-xs font-bold transition-colors',
                              selected
                                ? 'border-primary bg-primary text-primary-foreground'
                                : 'border-border bg-card text-foreground hover:bg-surface',
                            )}
                          >
                            {preset.label}
                          </button>
                        );
                      })}
                      {form.serviceDurationHours.trim() !== '' && (
                        <button
                          type="button"
                          onClick={() => setForm((f) => ({ ...f, serviceDurationHours: '' }))}
                          className="inline-flex min-h-12 cursor-pointer items-center rounded-xl border border-border bg-card px-3 text-xs font-semibold text-muted-foreground hover:bg-surface hover:text-foreground"
                        >
                          Kosongkan
                        </button>
                      )}
                    </div>
                    <div className="space-y-1.5">
                      <label htmlFor="service-duration-hours" className="block text-xs font-semibold text-foreground">
                        Atau isi manual (jam)
                      </label>
                      <input
                        id="service-duration-hours"
                        type="number"
                        inputMode="numeric"
                        min={LAUNDRY_DURATION_MIN_HOURS}
                        max={LAUNDRY_DURATION_MAX_HOURS}
                        step={1}
                        value={form.serviceDurationHours}
                        onChange={(e) => setForm((f) => ({ ...f, serviceDurationHours: e.target.value }))}
                        placeholder="Contoh: 48 (kosongkan bila bukan jasa)"
                        className="min-h-12 w-full rounded-xl border border-border bg-card px-3 text-sm tabular-nums text-foreground placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring"
                      />
                      <FieldError>{errors.serviceDurationHours}</FieldError>
                    </div>
                  </div>
                </details>
              )}
              {form.isIngredient ? null : access.multiUnit ? (
                <ExtraUnits form={form} ctx={ctx} errors={errors} setForm={setForm} />
              ) : (
                <UpgradeHint feature="multi_unit" title="Jual per renceng atau dus, dan harga grosir">
                  {say('Satu barang bisa dijual dalam beberapa satuan dengan harga masing-masing.')}
                </UpgradeHint>
              )}
            </section>
          )}

          {form.kind && editing && product && !form.isIngredient && <RecipeSection product={product} />}
        </div>

        {/* Right Column: Initial Guide or Category, Live Preview & Actions */}
        {!form.kind ? (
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
        ) : (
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
                <Button type="submit" loading={saving === 'simpan'} disabled={saving !== null} onClick={() => setNextMode('simpan')}>
                  {say('Simpan barang')}
                </Button>
              </div>
            </section>
          </aside>
        )}
      </div>

      {form.kind && (
        <div className="fixed inset-x-0 bottom-16 z-30 flex flex-col gap-2 border-t bg-card/95 px-4 py-3 shadow-card backdrop-blur lg:hidden">
          {hasErrors && <FieldError>Periksa lagi isian yang ditandai.</FieldError>}
          {saveError !== null && <FieldError>{errorMessage(saveError)}</FieldError>}
          <div className={editing ? 'grid grid-cols-2 gap-2.5' : 'grid grid-cols-2 gap-2.5'}>
            <Button type="button" variant="outline" asChild disabled={saving !== null}>
              <Link href="/pedagang/produk">Batal</Link>
            </Button>
            <Button type="submit" loading={saving === 'simpan'} disabled={saving !== null} onClick={() => setNextMode('simpan')}>
              {say('Simpan barang')}
            </Button>
          </div>
        </div>
      )}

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
