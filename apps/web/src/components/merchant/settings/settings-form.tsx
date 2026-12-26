'use client';

import { Clock, RotateCcw, Save } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { ErrorBlock } from '@/components/error-block';
import { Button } from '@/components/ui/button';
import { NoticeBadge } from '@/components/ui/notice-badge';
import { StatusBlock } from '@/components/ui/status-block';
import { ApiError, api, errorMessage, type ResponseOf } from '@/lib/api';
import { settingsBody, settingsForm, type Settings, type SettingsForm as Form } from '@/lib/store/settings';
import { useLoad } from '@/lib/use-load';
import { useMerchantStore } from '../merchant-store';
import { DeliverySection } from './settings-delivery';
import { OpeningHoursSection } from './settings-opening-hours';
import { OrderAcceptanceSection } from './settings-order-acceptance';

type StoreProfileData = ResponseOf<'getStoreProfile'>;

function Fields({ settings, storeProfile }: { settings: Settings; storeProfile: StoreProfileData }) {
  const { store } = useMerchantStore();
  const [savedSettings, setSavedSettings] = useState(settings);
  const [savedProfile, setSavedProfile] = useState(storeProfile);

  const [form, setForm] = useState(() => settingsForm(settings));
  const [deliveryEnabled, setDeliveryEnabled] = useState(storeProfile.delivery.enabled);
  const [deliveryRadiusKm, setDeliveryRadiusKm] = useState(
    storeProfile.delivery.radiusKm !== null ? String(storeProfile.delivery.radiusKm) : '',
  );
  const [deliveryFee, setDeliveryFee] = useState(String(storeProfile.delivery.fee));
  const [sending, setSending] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; message: string } | null>(null);

  const hasCoords = savedProfile.latitude !== null && savedProfile.longitude !== null;
  const parsedRadius = deliveryRadiusKm.trim() === '' ? null : Number(deliveryRadiusKm);
  const parsedFee = deliveryFee.trim() === '' ? 0 : Number(deliveryFee);

  const initialForm = settingsForm(savedSettings);
  const isSettingsDirty = (
    form.acceptsOnlineOrders !== initialForm.acceptsOnlineOrders
    || form.autoAccept !== initialForm.autoAccept
    || form.searchable !== initialForm.searchable
    || form.lowStockDigest !== initialForm.lowStockDigest
    || form.showHours !== initialForm.showHours
    || form.open !== initialForm.open
    || form.close !== initialForm.close
    || form.days.length !== initialForm.days.length
    || form.days.some((d, i) => d !== initialForm.days[i])
  );
  const isDeliveryDirty = (
    deliveryEnabled !== savedProfile.delivery.enabled
    || parsedRadius !== savedProfile.delivery.radiusKm
    || parsedFee !== savedProfile.delivery.fee
  );
  const isDirty = isSettingsDirty || isDeliveryDirty;

  function change(values: Partial<Form>) {
    setForm((now) => ({ ...now, ...values }));
    setFeedback(null);
  }

  function resetAll() {
    setForm(settingsForm(savedSettings));
    setDeliveryEnabled(savedProfile.delivery.enabled);
    setDeliveryRadiusKm(savedProfile.delivery.radiusKm !== null ? String(savedProfile.delivery.radiusKm) : '');
    setDeliveryFee(String(savedProfile.delivery.fee));
    setFeedback(null);
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    const result = settingsBody(form);
    if ('error' in result) {
      setFeedback({ tone: 'error', message: result.error });
      return;
    }

    if (isDeliveryDirty && deliveryEnabled) {
      if (!hasCoords) {
        setFeedback({ tone: 'error', message: 'Tandai titik lokasi lapak di menu Profil Saya terlebih dahulu.' });
        return;
      }
      if (parsedRadius === null || !Number.isFinite(parsedRadius) || parsedRadius <= 0 || parsedRadius > 50) {
        setFeedback({ tone: 'error', message: 'Isi radius pengiriman antara 0,1 sampai 50 km.' });
        return;
      }
      if (!Number.isInteger(parsedFee) || parsedFee < 0) {
        setFeedback({ tone: 'error', message: 'Biaya kirim harus berupa angka rupiah bulat (0 untuk gratis).' });
        return;
      }
    }

    setSending(true);
    setFeedback(null);
    try {
      if (isSettingsDirty) {
        const nextSettings = await api.request('updateSettings', {
          params: { storeId: store.storeId },
          body: result.body,
        });
        setSavedSettings(nextSettings);
        setForm(settingsForm(nextSettings));
      }
      if (isDeliveryDirty) {
        const nextProfile = await api.request('updateStoreProfile', {
          params: { storeId: store.storeId },
          body: {
            delivery: {
              enabled: deliveryEnabled,
              radiusKm: deliveryEnabled
                ? parsedRadius
                : parsedRadius !== null && Number.isFinite(parsedRadius) && parsedRadius > 0 && parsedRadius <= 50
                  ? parsedRadius
                  : null,
              fee: Number.isInteger(parsedFee) && parsedFee >= 0 ? parsedFee : 0,
            },
          },
        });
        setSavedProfile(nextProfile);
        setDeliveryEnabled(nextProfile.delivery.enabled);
        setDeliveryRadiusKm(nextProfile.delivery.radiusKm !== null ? String(nextProfile.delivery.radiusKm) : '');
        setDeliveryFee(String(nextProfile.delivery.fee));
      }
      setFeedback({ tone: 'success', message: 'Pengaturan pesanan, pengiriman, dan jam buka disimpan.' });
    } catch (failure) {
      if (
        failure instanceof ApiError &&
        (failure.code === 'lokasi_toko_belum_diisi' ||
          failure.code === 'bayar_di_muka_belum_diatur' ||
          failure.code === 'kirim_tunggu_pesanan_selesai' ||
          failure.code === 'radius_wajib_diisi')
      ) {
        setFeedback({ tone: 'error', message: failure.message });
      } else {
        setFeedback({ tone: 'error', message: errorMessage(failure) });
      }
    } finally {
      setSending(false);
    }
  }

  return (
    <form onSubmit={save} noValidate className="flex flex-col gap-5 rounded-2xl border bg-card p-5 shadow-card sm:p-6">
      <NoticeBadge
        message={feedback?.message}
        tone={feedback?.tone === 'error' ? 'error' : 'success'}
        onDismiss={() => setFeedback(null)}
      />

      <div className="flex items-start gap-3 border-b pb-4">
        <span
          aria-hidden
          className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary-strong"
        >
          <Clock className="size-5" />
        </span>
        <div>
          <h3 className="text-base font-extrabold">Pesanan, Pengiriman &amp; Jam Buka</h3>
          <p className="text-xs text-muted-foreground">
            Atur cara lapak menerima pesanan online, pengantaran kurir toko, dan jadwal buka.
          </p>
        </div>
      </div>

      <OrderAcceptanceSection form={form} change={change} />

      <DeliverySection
        enabled={deliveryEnabled} hasCoords={hasCoords} radiusKm={deliveryRadiusKm} fee={deliveryFee}
        onEnabledChange={(checked) => { setDeliveryEnabled(checked); setFeedback(null); }}
        onRadiusChange={(value) => { setDeliveryRadiusKm(value); setFeedback(null); }}
        onFeeChange={(value) => { setDeliveryFee(value); setFeedback(null); }}
      />

      <OpeningHoursSection form={form} change={change} />

      <div className="flex flex-col-reverse gap-2 border-t pt-4 sm:flex-row sm:justify-end">
        {isDirty && (
          <Button
            type="button"
            variant="outline"
            onClick={resetAll}
            className="w-full gap-1.5 border border-border bg-card text-foreground hover:bg-surface sm:w-auto"
          >
            <RotateCcw aria-hidden className="size-4" />
            Reset
          </Button>
        )}
        <Button type="submit" loading={sending} disabled={!isDirty} className="w-full gap-2 sm:w-auto">
          <Save aria-hidden className="size-4" />
          Simpan pengaturan
        </Button>
      </div>
    </form>
  );
}

export function SettingsForm() {
  const { store } = useMerchantStore();
  const settings = useLoad((signal) => api.request('getSettings', { params: { storeId: store.storeId }, signal }), store.storeId);
  const profile = useLoad((signal) => api.request('getStoreProfile', { params: { storeId: store.storeId }, signal }), `settings-profile-${store.storeId}`);

  if (settings.data && profile.data) {
    return <Fields key={store.storeId} settings={settings.data} storeProfile={profile.data} />;
  }
  if (settings.error) return <ErrorBlock error={settings.error} onRetry={settings.reload} retrying={settings.loading} />;
  if (profile.error) return <ErrorBlock error={profile.error} onRetry={profile.reload} retrying={profile.loading} />;
  return <StatusBlock kind="loading" title="Memuat pengaturan…" />;
}
