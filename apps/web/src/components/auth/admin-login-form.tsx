'use client';

import { apiSchema } from '@bakulanku/shared';
import { Eye, EyeOff, KeyRound, Lock, Mail } from 'lucide-react';
import { useId, useState, type FormEvent } from 'react';
import { FormError } from '@/components/form-error';
import { Button } from '@/components/ui/button';
import { inputClass } from '@/components/ui/form-controls';
import { api, errorMessage, type ResponseOf } from '@/lib/api';
import { digitsOnly } from '@/lib/login';
import { useHydrated } from '@/lib/use-hydrated';
import { cn } from '@/lib/utils';

type User = ResponseOf<'adminLogin'>['user'];

const fieldClass = cn(inputClass, 'rounded-xl text-sm');

/** Admin sign-in: e-mail, password and authenticator code together. Nothing is kept after the request. */
export function AdminLoginForm({ onSignedIn }: { onSignedIn: (user: User) => void }) {
  const hydrated = useHydrated();
  const emailId = useId();
  const passwordId = useId();
  const codeId = useId();
  const codeHintId = useId();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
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
      <div className="flex flex-col gap-1.5">
        <label htmlFor={emailId} className="text-sm font-semibold text-foreground">
          Surel
        </label>
        <div className="relative flex items-center">
          <Mail aria-hidden className="pointer-events-none absolute left-3.5 size-4 text-muted-foreground" />
          <input
            id={emailId}
            type="email"
            inputMode="email"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            placeholder="admin@bakulanku.org"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            className={cn(fieldClass, 'pl-10 pr-3.5')}
          />
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor={passwordId} className="text-sm font-semibold text-foreground">
          Kata sandi
        </label>
        <div className="relative flex items-center">
          <Lock aria-hidden className="pointer-events-none absolute left-3.5 size-4 text-muted-foreground" />
          <input
            id={passwordId}
            type={showPassword ? 'text' : 'password'}
            autoComplete="current-password"
            placeholder="Masukkan kata sandi"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            className={cn(fieldClass, 'pl-10 pr-11')}
          />
          <button
            type="button"
            onClick={() => setShowPassword((prev) => !prev)}
            aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
            className="absolute right-1.5 inline-flex size-9 cursor-pointer items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-surface hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
          >
            {showPassword ? <EyeOff aria-hidden className="size-4" /> : <Eye aria-hidden className="size-4" />}
          </button>
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor={codeId} className="text-sm font-semibold text-foreground">
          Kode authenticator
        </label>
        <div className="relative flex items-center">
          <KeyRound aria-hidden className="pointer-events-none absolute left-3.5 size-4 text-muted-foreground" />
          <input
            id={codeId}
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            aria-describedby={codeHintId}
            placeholder="000000"
            value={code}
            onChange={(event) => setCode(digitsOnly(event.target.value))}
            className={cn(fieldClass, 'pl-10 pr-10 text-center font-mono text-lg font-extrabold tracking-[0.35em] placeholder:font-normal placeholder:tracking-[0.35em]')}
          />
        </div>
        <p id={codeHintId} className="text-xs text-muted-foreground">
          6 angka dari aplikasi authenticator Anda.
        </p>
      </div>

      <FormError message={error} />

      <Button type="submit" size="lg" className="mt-1 w-full" disabled={!hydrated} loading={sending}>
        Masuk
      </Button>
    </form>
  );
}
