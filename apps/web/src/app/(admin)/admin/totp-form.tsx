'use client';

import { useState, type FormEvent } from 'react';
import { FormError } from '@/components/form-error';
import { Button } from '@/components/ui/button';
import { TextField } from '@/components/ui/text-field';
import { api, errorMessage, isLoginRequired } from '@/lib/api';
import { digitsOnly } from '@/lib/login';

/** The second step for admins: the 6-digit code from their authenticator app. */
export function TotpForm({ onVerified, onAccessLost }: { onVerified: () => void; onAccessLost: (error: unknown) => void }) {
  const [code, setCode] = useState('');
  const [error, setError] = useState<string>();
  const [sending, setSending] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (code.length !== 6) return setError('Kode terdiri dari 6 angka');
    setSending(true);
    setError(undefined);
    try {
      await api.request('verifyAdminTotp', { body: { code } });
      onVerified();
    } catch (failure) {
      if (isLoginRequired(failure)) onAccessLost(failure);
      else setError(errorMessage(failure));
    } finally {
      setSending(false);
    }
  }

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-4">
      <TextField
        label="Kode dari aplikasi authenticator"
        value={code}
        onChange={(event) => setCode(digitsOnly(event.target.value).slice(0, 6))}
        inputMode="numeric"
        autoComplete="one-time-code"
        hint="6 angka, berganti tiap 30 detik. Berlaku selama sesi admin: paling lama 8 jam, dan berakhir bila 15 menit tidak aktif."
      />
      <FormError message={error} />
      <Button type="submit" size="lg" loading={sending}>Buka halaman admin</Button>
    </form>
  );
}
