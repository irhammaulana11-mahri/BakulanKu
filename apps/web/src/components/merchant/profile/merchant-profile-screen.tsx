'use client';

import { GOODS_CATEGORIES } from '@bakulanku/shared';
import {
  ChevronDown,
  ChevronUp,
  Crosshair,
  ExternalLink,
  MapPin,
  RotateCcw,
  Save,
  Store,
  Trash2,
  User,
} from 'lucide-react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useEffect, useState, type FormEvent } from 'react';
import { ErrorBlock } from '@/components/error-block';
import { MerchantStoreProvider, useMerchantStore } from '@/components/merchant/merchant-store';
import { PageHeader } from '@/components/merchant/page-header';
import { ProfileSection } from '@/components/profile/profile-section';
import { UserProfileCard } from '@/components/profile/user-profile-card';
import { Button } from '@/components/ui/button';
import { NoticeBadge } from '@/components/ui/notice-badge';
import { StatusBlock } from '@/components/ui/status-block';
import { TextField } from '@/components/ui/text-field';
import { ApiError, api, errorMessage, type ResponseOf } from '@/lib/api';
import { GOODS_LABELS } from '@/lib/goods';
import { storeNameErrorMessage } from '@/lib/registration-form';
import { useLoad } from '@/lib/use-load';
import { cn } from '@/lib/utils';

const LocationPickerMap = dynamic(
  () => import('@/components/profile/location-picker-map').then((m) => m.LocationPickerMap),
  { ssr: false, loading: () => <div className="h-64 w-full animate-pulse rounded-xl border bg-surface sm:h-72" /> },
);

type GoodsCategory = (typeof GOODS_CATEGORIES)[number];
type StoreProfileData = ResponseOf<'getStoreProfile'>;
type MobileTab = 'user' | 'store';

/** Merchant profile page: Settings Rows on desktop, focused pill tabs on mobile/tablet. */
export function MerchantProfileScreen() {
  return (
    <MerchantStoreProvider>
      <MerchantProfileInner />
    </MerchantStoreProvider>
  );
}

