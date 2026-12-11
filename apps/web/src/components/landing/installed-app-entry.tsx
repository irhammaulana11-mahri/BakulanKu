'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { api } from '@/lib/api';

/**
 * The installed app always opens on "/" (the manifest `start_url` stays fixed so Chrome keeps it as the same app), which is
 * the landing page. When it was opened from the home-screen icon and the person is already signed in as a stall member,
 * go on to the stall. An ordinary browser visit is left alone and makes no request; this only reads `/v1/me` and never
 * touches the session. Any failure (no sign-in, no signal) just leaves the landing page as it is.
 */
export function InstalledAppEntry() {
  const router = useRouter();
  useEffect(() => {
    if (!window.matchMedia('(display-mode: standalone)').matches) return;
    const controller = new AbortController();
    api
      .request('getMe', { signal: controller.signal })
      .then(({ stores }) => {
        if (stores.some((store) => store.role === 'pemilik' || store.role === 'karyawan')) router.replace('/pedagang/pesanan');
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [router]);
  return null;
}
