'use client';

import { phoneSchema } from '@bakulanku/shared';
import { useState, type FormEvent } from 'react';
import { FormError } from '@/components/form-error';
import { Button } from '@/components/ui/button';
import { PhoneField } from '@/components/ui/text-field';
import { api, errorMessage, type ResponseOf } from '@/lib/api';
import { useHydrated } from '@/lib/use-hydrated';
import { OtpStep } from './otp-step';

type User = ResponseOf<'verifyOtp'>['user'];

/** Sign in with a WhatsApp number and a code. The number and code live in memory only. */
export function LoginForm({ onSignedIn }: { onSignedIn: (user: User) => void }) {
  const hydrated = useHydrated();
  const [phone, setPhone] = useState('');
  const [wait, setWait] = useState<number>();
  const [fieldError, setFieldError] = useState<string>();
  const [error, setError] = useState<string>();
  const [sending, setSending] = useState(false);

  const requestCode = () => api.request('requestOtp', { body: { phone } });

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(undefined);
    const valid = phoneSchema.safeParse(phone).success;
    setFieldError(valid ? undefined : 'Nomor WhatsApp tidak valid');
    if (!valid) return;
    setSending(true);
    try {
      setWait((await requestCode()).resendAfterSeconds);
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setSending(false);
    }
  }

  if (wait !== undefined) {
    return (
      <OtpStep
        phone={phone}
        resendAfterSeconds={wait}
        submitLabel="Masuk"
        backLabel="Ganti nomor"
        onBack={() => setWait(undefined)}
        onResend={requestCode}
        onVerify={async (code) => onSignedIn((await api.request('verifyOtp', { body: { phone, code } })).user)}
      />
    );
  }

  return (
    <form onSubmit={submit} method="post" noValidate className="flex flex-col gap-4">
      <PhoneField value={phone} onChange={(event) => setPhone(event.target.value)} error={fieldError} />
      <FormError message={error} />
      <Button type="submit" size="lg" disabled={!hydrated} loading={sending}>Kirim kode</Button>
    </form>
  );
}
