'use client';

import { GOODS_CATEGORIES, canUse, normalizePhone, phoneSchema } from '@bakulanku/shared';
import { Plus, Store } from 'lucide-react';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { ErrorBlock } from '@/components/error-block';
import { FormError } from '@/components/form-error';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { SelectField } from '@/components/ui/form-controls';
import { NoticeBadge } from '@/components/ui/notice-badge';
import { PreviewDrawer } from '@/components/ui/preview-drawer';
import { SearchDropdown } from '@/components/ui/search-dropdown';
import { TextField } from '@/components/ui/text-field';
import { api, errorMessage } from '@/lib/api';
import { storePlan } from '@/lib/merchant/access';
import { GOODS_LABELS } from '@/lib/goods';
import { useLoad } from '@/lib/use-load';
import { cn } from '@/lib/utils';
import { OTHER_MARKET } from '@/lib/registration-form';
import { UpgradeHint } from '../upgrade-hint';
import { useMerchantStore } from '../merchant-store';

interface Form { name: string; stall: string; marketId: string; customMarketName: string; customMarketCity: string; goodsCategory: string; phone: string }
const blank = (): Form => ({ name: '', stall: '', marketId: '', customMarketName: '', customMarketCity: '', goodsCategory: '', phone: '' });

function AddStall({ open, onOpenChange, storeId, onSaved }: { open: boolean; onOpenChange: (open: boolean) => void; storeId: string; onSaved: (newStoreId: string) => void }) {
  const formId = useId();
  const [form, setForm] = useState<Form>(blank);
  const [errors, setErrors] = useState<Partial<Record<keyof Form, string>>>({});
  const [submitError, setSubmitError] = useState<unknown>(null);
  const [submitting, setSubmitting] = useState(false);
  const markets = useLoad((signal) => api.request('listMarkets', { signal }), open ? 'markets' : null);

  const submittingRef = useRef(false);
  useEffect(() => { if (open) { setForm(blank()); setErrors({}); setSubmitError(null); } }, [open]);
  const set = (key: keyof Form) => (value: string) => { setForm((prev) => ({ ...prev, [key]: value })); setSubmitError(null); };

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const found: Partial<Record<keyof Form, string>> = {};
    if (form.name.trim().length < 2) found.name = 'Isi nama lapak, paling sedikit 2 huruf.';
    const typed = form.marketId === OTHER_MARKET;
    if (!form.marketId) found.marketId = 'Pilih lokasi.';
    if (typed && form.customMarketName.trim().length < 2) found.customMarketName = 'Isi nama lokasi, paling sedikit 2 huruf.';
    if (typed && form.customMarketCity.trim().length < 2) found.customMarketCity = 'Isi kota atau kabupaten, paling sedikit 2 huruf.';
    if (!form.goodsCategory) found.goodsCategory = 'Pilih jenis dagangan.';
    if (form.phone.trim() && !phoneSchema.safeParse(form.phone).success) found.phone = 'Nomor WhatsApp tidak valid. Contoh: 081234567890.';
    setErrors(found);
    if (Object.keys(found).length || submittingRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);
    setSubmitError(null);
    try {
      const created = await api.request('addStall', { params: { storeId }, body: {
        name: form.name.trim(), goodsCategory: form.goodsCategory as (typeof GOODS_CATEGORIES)[number],
        ...(typed
          ? { customMarketName: form.customMarketName.trim(), customMarketCity: form.customMarketCity.trim() }
          : { marketId: form.marketId }),
        ...(form.stall.trim() ? { stall: form.stall.trim() } : {}),
        ...(form.phone.trim() ? { phone: normalizePhone(form.phone.trim()) } : {}),
      } });
      onSaved(created.storeId);
      onOpenChange(false);
    } catch (error) {
      setSubmitError(error);
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }

  return (
    <PreviewDrawer
      open={open}
      onOpenChange={(next) => !submitting && onOpenChange(next)}
      title="Tambah lapak"
      subtitle="Lapak baru mulai kosong: barang, stok, kas, dan karyawannya sendiri. Paket Juragan Anda berlaku untuk semua lapak."
      footer={(
        <div className="grid grid-cols-2 gap-2.5">
          <Button
            type="button"
            variant="ghost"
            disabled={submitting}
            onClick={() => onOpenChange(false)}
            className="border border-border bg-card text-foreground hover:bg-surface"
          >
            Batal
          </Button>
          <Button type="submit" form={formId} loading={submitting}>
            Simpan lapak
          </Button>
        </div>
      )}
    >
      <form id={formId} noValidate onSubmit={submit} className="flex flex-col gap-4">
        <TextField subtle label="Nama lapak" placeholder="Contoh: Sayur Bu Sri 2" value={form.name} error={errors.name} maxLength={80} onChange={(e) => set('name')(e.target.value)} />
        {markets.error ? <ErrorBlock error={markets.error} onRetry={markets.reload} retrying={markets.loading} /> : null}
        <SearchDropdown label="Lokasi" labelClassName="text-base" value={form.marketId} onChange={set('marketId')} error={errors.marketId}
          placeholder={markets.data ? 'Pilih lokasi…' : 'Memuat lokasi…'} searchPlaceholder="Cari nama lokasi atau kota…"
          emptyText="Lokasi tidak ditemukan. Pilih “Lokasi belum terdaftar” di bawah."
          options={[
            ...(markets.data?.items ?? []).map((m) => ({ value: m.id, label: `${m.name}, ${m.city}` })),
            { value: OTHER_MARKET, label: 'Lokasi belum terdaftar (isi manual)', alwaysShow: true },
          ]} />
        {form.marketId === OTHER_MARKET ? (
          <div className="flex flex-col gap-4 rounded-xl border bg-muted/40 p-4">
            <TextField subtle label="Nama lokasi" placeholder="Contoh: Pasar Wage atau Jalan Raya Kraksaan" value={form.customMarketName} error={errors.customMarketName}
              maxLength={80} onChange={(e) => set('customMarketName')(e.target.value)} />
            <TextField subtle label="Kota / kabupaten" placeholder="Contoh: Banyumas" value={form.customMarketCity} error={errors.customMarketCity}
              maxLength={80} onChange={(e) => set('customMarketCity')(e.target.value)} />
          </div>
        ) : null}
        <SelectField label="Jenis dagangan" value={form.goodsCategory} onChange={set('goodsCategory')} error={errors.goodsCategory}
          options={[{ value: '', label: 'Pilih jenis dagangan' }, ...GOODS_CATEGORIES.map((c) => ({ value: c, label: GOODS_LABELS[c] }))]} />
        <TextField subtle label="Patokan atau nomor lapak" optional placeholder="Contoh: B-12 atau depan Alfamart" value={form.stall} maxLength={40} onChange={(e) => set('stall')(e.target.value)} />
        <TextField subtle label="Nomor WhatsApp lapak" optional type="tel" inputMode="tel" autoComplete="off" placeholder="Kosong berarti nomor lapak utama" value={form.phone} error={errors.phone}
          onChange={(e) => set('phone')(e.target.value)} />
        {submitError ? <FormError message={errorMessage(submitError)} /> : null}
      </form>
    </PreviewDrawer>
  );
}

