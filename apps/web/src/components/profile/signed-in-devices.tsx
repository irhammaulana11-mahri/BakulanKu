'use client';

import { Smartphone } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { ErrorBlock } from '@/components/error-block';
import { FormError } from '@/components/form-error';
import { ProfileSection } from '@/components/profile/profile-section';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { StatusBlock } from '@/components/ui/status-block';
import { ApiError, api, errorMessage, isLoginRequired, type ResponseOf } from '@/lib/api';
import { forgetSignedIn } from '@/lib/signed-in';
import { useLoad } from '@/lib/use-load';

type Device = ResponseOf<'listSignedInDevices'>['items'][number];

const LOGIN = '/masuk?next=/pedagang/pesanan';
const lastActive = (iso: string) =>
  new Date(iso).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' });

/** Where the owner's account is signed in, with a way to end each device. Ending the device in use is the same as signing out. */
export function SignedInDevices() {
  const router = useRouter();
  const devices = useLoad((signal) => api.request('listSignedInDevices', { signal }), 'signed-in-devices');
  const [asking, setAsking] = useState<string>();
  const [ending, setEnding] = useState<string>();
  const [error, setError] = useState<string>();

  async function end(device: Device) {
    setEnding(device.id);
    setError(undefined);
    try {
      await api.request('endSignedInDevice', { params: { sessionId: device.id } });
      if (device.current) {
        forgetSignedIn();
        router.push(LOGIN);
        return;
      }
      setAsking(undefined);
      devices.reload();
    } catch (failure) {
      if (isLoginRequired(failure)) {
        forgetSignedIn();
        return router.push(LOGIN);
      }
      setError(errorMessage(failure));
      setAsking(undefined);
      // Only "not found" means the list is out of date (the device is already gone); a rate limit or a lost connection changes nothing.
      if (failure instanceof ApiError && failure.status === 404) devices.reload();
    } finally {
      setEnding(undefined);
    }
  }

  return (
    <ProfileSection
      title="Perangkat yang masuk"
      description="HP dan komputer yang sedang masuk dengan akun Anda. Akhiri yang tidak Anda kenal atau sudah tidak dipakai."
    >
      <div role="region" aria-label="Perangkat yang masuk" className="space-y-3">
        {devices.error && !devices.data ? (
          <ErrorBlock error={devices.error} onRetry={devices.reload} retrying={devices.loading} />
        ) : !devices.data ? (
          <StatusBlock kind="loading" title="Memuat perangkat…" />
        ) : devices.data.items.length === 0 ? (
          <StatusBlock kind="empty" title="Belum ada perangkat" />
        ) : (
          <ul className="divide-y">
            {devices.data.items.map((device) => (
              <li key={device.id} className="space-y-3 py-3 first:pt-0 last:pb-0">
                <div className="flex items-start gap-3">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary-strong">
                    <Smartphone aria-hidden className="size-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2 text-sm font-bold text-foreground">
                      <span className="break-words">{device.label}</span>
                      {device.current && <Badge>Perangkat ini</Badge>}
                    </p>
                    <p className="text-xs text-muted-foreground">Terakhir aktif {lastActive(device.lastActiveAt)} WIB</p>
                  </div>
                </div>
                {asking === device.id ? (
                  <div className="space-y-2">
                    <p className="text-sm">
                      {device.current
                        ? 'Anda akan keluar dari perangkat ini.'
                        : `${device.label} akan keluar dan harus masuk lagi dengan kode WhatsApp.`}
                    </p>
                    <div className="flex flex-col gap-2 sm:flex-row">
                      <Button loading={ending === device.id} onClick={() => end(device)}>{device.current ? 'Ya, keluar' : 'Ya, akhiri'}</Button>
                      <Button variant="ghost" disabled={ending === device.id} onClick={() => setAsking(undefined)}>Batal</Button>
                    </div>
                  </div>
                ) : (
                  <Button
                    variant="outline"
                    className="w-full sm:w-auto"
                    aria-label={device.current ? 'Keluar dari perangkat ini' : `Akhiri ${device.label}`}
                    onClick={() => { setError(undefined); setAsking(device.id); }}
                  >
                    {device.current ? 'Keluar' : 'Akhiri'}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
        {Boolean(devices.error) && devices.data && (
          <div className="space-y-2">
            <FormError message="Daftar perangkat belum bisa diperbarui, jadi yang tampil mungkin sudah tidak terbaru." />
            <Button variant="outline" className="w-full sm:w-auto" loading={devices.loading} onClick={devices.reload}>Muat ulang</Button>
          </div>
        )}
        <FormError message={error} />
      </div>
    </ProfileSection>
  );
}