function MerchantProfileInner() {
  const { store } = useMerchantStore();
  const canEditStore = store.role === 'pemilik' && store.permissions.includes('toko.pengaturan');

  const me = useLoad((signal) => api.request('getMe', { signal }), 'merchant-profile-me');
  const markets = useLoad((signal) => api.request('listMarkets', { signal }), 'merchant-profile-markets');
  const storeProfile = useLoad(
    (signal) => (canEditStore
      ? api.request('getStoreProfile', { params: { storeId: store.storeId }, signal })
      : Promise.resolve(null as StoreProfileData | null)),
    `store-profile-${store.storeId}-${canEditStore}`,
  );

  const [savedStore, setSavedStore] = useState<StoreProfileData | null>(null);
  const [storeName, setStoreName] = useState('');
  const [marketId, setMarketId] = useState('');
  const [stall, setStall] = useState('');
  const [goodsCategory, setGoodsCategory] = useState<GoodsCategory>('sayur_buah');
  const [latitude, setLatitude] = useState<number | null>(null);
  const [longitude, setLongitude] = useState<number | null>(null);
  const [deliveryEnabled, setDeliveryEnabled] = useState(false);
  const [deliveryRadiusKm, setDeliveryRadiusKm] = useState('');
  const [deliveryFee, setDeliveryFee] = useState('0');
  const [deliveryError, setDeliveryError] = useState<string>();
  const [showManualCoords, setShowManualCoords] = useState(false);
  const [mobileTab, setMobileTab] = useState<MobileTab>('user');
  const [locating, setLocating] = useState(false);
  const [locationAccuracy, setLocationAccuracy] = useState<number | null>(null);
  const [savingStore, setSavingStore] = useState(false);
  const [storeNameError, setStoreNameError] = useState<string>();
  const [storeFeedback, setStoreFeedback] = useState<{ tone: 'success' | 'error'; message: string } | null>(null);
  const [reactivating, setReactivating] = useState(false);
  const [reactivateError, setReactivateError] = useState<string>();

  useEffect(() => {
    const p = storeProfile.data;
    if (!p) return;
    setSavedStore(p);
    setStoreName(p.name);
    setMarketId(p.marketId ?? '');
    setStall(p.stall ?? '');
    setGoodsCategory(p.goodsCategory);
    setLatitude(p.latitude);
    setLongitude(p.longitude);
    setDeliveryEnabled(p.delivery.enabled);
    setDeliveryRadiusKm(p.delivery.radiusKm !== null ? String(p.delivery.radiusKm) : '');
    setDeliveryFee(String(p.delivery.fee));
    setDeliveryError(undefined);
  }, [storeProfile.data]);

  const parsedDeliveryRadius = deliveryRadiusKm.trim() === '' ? null : Number(deliveryRadiusKm);
  const parsedDeliveryFee = deliveryFee.trim() === '' ? 0 : Number(deliveryFee);
  const isDeliveryDirty = Boolean(savedStore) && (
    deliveryEnabled !== savedStore!.delivery.enabled
    || parsedDeliveryRadius !== savedStore!.delivery.radiusKm
    || parsedDeliveryFee !== savedStore!.delivery.fee
  );

  const isStoreDirty = Boolean(savedStore) && (
    storeName.trim() !== savedStore!.name.trim()
    || marketId !== (savedStore!.marketId ?? '')
    || stall.trim() !== (savedStore!.stall ?? '')
    || goodsCategory !== savedStore!.goodsCategory
    || latitude !== savedStore!.latitude
    || longitude !== savedStore!.longitude
    || isDeliveryDirty
  );

  function resetStoreForm() {
    if (!savedStore) return;
    setStoreName(savedStore.name);
    setMarketId(savedStore.marketId ?? '');
    setStall(savedStore.stall ?? '');
    setGoodsCategory(savedStore.goodsCategory);
    setLatitude(savedStore.latitude);
    setLongitude(savedStore.longitude);
    setDeliveryEnabled(savedStore.delivery.enabled);
    setDeliveryRadiusKm(savedStore.delivery.radiusKm !== null ? String(savedStore.delivery.radiusKm) : '');
    setDeliveryFee(String(savedStore.delivery.fee));
    setStoreNameError(undefined);
    setDeliveryError(undefined);
  }

  function handleLocateMe() {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setStoreFeedback({ tone: 'error', message: 'Perangkat atau browser Anda tidak mendukung deteksi lokasi.' });
      return;
    }
    setLocating(true);
    setStoreFeedback(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLatitude(Number(pos.coords.latitude.toFixed(6)));
        setLongitude(Number(pos.coords.longitude.toFixed(6)));
        setLocationAccuracy(pos.coords.accuracy);
        setLocating(false);
      },
      () => {
        setStoreFeedback({ tone: 'error', message: 'Gagal mengambil lokasi GPS. Pastikan izin lokasi aktif atau ketuk peta secara manual.' });
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  }

  async function saveStore(event: FormEvent) {
    event.preventDefault();
    if (!canEditStore) return;
    const trimmedName = storeName.trim();
    if (trimmedName.length < 2) {
      setStoreFeedback({ tone: 'error', message: 'Nama lapak minimal 2 huruf.' });
      return;
    }
    if ((latitude === null) !== (longitude === null)) {
      setStoreFeedback({ tone: 'error', message: 'Koordinat lintang dan bujur harus diisi keduanya atau dikosongkan keduanya.' });
      return;
    }
    if (deliveryEnabled) {
      if (latitude === null || longitude === null) {
        setDeliveryError('Tandai titik lokasi lapak di peta terlebih dahulu sebelum mengaktifkan pengiriman.');
        return;
      }
      if (parsedDeliveryRadius === null || !Number.isFinite(parsedDeliveryRadius) || parsedDeliveryRadius <= 0 || parsedDeliveryRadius > 50) {
        setDeliveryError('Isi radius pengiriman antara 0,1 sampai 50 km.');
        return;
      }
      if (!Number.isInteger(parsedDeliveryFee) || parsedDeliveryFee < 0) {
        setDeliveryError('Biaya kirim harus berupa angka rupiah bulat (0 untuk gratis).');
        return;
      }
    }

    const coordsChanged = latitude !== savedStore?.latitude || longitude !== savedStore?.longitude;
    const deliveryBody = isDeliveryDirty
      ? {
          delivery: {
            enabled: deliveryEnabled,
            radiusKm: deliveryEnabled
              ? parsedDeliveryRadius
              : parsedDeliveryRadius !== null && Number.isFinite(parsedDeliveryRadius) && parsedDeliveryRadius > 0 && parsedDeliveryRadius <= 50
                ? parsedDeliveryRadius
                : null,
            fee: Number.isInteger(parsedDeliveryFee) && parsedDeliveryFee >= 0 ? parsedDeliveryFee : 0,
          },
        }
      : {};
    setSavingStore(true);
    setStoreNameError(undefined);
    setDeliveryError(undefined);
    setStoreFeedback(null);
    try {
      const updated = await api.request('updateStoreProfile', {
        params: { storeId: store.storeId },
        body: {
          name: trimmedName,
          ...(marketId ? { marketId } : {}),
          stall: stall.trim() ? stall.trim() : null,
          goodsCategory,
          ...(coordsChanged ? { latitude, longitude } : {}),
          ...deliveryBody,
        },
      });
      setSavedStore(updated);
      setStoreName(updated.name);
      setMarketId(updated.marketId ?? '');
      setStall(updated.stall ?? '');
      setGoodsCategory(updated.goodsCategory);
      setLatitude(updated.latitude);
      setLongitude(updated.longitude);
      setDeliveryEnabled(updated.delivery.enabled);
      setDeliveryRadiusKm(updated.delivery.radiusKm !== null ? String(updated.delivery.radiusKm) : '');
      setDeliveryFee(String(updated.delivery.fee));
      setStoreFeedback({ tone: 'success', message: 'Profil, alamat lapak, dan titik koordinat berhasil disimpan.' });
    } catch (failure) {
      const nameError = storeNameErrorMessage(failure);
      if (nameError) {
        setStoreNameError(nameError);
      } else if (
        failure instanceof ApiError &&
        (failure.code === 'lokasi_toko_belum_diisi' ||
          failure.code === 'bayar_di_muka_belum_diatur' ||
          failure.code === 'kirim_tunggu_pesanan_selesai' ||
          failure.code === 'radius_wajib_diisi')
      ) {
        setDeliveryError(failure.message);
      } else {
        setStoreFeedback({ tone: 'error', message: errorMessage(failure) });
      }
    } finally {
      setSavingStore(false);
    }
  }

  async function handleReactivate() {
    setReactivating(true);
    setReactivateError(undefined);
    try {
      const updated = await api.request('reactivateStore', { params: { storeId: store.storeId } });
      setSavedStore(updated);
    } catch (failure) {
      setReactivateError(errorMessage(failure));
    } finally {
      setReactivating(false);
    }
  }

  const hasCoords = latitude !== null && longitude !== null;

  return (
    <main className="w-full space-y-6 pb-24 lg:pb-4">
      <NoticeBadge
        message={storeFeedback?.message}
        tone={storeFeedback?.tone === 'error' ? 'error' : 'success'}
        onDismiss={() => setStoreFeedback(null)}
      />

      <PageHeader
        title="Profil Saya"
        subtitle="Ubah data diri Anda serta alamat lapak dan titik koordinat peta (selain nomor WhatsApp)."
        action={savedStore ? (
          <Button asChild variant="outline" className="gap-2 border border-border bg-card text-foreground hover:bg-surface">
            <Link href={`/${savedStore.slug}`} target="_blank" rel="noopener noreferrer">
              <span>Lihat Lapak Publik</span>
              <ExternalLink aria-hidden className="size-4 text-primary-strong" />
            </Link>
          </Button>
        ) : undefined}
      />

      {me.error ? (
        <ErrorBlock error={me.error} onRetry={me.reload} retrying={me.loading} />
      ) : !me.data ? (
        <StatusBlock kind="loading" title="Memuat profil…" />
      ) : (
        <div className="space-y-8">
          {/* Mobile & Tablet Tab Switcher */}
          {canEditStore && (
            <div
              role="tablist"
              aria-label="Bagian profil"
              className="flex w-full items-center gap-1 rounded-xl border border-border bg-card p-1 lg:hidden"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mobileTab === 'user'}
                onClick={() => setMobileTab('user')}
                className={cn(
                  'inline-flex min-h-12 flex-1 cursor-pointer items-center justify-center gap-2 rounded-lg px-3.5 py-2 text-xs font-bold transition-colors sm:text-sm',
                  mobileTab === 'user'
                    ? 'bg-primary text-primary-foreground shadow-xs'
                    : 'text-muted-foreground hover:bg-surface hover:text-foreground',
                )}
              >
                <User aria-hidden className="size-4 shrink-0" />
                <span>Data Diri</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mobileTab === 'store'}
                onClick={() => setMobileTab('store')}
                className={cn(
                  'inline-flex min-h-12 flex-1 cursor-pointer items-center justify-center gap-2 rounded-lg px-3.5 py-2 text-xs font-bold transition-colors sm:text-sm',
                  mobileTab === 'store'
                    ? 'bg-primary text-primary-foreground shadow-xs'
                    : 'text-muted-foreground hover:bg-surface hover:text-foreground',
                )}
              >
                <Store aria-hidden className="size-4 shrink-0" />
                <span>Lapak &amp; Lokasi</span>
              </button>
            </div>
          )}

          {/* Section 1: Identitas Akun */}
          <div className={cn(canEditStore && mobileTab !== 'user' && 'hidden lg:block')}>
            <UserProfileCard
              user={me.data.user}
              roleLabel={store.role === 'pemilik' ? 'Pemilik' : 'Karyawan'}
              onUpdated={() => me.reload()}
            />
          </div>

          {/* Sections 2 & 3: Informasi Lapak + Lokasi Peta */}
          {canEditStore && (
            <div className={cn(mobileTab !== 'store' && 'hidden lg:block')}>
              {storeProfile.error ? (
                <ErrorBlock error={storeProfile.error} onRetry={storeProfile.reload} retrying={storeProfile.loading} />
              ) : !savedStore ? (
                <StatusBlock kind="loading" title="Memuat profil lapak…" />
              ) : (
                <div className="space-y-8 border-t pt-8">
                  {savedStore.status === 'nonaktif' && (
                    <StatusBlock
                      kind="error"
                      title={savedStore.deactivatedBy === 'sistem' ? 'Toko Anda nonaktif otomatis' : 'Toko Anda dinonaktifkan oleh admin'}
                      description={
                        savedStore.deactivatedBy === 'sistem'
                          ? `Toko tidak muncul di pencarian pembeli sampai Anda aktifkan lagi. Alasan: ${savedStore.deactivationReason ?? 'tidak ada transaksi 90 hari terakhir'}.`
                          : `Toko tidak muncul di pencarian pembeli. Alasan: ${savedStore.deactivationReason ?? '-'}. Hubungi kami lewat WhatsApp bantuan untuk mengaktifkannya kembali.`
                      }
                      action={savedStore.deactivatedBy === 'sistem' ? (
                        <div className="space-y-2">
                          <Button type="button" loading={reactivating} onClick={handleReactivate}>Aktifkan toko saya</Button>
                          {reactivateError && <p className="text-sm text-destructive">{reactivateError}</p>}
                        </div>
                      ) : undefined}
                    />
                  )}
                  <form onSubmit={saveStore} className="space-y-8">
                  <ProfileSection
                    title="Informasi Lapak"
                    description="Nama toko, pasar, los, dan kategori utama yang tampil di halaman publik lapak dan hasil pencarian."
                    meta={(
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-surface px-2.5 py-1 text-xs font-semibold text-muted-foreground border">
                        /{savedStore.slug}
                      </span>
                    )}
                  >
                    <div className="space-y-4">
                      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <TextField
                          label="Nama lapak"
                          value={storeName}
                          maxLength={60}
                          onChange={(e) => {
                            setStoreName(e.target.value);
                            if (storeNameError) setStoreNameError(undefined);
                          }}
                          error={storeNameError}
                          required
                        />
                        <div className="space-y-1.5">
                          <label htmlFor="store-category" className="block text-sm font-semibold text-foreground">
                            Kategori dagangan utama
                          </label>
                          <select
                            id="store-category"
                            value={goodsCategory}
                            onChange={(e) => setGoodsCategory(e.target.value as GoodsCategory)}
                            className="h-12 w-full cursor-pointer rounded-xl border border-border bg-card px-3 text-sm text-foreground focus:border-primary focus:outline-none"
                          >
                            {GOODS_CATEGORIES.map((key) => (
                              <option key={key} value={key}>{GOODS_LABELS[key]}</option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <div className="space-y-1.5">
                          <label htmlFor="store-market" className="block text-sm font-semibold text-foreground">
                            Pasar
                          </label>
                          <select
                            id="store-market"
                            value={marketId}
                            onChange={(e) => setMarketId(e.target.value)}
                            className="h-12 w-full cursor-pointer rounded-xl border border-border bg-card px-3 text-sm text-foreground focus:border-primary focus:outline-none"
                          >
                            <option value="">Pilih pasar…</option>
                            {(markets.data?.items ?? []).map((m) => (
                              <option key={m.id} value={m.id}>{m.name}, {m.city}</option>
                            ))}
                          </select>
                        </div>
                        <TextField
                          label="Blok / Los / Alamat lapak"
                          value={stall}
                          maxLength={40}
                          placeholder="Contoh: Blok B No. 12"
                          onChange={(e) => setStall(e.target.value)}
                        />
                      </div>
                    </div>
                  </ProfileSection>

                  <div className="border-t pt-8">
                    <ProfileSection
                      title="Lokasi & Titik Peta"
                      description="Tandai lokasi lapak di Google Maps agar pembeli mudah menemukan lapak Anda pada mode peta Cari Lapak."
                      meta={(
                        <span
                          className={cn(
                            'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold',
                            hasCoords ? 'bg-success-soft text-success-strong' : 'bg-chip text-foreground',
                          )}
                        >
                          <MapPin aria-hidden className="size-3.5" />
                          {hasCoords ? 'Titik peta sudah ditandai' : 'Belum ada titik peta'}
                        </span>
                      )}
                    >
                      <div className="space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <Button
                            type="button"
                            variant="outline"
                            loading={locating}
                            onClick={handleLocateMe}
                            className="w-full gap-2 border border-border bg-card text-sm text-foreground hover:bg-surface sm:w-auto"
                          >
                            <Crosshair aria-hidden className="size-4 text-primary-strong" />
                            Gunakan lokasi saat ini
                          </Button>
                          {hasCoords && (
                            <Button
                              type="button"
                              variant="ghost"
                              onClick={() => {
                                setLatitude(null);
                                setLongitude(null);
                                setLocationAccuracy(null);
                              }}
                              className="w-full gap-1.5 text-sm text-destructive hover:bg-primary-soft/40 sm:w-auto"
                            >
                              <Trash2 aria-hidden className="size-4" />
                              Hapus titik
                            </Button>
                          )}
                        </div>

                        <LocationPickerMap
                          latitude={latitude}
                          longitude={longitude}
                          accuracyMeters={locationAccuracy}
                          onChange={(lat, lng) => {
                            setLatitude(lat);
                            setLongitude(lng);
                            setLocationAccuracy(null);
                          }}
                        />
                        {locationAccuracy !== null && locationAccuracy > 20 && (
                          <p className="text-sm text-muted-foreground">
                            GPS memperkirakan lokasi Anda meleset sampai {Math.round(locationAccuracy)} meter (lingkaran di peta). Geser pin ke titik lapak yang sebenarnya.
                          </p>
                        )}

                        <div>
                          <button
                            type="button"
                            onClick={() => setShowManualCoords((prev) => !prev)}
                            className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 text-xs font-bold text-primary-strong underline-offset-4 hover:underline"
                          >
                            <span>{showManualCoords ? 'Sembunyikan koordinat manual' : 'Atur koordinat manual'}</span>
                            {showManualCoords
                              ? <ChevronUp aria-hidden className="size-3.5" />
                              : <ChevronDown aria-hidden className="size-3.5" />}
                          </button>

                          {showManualCoords && (
                            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                              <TextField
                                label="Lintang (Latitude)"
                                type="number"
                                step="0.000001"
                                placeholder="-7.257500"
                                value={latitude ?? ''}
                                onChange={(e) => {
                                  const raw = e.target.value.trim();
                                  setLatitude(raw === '' ? null : Number(raw));
                                  setLocationAccuracy(null);
                                }}
                              />
                              <TextField
                                label="Bujur (Longitude)"
                                type="number"
                                step="0.000001"
                                placeholder="112.752100"
                                value={longitude ?? ''}
                                onChange={(e) => {
                                  const raw = e.target.value.trim();
                                  setLongitude(raw === '' ? null : Number(raw));
                                  setLocationAccuracy(null);
                                }}
                              />
                            </div>
                          )}
                        </div>

                      </div>
                    </ProfileSection>
                  </div>

                  <div className="border-t pt-8">
                    <ProfileSection
                      title="Pengiriman"
                      description="Atur pengiriman oleh kurir toko Anda sendiri. Isi radius maksimal dan biaya kirim tetap (0 untuk gratis ongkir)."
                      meta={(
                        <span
                          className={cn(
                            'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold',
                            deliveryEnabled ? 'bg-success-soft text-success-strong' : 'bg-chip text-foreground',
                          )}
                        >
                          {deliveryEnabled ? 'Bisa kirim' : 'Ambil di lapak saja'}
                        </span>
                      )}
                    >
                      <div className="space-y-4">
                        {!hasCoords && (
                          <p className="rounded-xl border border-border bg-surface/70 px-3.5 py-2.5 text-xs leading-relaxed text-muted-foreground">
                            Tandai titik lokasi lapak di peta terlebih dahulu untuk mengaktifkan pengiriman.
                          </p>
                        )}

                        <label
                          className={cn(
                            'flex min-h-14 items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3',
                            hasCoords ? 'cursor-pointer' : 'cursor-not-allowed opacity-60',
                          )}
                        >
                          <span className="text-sm">
                            <strong className="block font-semibold text-foreground">Terima pesanan kirim</strong>
                            <span className="text-xs text-muted-foreground">
                              Pembeli dalam radius bisa memilih kirim ke lokasi.
                            </span>
                          </span>
                          <input
                            type="checkbox"
                            checked={deliveryEnabled}
                            disabled={!hasCoords}
                            onChange={(e) => {
                              setDeliveryEnabled(e.target.checked);
                              setDeliveryError(undefined);
                            }}
                            className="size-5 shrink-0 cursor-pointer accent-primary disabled:cursor-not-allowed"
                          />
                        </label>

                        {deliveryEnabled && hasCoords && (
                          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                            <TextField
                              label="Radius kirim (km)"
                              type="number"
                              step="0.5"
                              min="0.5"
                              max="50"
                              placeholder="Contoh: 3"
                              value={deliveryRadiusKm}
                              onChange={(e) => {
                                setDeliveryRadiusKm(e.target.value);
                                setDeliveryError(undefined);
                              }}
                              required
                            />
                            <TextField
                              label="Biaya kirim (Rp, 0 = gratis)"
                              type="number"
                              step="500"
                              min="0"
                              placeholder="0"
                              value={deliveryFee}
                              onChange={(e) => {
                                setDeliveryFee(e.target.value);
                                setDeliveryError(undefined);
                              }}
                            />
                          </div>
                        )}

                        {deliveryError && (
                          <p role="alert" className="rounded-xl bg-primary-soft px-3.5 py-2.5 text-xs font-semibold text-primary-strong">
                            {deliveryError}
                          </p>
                        )}

                        <div className="flex flex-col-reverse gap-2 border-t pt-4 sm:flex-row sm:justify-end">
                          {isStoreDirty && (
                            <Button
                              type="button"
                              variant="outline"
                              onClick={resetStoreForm}
                              className="w-full gap-1.5 border border-border bg-card text-foreground hover:bg-surface sm:w-auto"
                            >
                              <RotateCcw aria-hidden className="size-4" />
                              Reset
                            </Button>
                          )}
                          <Button type="submit" loading={savingStore} disabled={!isStoreDirty} className="w-full gap-2 sm:w-auto">
                            <Save aria-hidden className="size-4" />
                            Simpan Perubahan Lapak
                          </Button>
                        </div>
                      </div>
                    </ProfileSection>
                  </div>
                  </form>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </main>
  );
}
