'use client';

import { GOODS_CATEGORIES } from '@bakulanku/shared';
import { ExternalLink } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState, type FormEvent } from 'react';
import { ErrorBlock } from '@/components/error-block';
import { MerchantStoreProvider, useMerchantStore } from '@/components/merchant/merchant-store';
import { PageHeader } from '@/components/merchant/page-header';
import { SignedInDevices } from '@/components/profile/signed-in-devices';
import { UserProfileCard } from '@/components/profile/user-profile-card';
import { Button } from '@/components/ui/button';
import { NoticeBadge } from '@/components/ui/notice-badge';
import { StatusBlock } from '@/components/ui/status-block';
import { api, errorMessage, type ResponseOf } from '@/lib/api';
import { storeNameErrorMessage } from '@/lib/registration-form';
import { useLoad } from '@/lib/use-load';
import { cn } from '@/lib/utils';
import { ProfileMobileTabs, type MobileTab } from './profile-mobile-tabs';
import { StoreInactiveNotice } from './profile-store-inactive-notice';
import { StoreInfoSection } from './profile-store-info-section';
import { StoreLocationSection } from './profile-store-location-section';

type GoodsCategory = (typeof GOODS_CATEGORIES)[number];
type StoreProfileData = ResponseOf<'getStoreProfile'>;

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
  }, [storeProfile.data]);

  const isStoreDirty = Boolean(savedStore) && (
    storeName.trim() !== savedStore!.name.trim()
    || marketId !== (savedStore!.marketId ?? '')
    || stall.trim() !== (savedStore!.stall ?? '')
    || goodsCategory !== savedStore!.goodsCategory
    || latitude !== savedStore!.latitude
    || longitude !== savedStore!.longitude
  );

  function resetStoreForm() {
    if (!savedStore) return;
    setStoreName(savedStore.name);
    setMarketId(savedStore.marketId ?? '');
    setStall(savedStore.stall ?? '');
    setGoodsCategory(savedStore.goodsCategory);
    setLatitude(savedStore.latitude);
    setLongitude(savedStore.longitude);
    setStoreNameError(undefined);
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
    const coordsChanged = latitude !== savedStore?.latitude || longitude !== savedStore?.longitude;
    setSavingStore(true);
    setStoreNameError(undefined);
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
        },
      });
      setSavedStore(updated);
      setStoreName(updated.name);
      setMarketId(updated.marketId ?? '');
      setStall(updated.stall ?? '');
      setGoodsCategory(updated.goodsCategory);
      setLatitude(updated.latitude);
      setLongitude(updated.longitude);
      setStoreFeedback({ tone: 'success', message: 'Profil, alamat lapak, dan titik koordinat berhasil disimpan.' });
    } catch (failure) {
      const nameError = storeNameErrorMessage(failure);
      if (nameError) {
        setStoreNameError(nameError);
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
            <ProfileMobileTabs value={mobileTab} onChange={setMobileTab} />
          )}

          {/* Section 1: Identitas Akun */}
          <div className={cn(canEditStore && mobileTab !== 'user' && 'hidden lg:block')}>
            <UserProfileCard
              user={me.data.user}
              roleLabel={store.role === 'pemilik' ? 'Pemilik' : 'Karyawan'}
              onUpdated={() => me.reload()}
            />
            {store.role === 'pemilik' && (
              <div className="mt-8 border-t pt-8">
                <SignedInDevices />
              </div>
            )}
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
                    <StoreInactiveNotice
                      store={savedStore}
                      reactivating={reactivating}
                      reactivateError={reactivateError}
                      onReactivate={handleReactivate}
                    />
                  )}
                  <form onSubmit={saveStore} className="space-y-8">
                  <StoreInfoSection
                    savedStore={savedStore}
                    storeName={storeName}
                    storeNameError={storeNameError}
                    onNameChange={(value) => {
                      setStoreName(value);
                      if (storeNameError) setStoreNameError(undefined);
                    }}
                    goodsCategory={goodsCategory}
                    onCategoryChange={setGoodsCategory}
                    marketId={marketId}
                    onMarketChange={setMarketId}
                    markets={markets.data}
                    stall={stall}
                    onStallChange={setStall}
                  />

                  <div className="border-t pt-8">
                    <StoreLocationSection
                      latitude={latitude}
                      longitude={longitude}
                      accuracy={locationAccuracy}
                      locating={locating}
                      isDirty={isStoreDirty}
                      saving={savingStore}
                      onLocate={handleLocateMe}
                      onClear={() => {
                        setLatitude(null);
                        setLongitude(null);
                        setLocationAccuracy(null);
                      }}
                      onPick={(lat, lng) => {
                        setLatitude(lat);
                        setLongitude(lng);
                        setLocationAccuracy(null);
                      }}
                      onLatitude={(value) => {
                        setLatitude(value);
                        setLocationAccuracy(null);
                      }}
                      onLongitude={(value) => {
                        setLongitude(value);
                        setLocationAccuracy(null);
                      }}
                      onReset={resetStoreForm}
                    />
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
