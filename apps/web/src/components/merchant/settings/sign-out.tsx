'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { FormError } from '@/components/form-error';
import { Button } from '@/components/ui/button';
import { api, errorMessage, isLoginRequired } from '@/lib/api';
import { forgetSignedIn } from '@/lib/signed-in';

const LOGIN = '/masuk?next=/pedagang/pesanan';

/** Signing out here, or on every device when a phone is lost. */
export function SignOut() {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [leaving, setLeaving] = useState<'logout' | 'logoutAll'>();
  const [error, setError] = useState<string>();

  async function leave(how: 'logout' | 'logoutAll') {
    setLeaving(how);
    setError(undefined);
    try {
      await api.request(how);
      try { window.localStorage.removeItem('bk_lapak'); } catch { /* nothing to clear */ }
      forgetSignedIn();
      router.push(LOGIN);
    } catch (failure) {
      // Already signed out is what was asked for.
      if (isLoginRequired(failure)) return router.push(LOGIN);
      setError(errorMessage(failure));
      setLeaving(undefined);
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <Button variant="outline" loading={leaving === 'logout'} onClick={() => leave('logout')}>Keluar</Button>
      {confirming ? (
        <>
          <p className="text-sm">Semua HP dan komputer yang masuk dengan nomor ini akan keluar.</p>
          <Button loading={leaving === 'logoutAll'} onClick={() => leave('logoutAll')}>Ya, keluar semua</Button>
          <Button variant="ghost" onClick={() => setConfirming(false)}>Batal</Button>
        </>
      ) : (
        <Button variant="ghost" onClick={() => setConfirming(true)}>Keluar dari semua HP</Button>
      )}
      <FormError message={error} />
    </div>
  );
}
