'use client';

import { GOODS_CATEGORIES } from '@bakulanku/shared';
import { MapPin, RotateCw } from 'lucide-react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { FormError } from '@/components/form-error';
import { Button } from '@/components/ui/button';
import { SearchDropdown } from '@/components/ui/search-dropdown';
import { SelectField } from '@/components/ui/select-field';
import { PhoneField, TextField } from '@/components/ui/text-field';
import { api, errorMessage, type ResponseOf } from '@/lib/api';
import { GOODS_LABELS } from '@/lib/goods';
import { checkRegistration, OTHER_MARKET, storeNameErrorMessage, type FormErrors, type FormValues, type RegistrationBody } from '@/lib/registration-form';
import { useHydrated } from '@/lib/use-hydrated';

const LocationPickerMap = dynamic(
  () => import('@/components/profile/location-picker-map').then((m) => m.LocationPickerMap),
  { ssr: false, loading: () => <div className="h-56 w-full animate-pulse rounded-xl border bg-surface" /> },
);

const LINK = 'inline-flex min-h-12 items-center font-semibold text-primary-strong underline underline-offset-4';

const LOCATION_UNAVAILABLE = 'Lokasi tidak terbaca. Anda tetap bisa mendaftar, tetapi pendaftaran lebih cepat dicek bila ada lokasi.';

interface Props {
  values: FormValues;
  onChange: (values: FormValues) => void;
  /** Sends the registration; a thrown error is shown under the form. */
  onSubmit: (body: RegistrationBody) => Promise<void>;
}

