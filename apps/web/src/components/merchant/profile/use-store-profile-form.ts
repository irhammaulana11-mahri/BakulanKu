'use client';

import type { GOODS_CATEGORIES } from '@bakulanku/shared';
import { useEffect, useState, type FormEvent } from 'react';
import { api, errorMessage, type ResponseOf } from '@/lib/api';
import { storeNameErrorMessage } from '@/lib/registration-form';

type GoodsCategory = (typeof GOODS_CATEGORIES)[number];
export type StoreProfileData = ResponseOf<'getStoreProfile'>;

/** State and actions of the store profile form (name, market, stall, category, coordinates). */
export function useStoreProfileForm(args: {
  storeId: string;
  canEditStore: boolean;
  loaded: StoreProfileData | null | undefined;
}) {
  const { storeId, canEditStore, loaded } = args;

  const [savedStore, setSavedStore] = useState<StoreProfileData | null>(null);
  const [storeName, setStoreName] = useState('');
  const [marketId, setMarketId] = useState('');
  const [stall, setStall] = useState('');
  const [goodsCategory, setGoodsCategory] = useState<GoodsCategory>('sayur_buah');
  const [latitude, setLatitude] = useState<number | null>(null);
  const [longitude, setLongitude] = useState<number | null>(null);
  const [locating, setLocating] = useState(false);
  const [locationAccuracy, setLocationAccuracy] = useState<number | null>(null);
  const [savingStore, setSavingStore] = useState(false);
  const [storeNameError, setStoreNameError] = useState<string>();
  const [storeFeedback, setStoreFeedback] = useState<{ tone: 'success' | 'error'; message: string } | null>(null);
  const [reactivating, setReactivating] = useState(false);
  const [reactivateError, setReactivateError] = useState<string>();

  useEffect(() => {
    if (!loaded) return;
    setSavedStore(loaded);
    setStoreName(loaded.name);
    setMarketId(loaded.marketId ?? '');
    setStall(loaded.stall ?? '');
    setGoodsCategory(loaded.goodsCategory);
    setLatitude(loaded.latitude);
    setLongitude(loaded.longitude);
  }, [loaded]);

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
        params: { storeId },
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
      const updated = await api.request('reactivateStore', { params: { storeId } });
      setSavedStore(updated);
    } catch (failure) {
      setReactivateError(errorMessage(failure));
    } finally {
      setReactivating(false);
    }
  }

  return {
    savedStore, storeName, setStoreName, marketId, setMarketId, stall, setStall,
    goodsCategory, setGoodsCategory, latitude, setLatitude, longitude, setLongitude,
    locating, locationAccuracy, setLocationAccuracy, savingStore, storeNameError,
    setStoreNameError, storeFeedback, setStoreFeedback, reactivating, reactivateError,
    isStoreDirty, resetStoreForm, handleLocateMe, saveStore, handleReactivate,
  };
}