/** Which stall the screens work on, and (from the main stall, on Juragan) adding another. */
export function StallsSection() {
  const { store, stalls, chooseStall, reloadStalls } = useMerchantStore();
  const [adding, setAdding] = useState(false);
  const [notice, setNotice] = useState('');
  const isMain = !store.parentStoreId;
  const mayAdd = isMain && store.permissions.includes('lapak.kelola');
  const inPlan = canUse('multi_stall', storePlan(store));
  const list = useLoad((signal) => api.request('listStalls', { params: { storeId: store.storeId }, signal }), mayAdd && inPlan ? `${store.storeId}:${stalls.length}` : null);
  const full = list.data ? list.data.items.length >= list.data.limit : false;

  return (
    <div className="flex flex-col gap-4 rounded-2xl border bg-card p-5 shadow-card">
      <NoticeBadge message={notice} onDismiss={() => setNotice('')} />

      <div className="flex items-start gap-3">
        <span
          aria-hidden
          className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary-strong"
        >
          <Store className="size-5" />
        </span>
        <div>
          <h3 className="text-base font-extrabold">Daftar Lapak</h3>
          <p className="text-xs text-muted-foreground">
            Pilih lapak yang sedang dikelola atau tambah lapak baru pada paket Juragan.
          </p>
        </div>
      </div>

      {stalls.length > 1 ? (
        <ul className="flex flex-col gap-2">
          {stalls.map((stall) => {
            const current = stall.storeId === store.storeId;
            return (
              <li key={stall.storeId}>
                <button
                  type="button"
                  onClick={() => chooseStall(stall.storeId)}
                  aria-pressed={current}
                  className={cn(
                    'flex min-h-14 w-full cursor-pointer items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left transition-colors',
                    'focus-visible:outline-2 focus-visible:outline-ring',
                    current
                      ? 'border-primary bg-primary-soft/70 text-foreground'
                      : 'border-border bg-surface/60 text-foreground hover:bg-surface',
                  )}
                >
                  <span className="font-bold">{stall.name}</span>
                  <Badge tone={current ? 'success' : 'outline'}>
                    {current ? 'Sedang dipakai' : stall.asleep ? 'Tidur' : stall.parentStoreId ? 'Lapak tambahan' : 'Lapak utama'}
                  </Badge>
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}
      {mayAdd && !inPlan ? <UpgradeHint feature="multi_stall" title="Lebih dari satu lapak">Kelola sampai 3 lapak dengan satu langganan.</UpgradeHint> : null}
      {mayAdd && inPlan ? (
        <>
          <Button
            type="button"
            variant="ghost"
            disabled={full || list.loading || Boolean(list.error)}
            onClick={() => setAdding(true)}
            className="gap-2 border border-border bg-card text-foreground hover:bg-surface"
          >
            <Plus aria-hidden className="size-4" />
            Tambah lapak
          </Button>
          {list.error ? <ErrorBlock error={list.error} onRetry={list.reload} retrying={list.loading} /> : null}
          {full ? <p className="text-xs text-muted-foreground">Paket Anda sampai {list.data!.limit} lapak, dan semuanya sudah terpakai.</p> : null}
        </>
      ) : null}
      {!isMain ? <p className="text-xs text-muted-foreground">Lapak baru ditambahkan dari lapak utama Anda.</p> : null}
      <AddStall
        open={adding}
        onOpenChange={setAdding}
        storeId={store.storeId}
        onSaved={(newId) => {
          reloadStalls();
          chooseStall(newId);
          setNotice('Lapak baru berhasil ditambahkan.');
        }}
      />
    </div>
  );
}
