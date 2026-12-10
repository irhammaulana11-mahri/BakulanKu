'use client';

import { apiSchema } from '@bakulanku/shared';
import { useState, type FormEvent } from 'react';
import { FormError } from '@/components/form-error';
import { Button } from '@/components/ui/button';
import { TextField } from '@/components/ui/text-field';
import { api, errorMessage, type ResponseOf } from '@/lib/api';
import { digitsOnly } from '@/lib/login';
import { useHydrated } from '@/lib/use-hydrated';

type User = ResponseOf<'adminLogin'>['user'];

/** Admin sign-in: e-mail, password and authenticator code together. Nothing is kept after the request. */
export function AdminLoginForm({ onSignedIn }: { onSignedIn: (user: User) => void }) {
  const hydrated = useHydrated();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState<string>();
  const [sending, setSending] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (sending) return;
    setError(undefined);
    const body = { email: email.trim(), password, code };
    if (!apiSchema.adminLoginBody.safeParse(body).success) {
      return setError('Isi surel, kata sandi, dan kode 6 angka dari aplikasi authenticator.');
    }
    setSending(true);
    try {
      onSignedIn((await api.request('adminLogin', { body })).user);
    } catch (failure) {
      setError(errorMessage(failure));
      setPassword('');
      setCode('');
    } finally {
      setSending(false);
    }
  }

  return (
    <form onSubmit={submit} method="post" noValidate className="flex flex-col gap-4">
      <TextField label="Surel" type="email" inputMode="email" autoComplete="username" autoCapitalize="none" spellCheck={false}
        value={email} onChange={(event) => setEmail(event.target.value)} />
      <TextField label="Kata sandi" type="password" autoComplete="current-password"
        value={password} onChange={(event) => setPassword(event.target.value)} />
      <TextField label="Kode authenticator" inputMode="numeric" autoComplete="one-time-code" maxLength={6} hint="6 angka dari aplikasi authenticator Anda"
        value={code} onChange={(event) => setCode(digitsOnly(event.target.value))} />
      <FormError message={error} />
      <Button type="submit" size="lg" disabled={!hydrated} loading={sending}>Masuk</Button>
    </form>
  );
}
