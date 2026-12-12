'use client';

import { REAUTH_WINDOW_MINUTES } from '@bakulanku/shared';
import { Loader2, ShieldCheck } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { OtpStep } from '@/components/auth/otp-step';
import { FormError } from '@/components/form-error';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Sheet } from '@/components/ui/sheet';
import { ApiError, api, errorMessage } from '@/lib/api';
import { setReauthHandler } from '@/lib/api/client';

type Phase =
  | { kind: 'closed' }
  | { kind: 'sending' }
  | { kind: 'code'; resendAfterSeconds: number }
  | { kind: 'failed'; message: string };

/**
 * The owner's confirmation for sensitive actions (rule 4). The API answers 403 `reauth_required`; the api client then
 * calls the handler registered here, which asks for a WhatsApp code in a sheet and resolves true once it was accepted
 * (the client sends the same request again) or false when the person closes it. One sheet serves requests that arrive
 * together.
 */
export function ReauthProvider({ children }: { children: ReactNode }) {
  const [phase, setPhase] = useState<Phase>({ kind: 'closed' });
  const waiting = useRef<((confirmed: boolean) => void)[]>([]);
  const open = phase.kind !== 'closed';

  const finish = useCallback((confirmed: boolean) => {
    setPhase({ kind: 'closed' });
    for (const resolve of waiting.current.splice(0)) resolve(confirmed);
  }, []);

  const requestCode = useCallback(async () => {
    setPhase({ kind: 'sending' });
    try {
      const sent = await api.request('requestReauth');
      setPhase({ kind: 'code', resendAfterSeconds: sent.resendAfterSeconds });
    } catch (error) {
      // A code asked for a moment ago is still good: let the person type it and wait before asking again.
      if (error instanceof ApiError && error.status === 429 && error.retryAfterSeconds) {
        setPhase({ kind: 'code', resendAfterSeconds: error.retryAfterSeconds });
      } else {
        setPhase({ kind: 'failed', message: errorMessage(error) });
      }
    }
  }, []);

  useEffect(() => {
    setReauthHandler(() => new Promise<boolean>((resolve) => {
      const first = waiting.current.length === 0;
      waiting.current.push(resolve);
      if (first) void requestCode();
    }));
    return () => {
      setReauthHandler(undefined);
      for (const resolve of waiting.current.splice(0)) resolve(false);
    };
  }, [requestCode]);

  return (
    <>
      {children}
      <Sheet
        open={open}
        onOpenChange={(next) => !next && finish(false)}
        title="Verifikasi Keamanan"
        description="Aksi ini penting, jadi kami pastikan ini Anda."
      >
        <div className="mb-4 flex items-center justify-between gap-2 rounded-xl border border-border bg-surface/70 px-3.5 py-2.5">
          <span className="inline-flex items-center gap-2 text-xs font-bold text-foreground">
            <ShieldCheck aria-hidden className="size-4 text-primary-strong" />
            WhatsApp
          </span>
          <Badge tone="outline">Berlaku {REAUTH_WINDOW_MINUTES} menit</Badge>
        </div>

        {phase.kind === 'sending' && (
          <div role="status" className="flex items-center gap-2.5 rounded-xl border bg-card p-4 text-sm text-muted-foreground">
            <Loader2 aria-hidden className="size-4 animate-spin text-primary-strong" />
            <span>Mengirim kode 6 angka lewat WhatsApp…</span>
          </div>
        )}
        {phase.kind === 'failed' && (
          <div className="flex flex-col gap-3">
            <FormError message={phase.message} />
            <div className="grid grid-cols-2 gap-2.5">
              <Button variant="ghost" onClick={() => finish(false)} className="border border-border bg-card text-foreground hover:bg-surface">
                Batal
              </Button>
              <Button onClick={() => void requestCode()}>Kirim kode lagi</Button>
            </div>
          </div>
        )}
        {phase.kind === 'code' && (
          <OtpStep
            compact
            resendAfterSeconds={phase.resendAfterSeconds}
            submitLabel="Konfirmasi"
            backLabel="Batal"
            onVerify={async (code) => {
              await api.request('verifyReauth', { body: { code } });
              finish(true);
            }}
            onResend={() => api.request('requestReauth')}
            onBack={() => finish(false)}
          />
        )}
      </Sheet>
    </>
  );
}
