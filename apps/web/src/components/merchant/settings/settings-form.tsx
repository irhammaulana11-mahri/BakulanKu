'use client';

import { Clock, MapPin, RotateCcw, Save, Truck } from 'lucide-react';
import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { ErrorBlock } from '@/components/error-block';
import { Button } from '@/components/ui/button';
import { SwitchField } from '@/components/ui/form-controls';
import { NoticeBadge } from '@/components/ui/notice-badge';
import { StatusBlock } from '@/components/ui/status-block';
import { TextField } from '@/components/ui/text-field';
import { ApiError, api, errorMessage, type ResponseOf } from '@/lib/api';
import { DAYS, settingsBody, settingsForm, type Settings, type SettingsForm as Form } from '@/lib/store/settings';
import { useLoad } from '@/lib/use-load';
import { cn } from '@/lib/utils';
import { useMerchantStore } from '../merchant-store';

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

      {/* 1. Penerimaan Pesanan */}
      <div className="space-y-3">
        <p className="text-xs font-extrabold uppercase tracking-wider text-muted-foreground">
          Penerimaan Pesanan
        </p>
        <SwitchField
          label="Terima pesanan online"
          description="Matikan saat libur. Halaman toko tetap bisa dilihat."
          checked={form.acceptsOnlineOrders}
          onChange={(acceptsOnlineOrders) => change({ acceptsOnlineOrders })}
        />
        <SwitchField
          label="Terima otomatis"
          description="Pesanan barang kemasan yang stoknya cukup langsung diterima."
          checked={form.autoAccept}
          onChange={(autoAccept) => change({ autoAccept })}
        />
        <SwitchField
          label="Tampil di pencarian lapak"
          description="Pembeli bisa menemukan toko Anda lewat menu Cari lapak. Bila dimatikan, toko tetap bisa dibuka lewat link."
          checked={form.searchable}
          onChange={(searchable) => change({ searchable })}
        />
        <SwitchField
          label="Ringkasan stok lewat WhatsApp"
          description="Sekali sehari, mulai pukul 08.00, kami kabari Anda barang yang habis atau hampir habis. Tidak dikirim bila semua stok aman."
          checked={form.lowStockDigest}
          onChange={(lowStockDigest) => change({ lowStockDigest })}
        />
      </div>

      {/* 2. Pengiriman Kurir Toko */}
      <div className="space-y-3 border-t pt-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Truck aria-hidden className="size-4 text-primary-strong" />
            <p className="text-xs font-extrabold uppercase tracking-wider text-muted-foreground">
              Pengiriman Kurir Toko
            </p>
          </div>
          <span
            className={cn(
              'rounded-full px-2.5 py-0.5 text-[11px] font-bold',
              deliveryEnabled ? 'bg-success-soft text-success-strong' : 'bg-chip text-foreground',
            )}
          >
            {deliveryEnabled ? 'Bisa kirim' : 'Ambil di lapak saja'}
          </span>
        </div>

        {!hasCoords && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface/70 px-3.5 py-2.5 text-xs">
            <span className="text-muted-foreground">
              Tandai titik koordinat lapak terlebih dahulu untuk mengaktifkan kirim pesanan.
            </span>
            <Link
              href="/pedagang/profil"
              className="inline-flex min-h-12 items-center gap-1 font-bold text-primary-strong underline-offset-4 hover:underline"
            >
              <MapPin aria-hidden className="size-3.5" />
              Atur di Profil Saya
            </Link>
          </div>
        )}

        <SwitchField
          label="Terima pesanan kirim"
          description="Pembeli dalam radius bisa memilih antar ke lokasi oleh kurir toko Anda."
          checked={deliveryEnabled}
          disabled={!hasCoords}
          onChange={(checked) => {
            setDeliveryEnabled(checked);
            setFeedback(null);
          }}
        />

        {deliveryEnabled && hasCoords && (
          <div className="grid grid-cols-1 gap-3 rounded-xl border border-border bg-surface/50 p-4 sm:grid-cols-2">
            <TextField
              subtle
              label="Radius maksimal (km)"
              type="number"
              step="0.5"
              min="0.5"
              max="50"
              placeholder="Contoh: 3"
              value={deliveryRadiusKm}
              onChange={(e) => {
                setDeliveryRadiusKm(e.target.value);
                setFeedback(null);
              }}
              required
            />
            <TextField
              subtle
              label="Biaya kirim tetap (Rp, 0 = gratis)"
              type="number"
              step="500"
              min="0"
              placeholder="0"
              value={deliveryFee}
              onChange={(e) => {
                setDeliveryFee(e.target.value);
                setFeedback(null);
              }}
            />
          </div>
        )}
      </div>

      {/* 3. Jadwal Buka Lapak */}
      <div className="space-y-3 border-t pt-5">
        <p className="text-xs font-extrabold uppercase tracking-wider text-muted-foreground">
          Jadwal Buka Lapak
        </p>
        <SwitchField
          label="Tampilkan jam buka"
          checked={form.showHours}
          onChange={(showHours) => change({ showHours })}
        />

        {form.showHours && (
          <div className="flex flex-col gap-4 rounded-xl border border-border bg-surface/50 p-4">
            <fieldset>
              <legend className="mb-2 text-sm font-bold text-foreground">Hari buka</legend>
              <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-7 sm:gap-2">
                {DAYS.map((name, index) => {
                  const day = index + 1;
                  const on = form.days.includes(day);
                  return (
                    <label
                      key={name}
                      className={cn(
                        'relative flex min-h-12 min-w-12 cursor-pointer items-center justify-center rounded-xl border text-xs font-bold transition-colors sm:text-sm',
                        'has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring',
                        on
                          ? 'border-primary bg-primary-soft/80 text-primary-strong shadow-xs'
                          : 'border-border bg-card text-foreground hover:bg-surface',
                      )}
                    >
                      <input
                        type="checkbox"
                        aria-label={name}
                        checked={on}
                        onChange={() => change({ days: on ? form.days.filter((d) => d !== day) : [...form.days, day] })}
                        className="absolute -inset-px cursor-pointer appearance-none rounded-xl opacity-0"
                      />
                      {name}
                    </label>
                  );
                })}
              </div>
            </fieldset>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <TextField
                subtle
                type="time"
                label="Buka jam"
                value={form.open}
                onChange={(event) => change({ open: event.target.value })}
              />
              <TextField
                subtle
                type="time"
                label="Tutup jam"
                value={form.close}
                onChange={(event) => change({ close: event.target.value })}
              />
            </div>
          </div>
        )}
      </div>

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
