'use client';

import { Button } from '@/components/ui/button';
import { StatusBlock } from '@/components/ui/status-block';
import { type ResponseOf } from '@/lib/api';

type StoreProfileData = ResponseOf<'getStoreProfile'>;

/** Tells the owner their store is inactive and, when the system did it, lets them reactivate it. */
export function StoreInactiveNotice({ store, reactivating, reactivateError, onReactivate }: {
  store: StoreProfileData;
  reactivating: boolean;
  reactivateError: string | undefined;
  onReactivate: () => void;
}) {
  return (
        <StatusBlock
          kind="error"
          title={store.deactivatedBy === 'sistem' ? 'Toko Anda nonaktif otomatis' : 'Toko Anda dinonaktifkan oleh admin'}
          description={
            store.deactivatedBy === 'sistem'
              ? `Toko tidak muncul di pencarian pembeli sampai Anda aktifkan lagi. Alasan: ${store.deactivationReason ?? 'tidak ada transaksi 90 hari terakhir'}.`
              : `Toko tidak muncul di pencarian pembeli. Alasan: ${store.deactivationReason ?? '-'}. Hubungi kami lewat WhatsApp bantuan untuk mengaktifkannya kembali.`
          }
          action={store.deactivatedBy === 'sistem' ? (
            <div className="space-y-2">
              <Button type="button" loading={reactivating} onClick={onReactivate}>Aktifkan toko saya</Button>
              {reactivateError && <p className="text-sm text-destructive">{reactivateError}</p>}
            </div>
          ) : undefined}
        />
  );
}
