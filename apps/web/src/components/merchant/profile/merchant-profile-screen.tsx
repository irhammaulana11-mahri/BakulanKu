'use client';

import { ExternalLink } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { ErrorBlock } from '@/components/error-block';
import { MerchantStoreProvider, useMerchantStore } from '@/components/merchant/merchant-store';
import { PageHeader } from '@/components/merchant/page-header';
import { SignedInDevices } from '@/components/profile/signed-in-devices';
import { UserProfileCard } from '@/components/profile/user-profile-card';
import { Button } from '@/components/ui/button';
import { NoticeBadge } from '@/components/ui/notice-badge';
import { StatusBlock } from '@/components/ui/status-block';
import { api } from '@/lib/api';
import { useLoad } from '@/lib/use-load';
import { cn } from '@/lib/utils';
import { ProfileMobileTabs, type MobileTab } from './profile-mobile-tabs';
import { StoreInactiveNotice } from './profile-store-inactive-notice';
import { StoreInfoSection } from './profile-store-info-section';
import { StoreLocationSection } from './profile-store-location-section';
import { useStoreProfileForm, type StoreProfileData } from './use-store-profile-form';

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

  const [mobileTab, setMobileTab] = useState<MobileTab>('user');

  const form = useStoreProfileForm({
    storeId: store.storeId,
    canEditStore,
    loaded: storeProfile.data,
  });
  const {
    savedStore, storeName, setStoreName, marketId, setMarketId, stall, setStall,
    goodsCategory, setGoodsCategory, latitude, setLatitude, longitude, setLongitude,
    locating, locationAccuracy, setLocationAccuracy, savingStore, storeNameError,
    setStoreNameError, storeFeedback, setStoreFeedback, reactivating, reactivateError,
    isStoreDirty, resetStoreForm, handleLocateMe, saveStore, handleReactivate,
  } = form;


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
