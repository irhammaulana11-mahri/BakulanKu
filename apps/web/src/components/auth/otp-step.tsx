'use client';

import { OTP_LENGTH, type apiSchema } from '@bakulanku/shared';
import { useEffect, useState, type FormEvent } from 'react';
import type { z } from 'zod';
import { FormError } from '@/components/form-error';
import { Button } from '@/components/ui/button';
import { TextField } from '@/components/ui/text-field';
import { ApiError, errorMessage } from '@/lib/api';
import { digitsOnly, secondsLeft } from '@/lib/login';

type Sent = z.output<typeof apiSchema.otpSent>;

interface OtpStepProps {
  /** As the person typed it; absent when the page was reloaded (we do not keep numbers). */
  phone?: string;
  resendAfterSeconds: number;
  submitLabel: string;
  backLabel: string;
  compact?: boolean;
  onVerify: (code: string) => Promise<void>;
  onResend: () => Promise<Sent>;
  onBack: () => void;
}

/** Enter the 6-digit WhatsApp code, or ask for a new one after the wait. Used by login and sign-up. */
export function OtpStep({ phone, resendAfterSeconds, submitLabel, backLabel, compact = false, onVerify, onResend, onBack }: OtpStepProps) {
  const [code, setCode] = useState('');
  const [error, setError] = useState<string>();
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState<'verify' | 'resend'>();
  // A deadline rather than a counter: it stays right while the phone is on WhatsApp reading the code.
  const [deadline, setDeadline] = useState(() => Date.now() + resendAfterSeconds * 1000);
  const [now, setNow] = useState(() => Date.now());
  const wait = secondsLeft(deadline, now);

  const counting = wait > 0;

  useEffect(() => {
    if (!counting) return;
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, [counting]);

  function startWait(seconds: number) {
    const from = Date.now();
    setNow(from);
    setDeadline(from + seconds * 1000);
  }

  async function run(kind: 'verify' | 'resend', work: () => Promise<void>) {
    setBusy(kind);
    setError(undefined);
    setNotice('');
    try {
      await work();
    } catch (failure) {
      setError(errorMessage(failure));
      if (failure instanceof ApiError && failure.retryAfterSeconds) startWait(failure.retryAfterSeconds);
    } finally {
      setBusy(undefined);
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (code.length < OTP_LENGTH) return setError(`Isi ${OTP_LENGTH} angka kodenya.`);
    void run('verify', () => onVerify(code));
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <p className={compact ? 'text-sm leading-relaxed text-muted-foreground' : undefined}>
        Kami kirim kode {OTP_LENGTH} angka lewat WhatsApp ke {phone ? <strong className="whitespace-nowrap">{phone}</strong> : 'nomor Anda'}.
        Jangan berikan kode itu kepada siapa pun.
      </p>
      <TextField
        subtle={compact}
        label={`Kode ${OTP_LENGTH} angka`}
        inputMode="numeric"
        autoComplete="one-time-code"
        autoFocus
        maxLength={OTP_LENGTH}
        placeholder={compact ? '••••••' : undefined}
        className={compact ? 'text-center text-2xl font-extrabold tracking-[0.45em] tabular-nums' : undefined}
        value={code}
        onChange={(event) => setCode(digitsOnly(event.target.value))}
      />
      <FormError message={error} />
      <p role="status" className="text-xs font-semibold text-success-strong empty:hidden">{notice}</p>
      {compact ? (
        <>
          <div className="flex justify-center">
            <button
              type="button"
              disabled={counting || busy !== undefined}
              onClick={() => run('resend', async () => {
                const sent = await onResend();
                startWait(sent.resendAfterSeconds);
                setNotice('Kode baru sudah dikirim.');
              })}
              className="cursor-pointer text-xs font-semibold text-primary-strong hover:underline disabled:cursor-not-allowed disabled:text-muted-foreground disabled:no-underline"
            >
              {busy === 'resend'
                ? 'Mengirim ulang kode…'
                : wait > 0
                  ? `Kirim ulang kode (${wait} detik)`
                  : 'Kirim ulang kode'}
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2.5 pt-1">
            <Button
              type="button"
              variant="ghost"
              disabled={busy !== undefined}
              onClick={onBack}
              className="border border-border bg-card text-foreground hover:bg-surface"
            >
              {backLabel}
            </Button>
            <Button type="submit" loading={busy === 'verify'} disabled={busy === 'resend'}>
              {submitLabel}
            </Button>
          </div>
        </>
      ) : (
        <>
          <Button type="submit" size="lg" loading={busy === 'verify'} disabled={busy === 'resend'}>{submitLabel}</Button>
          <Button
            type="button"
            variant="outline"
            // One request at a time: a resend while verifying would replace the code being checked.
            disabled={counting || busy !== undefined}
            loading={busy === 'resend'}
            onClick={() => run('resend', async () => {
              const sent = await onResend();
              startWait(sent.resendAfterSeconds);
              setNotice('Kode baru sudah dikirim.');
            })}
          >
            {wait > 0 ? `Kirim ulang kode (${wait} detik)` : 'Kirim ulang kode'}
          </Button>
          <Button type="button" variant="ghost" disabled={busy !== undefined} onClick={onBack}>{backLabel}</Button>
        </>
      )}
    </form>
  );
}
