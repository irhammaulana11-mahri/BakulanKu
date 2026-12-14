'use client';

import { OTP_LENGTH, type apiSchema } from '@bakulanku/shared';
import { useEffect, useId, useState, type FormEvent } from 'react';
import type { z } from 'zod';
import { FormError } from '@/components/form-error';
import { Button } from '@/components/ui/button';
import { ApiError, errorMessage } from '@/lib/api';
import { digitsOnly, secondsLeft } from '@/lib/login';
import { cn } from '@/lib/utils';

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

function OtpPinInput({
  value,
  onChange,
  hasError,
  disabled,
}: {
  value: string;
  onChange: (next: string) => void;
  hasError: boolean;
  disabled: boolean;
}) {
  const inputId = useId();
  const [focused, setFocused] = useState(false);
  const activeIndex = Math.min(value.length, OTP_LENGTH - 1);

  return (
    <div className="space-y-2">
      <label htmlFor={inputId} className="block text-sm font-bold text-foreground">
        Kode {OTP_LENGTH} angka
      </label>
      <div className="relative">
        <div className="grid grid-cols-6 gap-2 sm:gap-2.5" aria-hidden="true">
          {Array.from({ length: OTP_LENGTH }, (_, index) => {
            const char = value[index] ?? '';
            const isCurrent = focused && index === activeIndex;
            const filled = char !== '';
            return (
              <div
                key={index}
                className={cn(
                  'flex h-13 items-center justify-center rounded-xl border bg-card text-xl font-extrabold tabular-nums transition-all sm:h-14 sm:text-2xl',
                  hasError
                    ? 'border-destructive text-destructive'
                    : isCurrent
                      ? 'border-primary ring-2 ring-primary/25 text-foreground'
                      : filled
                        ? 'border-primary/50 bg-surface/60 text-foreground'
                        : 'border-border text-muted-foreground',
                  disabled && 'opacity-60',
                )}
              >
                {char ? (
                  char
                ) : isCurrent ? (
                  <span className="h-5 w-0.5 animate-pulse rounded-full bg-primary-strong" />
                ) : (
                  <span className="size-1.5 rounded-full bg-border" />
                )}
              </div>
            );
          })}
        </div>
        <input
          id={inputId}
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          autoFocus
          maxLength={OTP_LENGTH}
          disabled={disabled}
          value={value}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onChange={(event) => onChange(digitsOnly(event.target.value).slice(0, OTP_LENGTH))}
          className="absolute inset-0 h-full w-full cursor-text rounded-xl bg-transparent text-transparent caret-transparent selection:bg-transparent focus:outline-none"
        />
      </div>
    </div>
  );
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
      <p className={compact ? 'text-sm leading-relaxed text-muted-foreground' : 'text-sm leading-relaxed text-muted-foreground'}>
        Masukkan kode {OTP_LENGTH} angka yang dikirim lewat WhatsApp ke {phone ? <strong className="whitespace-nowrap text-foreground">{phone}</strong> : 'nomor Anda'}.
        Jangan bagikan kode ini kepada siapa pun.
      </p>
      <OtpPinInput
        value={code}
        onChange={(next) => {
          setCode(next);
          if (error) setError(undefined);
        }}
        hasError={Boolean(error)}
        disabled={busy !== undefined}
      />
      <FormError message={error} />
      <p role="status" className="text-xs font-semibold text-success-strong empty:hidden">{notice}</p>
      {compact ? (
        <>
          <div className="flex flex-wrap items-center justify-center gap-1.5 pt-0.5 text-xs text-muted-foreground">
            <span>Belum terima kode?</span>
            <button
              type="button"
              disabled={counting || busy !== undefined}
              onClick={() => run('resend', async () => {
                const sent = await onResend();
                startWait(sent.resendAfterSeconds);
                setNotice('Kode baru sudah dikirim.');
              })}
              className="inline-flex min-h-12 min-w-12 cursor-pointer items-center justify-center px-2 font-bold text-primary-strong hover:underline disabled:cursor-not-allowed disabled:text-muted-foreground disabled:no-underline"
            >
              {busy === 'resend'
                ? 'Mengirim ulang…'
                : wait > 0
                  ? `Kirim ulang (${wait} dtk)`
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