/** Step 1: merchant and stall fields, optional GPS location, and optional referral code. */
export function RegistrationForm({ values, onChange, onSubmit }: Props) {
  const hydrated = useHydrated();
  const form = useRef<HTMLFormElement>(null);
  const [markets, setMarkets] = useState<ResponseOf<'listMarkets'>['items']>();
  const [marketError, setMarketError] = useState<string>();
  const [errors, setErrors] = useState<FormErrors>({});
  const [error, setError] = useState<string>();
  const [sending, setSending] = useState(false);
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState<string>();
  const [locationAccuracy, setLocationAccuracy] = useState<number | null>(null);

  const loadMarkets = useCallback(async () => {
    setMarketError(undefined);
    try {
      setMarkets((await api.request('listMarkets')).items);
    } catch (failure) {
      setMarketError(errorMessage(failure));
    }
  }, []);
  useEffect(() => void loadMarkets(), [loadMarkets]);

  // Take the person to the first field that needs fixing.
  useEffect(() => form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(), [errors]);

  const bind = (field: Exclude<keyof FormValues, 'location'>) => ({
    value: values[field],
    error: errors[field],
    onChange: (event: { target: { value: string } }) => onChange({ ...values, [field]: event.target.value }),
  });

  function pickLocation() {
    setLocationError(undefined);
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setLocationError(LOCATION_UNAVAILABLE);
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        onChange({
          ...values,
          location: {
            latitude: position.coords.latitude,
            longitude: position.coords.longitude,
          },
        });
        setLocationAccuracy(position.coords.accuracy);
        setLocating(false);
      },
      () => {
        setLocationError(LOCATION_UNAVAILABLE);
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 60_000 },
    );
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(undefined);
    const checked = checkRegistration(values);
    setErrors(checked.errors ?? {});
    if (!checked.body) return;
    setSending(true);
    try {
      await onSubmit(checked.body);
    } catch (failure) {
      const storeNameError = storeNameErrorMessage(failure);
      if (storeNameError) setErrors((current) => ({ ...current, storeName: storeNameError }));
      else setError(errorMessage(failure));
    } finally {
      setSending(false);
    }
  }

  return (
    <form ref={form} onSubmit={submit} method="post" noValidate className="flex flex-col gap-4">
      <TextField label="Nama Anda" autoComplete="name" maxLength={80} {...bind('name')} />
      <PhoneField {...bind('phone')} />
      <TextField label="Nama toko" hint="Contoh: Sayur Bu Sri" autoComplete="organization" maxLength={80} {...bind('storeName')} />
      <SearchDropdown
        label="Lokasi"
        labelClassName="text-base"
        value={values.marketId}
        onChange={(marketId) => onChange({ ...values, marketId })}
        error={errors.marketId}
        placeholder={markets ? 'Pilih lokasi' : marketError ? 'Daftar lokasi belum termuat' : 'Memuat daftar lokasi…'}
        searchPlaceholder="Cari nama lokasi atau kota…"
        emptyText="Lokasi tidak ditemukan. Pilih “Lokasi belum terdaftar” di bawah."
        options={[
          ...(markets ?? []).map((market) => ({ value: market.id, label: `${market.name} (${market.city})` })),
          { value: OTHER_MARKET, label: 'Lokasi belum terdaftar (isi manual)', alwaysShow: true },
        ]}
      />
      {values.marketId === OTHER_MARKET && (
        <div className="flex flex-col gap-4 rounded-xl border bg-muted/40 p-4">
          <TextField label="Nama lokasi" hint="Contoh: Pasar Wage atau Jalan Raya Kraksaan" maxLength={80} {...bind('customMarketName')} />
          <TextField label="Kota / kabupaten" hint="Contoh: Banyumas" maxLength={80} {...bind('customMarketCity')} />
        </div>
      )}
      {marketError && (
        <div className="flex flex-col gap-2">
          <FormError message={marketError} />
          <Button type="button" variant="outline" onClick={loadMarkets}>
            <RotateCw aria-hidden />
            Coba lagi
          </Button>
        </div>
      )}
      {markets?.length === 0 && (
        <p className="text-sm text-muted-foreground">Belum ada lokasi terdaftar. Anda tetap bisa memilih &quot;Lokasi belum terdaftar (isi manual)&quot;.</p>
      )}
      <TextField label="Patokan atau nomor lapak" hint="Contoh: B-12, Los 7 blok C, atau depan Alfamart" maxLength={40} {...bind('stall')} />
      <SelectField label="Jenis dagangan" {...bind('goodsCategory')}>
        <option value="">Pilih jenis dagangan</option>
        {GOODS_CATEGORIES.map((category) => <option key={category} value={category}>{GOODS_LABELS[category]}</option>)}
      </SelectField>
      <div className="space-y-2.5 rounded-xl border border-border bg-surface/60 p-4">
        <div>
          <p className="text-base font-semibold">
            Titik lapak di peta <span className="font-normal text-muted-foreground">(boleh dikosongkan)</span>
          </p>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Titik ini tampil di peta &quot;Cari lapak&quot; supaya pembeli bisa menemukan lapak Anda. Boleh dikosongkan, dan bisa diubah nanti di Profil.
          </p>
        </div>
        {values.location && (
          <span className="inline-flex items-center gap-2 text-sm font-semibold text-success-strong">
            <MapPin aria-hidden className="size-4 shrink-0" />
            Lokasi tersimpan
          </span>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            loading={locating}
            disabled={!hydrated}
            onClick={pickLocation}
            className="w-full sm:w-auto"
          >
            <MapPin aria-hidden />
            Pakai lokasi saya sekarang
          </Button>
          {values.location && (
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                onChange({ ...values, location: null });
                setLocationError(undefined);
                setLocationAccuracy(null);
              }}
              className="w-full text-destructive sm:w-auto"
            >
              Hapus titik
            </Button>
          )}
        </div>
        <LocationPickerMap
          latitude={values.location?.latitude ?? null}
          longitude={values.location?.longitude ?? null}
          accuracyMeters={locationAccuracy}
          onChange={(lat, lng) => {
            onChange({ ...values, location: { latitude: lat, longitude: lng } });
            setLocationAccuracy(null);
          }}
        />
        {locationAccuracy !== null && locationAccuracy > 20 && (
          <p className="text-sm text-muted-foreground">
            GPS memperkirakan lokasi Anda meleset sampai {Math.round(locationAccuracy)} meter (lingkaran di peta). Geser pin ke titik lapak yang sebenarnya.
          </p>
        )}
        {locationError && (
          <p className="rounded-lg bg-primary-soft px-3 py-2 text-sm font-medium text-primary-strong">
            {locationError}
          </p>
        )}
      </div>
      <TextField label="Kode referral" optional autoCapitalize="characters" maxLength={20} {...bind('referralCode')} />
      <FormError message={error} />
      <Button type="submit" size="lg" disabled={!hydrated} loading={sending}>Lanjut ke foto lapak</Button>
      <div>
        <p className="text-sm text-muted-foreground">Dengan mendaftar, Anda menyetujui:</p>
        <div className="flex flex-wrap gap-x-6">
          <Link href="/syarat-layanan" prefetch={false} className={LINK}>Syarat layanan</Link>
          <Link href="/kebijakan-privasi" prefetch={false} className={LINK}>Kebijakan privasi</Link>
        </div>
      </div>
    </form>
  );
}
