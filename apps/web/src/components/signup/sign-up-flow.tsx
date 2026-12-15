'use client';

import { CircleCheck, Clock, Info } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { OtpStep } from '@/components/auth/otp-step';
import { ErrorBlock } from '@/components/error-block';
import { FormError } from '@/components/form-error';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ApiError, api, errorMessage, type ResponseOf } from '@/lib/api';
import { EMPTY_FORM, type RegistrationBody } from '@/lib/registration-form';
import { RegistrationForm } from './registration-form';
import { StallPhotoStep } from './stall-photo-step';

/**
 * Only the random registration id is kept, and only for this tab: a cheap phone may reload the page
 * while the person reads the code in WhatsApp. No name, number or code is stored.
 */
const KEY = 'bakulanku:pendaftaran';
const stored = {
  get: () => {
    try { return sessionStorage.getItem(KEY); } catch { return null; }
  },
  set: (id: string) => {
    try { sessionStorage.setItem(KEY, id); } catch { /* private mode: only the reload recovery is lost */ }
  },
  clear: () => {
    try { sessionStorage.removeItem(KEY); } catch { /* see above */ }
  },
};

type Status = ResponseOf<'getRegistration'>;
type View =
  | { step: 'form' }
  | { step: 'photo'; id: string; phone?: string; error?: string }
  | { step: 'code'; id: string; wait: number; phone?: string; error?: string }
  | { step: 'status'; id: string; registration: Status }
  | { step: 'taken'; message: string }
  | { step: 'failed'; id: string; error: unknown };

function waitFromRateLimit(error: ApiError): number {
  if (error.retryAfterSeconds && error.retryAfterSeconds > 0) return error.retryAfterSeconds;
  const match = /(\d+)\s*detik/i.exec(error.message);
  if (match) {
    const seconds = Number(match[1]);
    if (Number.isFinite(seconds) && seconds > 0) return seconds;
  }
  return 45;
}

const STEPS = {
  form: [1, 'Data lapak'],
  photo: [2, 'Foto lapak'],
  code: [3, 'Kode WhatsApp'],
  status: [4, 'Status pendaftaran'],
} as const;

type Heading = 'h2' | 'h3';

function Result({ as: Title, icon, title, children }: { as: Heading; icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <Card className="flex flex-col items-center gap-3 py-8 text-center">
      {icon}
      <Title className="text-xl font-extrabold">{title}</Title>
      {children}
    </Card>
  );
}

/** The 4-step merchant sign-up on /daftar. `heading` fits the page outline. */
export function SignUpFlow({ heading }: { heading: Heading }) {
  const [view, setView] = useState<View>({ step: 'form' });
  const [values, setValues] = useState(EMPTY_FORM);
  const [checking, setChecking] = useState(false);
  const [checkError, setCheckError] = useState<string>();
  // Sending unchanged data again would only hit the resend limit: go back to the photo/code instead.
  const sent = useRef<{ data: string; id: string; resendAt: number; phone: string; photoUploaded: boolean; otpRequested: boolean }>(undefined);

  const restart = useCallback(() => {
    stored.clear();
    sent.current = undefined;
    setCheckError(undefined);
    setView({ step: 'form' });
  }, []);

  const show = useCallback((id: string, registration: Status) => {
    setView(registration.status === 'menunggu_otp' ? { step: 'code', id, wait: 0 } : { step: 'status', id, registration });
  }, []);

  const resume = useCallback(async (id: string) => {
    try {
      show(id, await api.request('getRegistration', { params: { registrationId: id } }));
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) restart();
      else setView({ step: 'failed', id, error });
    }
  }, [show, restart]);

  useEffect(() => {
    const id = stored.get();
    if (id) void resume(id);
  }, [resume]);

  async function register(body: RegistrationBody) {
    const data = JSON.stringify(body);
    const previous = sent.current;
    if (previous?.data === data) {
      const wait = previous.resendAt ? Math.max(0, Math.ceil((previous.resendAt - Date.now()) / 1000)) : 0;
      stored.set(previous.id);
      return setView(
        previous.photoUploaded && previous.otpRequested
          ? { step: 'code', id: previous.id, wait, phone: previous.phone }
          : { step: 'photo', id: previous.id, phone: previous.phone },
      );
    }
    const { registrationId: id } = await api.request('createRegistration', { body });
    sent.current = { data, id, resendAt: 0, phone: values.phone, photoUploaded: false, otpRequested: false };
    stored.set(id);
    setView({ step: 'photo', id, phone: values.phone });
  }

  async function requestOtpAfterPhoto(id: string, phone?: string) {
    if (sent.current?.id === id) sent.current.photoUploaded = true;
    try {
      const { resendAfterSeconds } = await api.request('resendRegistrationOtp', { params: { registrationId: id } });
      if (sent.current?.id === id) {
        sent.current.resendAt = Date.now() + resendAfterSeconds * 1000;
        sent.current.otpRequested = true;
      }
      setView({ step: 'code', id, wait: resendAfterSeconds, phone });
    } catch (error) {
      if (error instanceof ApiError && error.code === 'terlalu_sering') {
        const wait = waitFromRateLimit(error);
        if (sent.current?.id === id) {
          sent.current.resendAt = Date.now() + wait * 1000;
          sent.current.otpRequested = true;
        }
        setView({ step: 'code', id, wait, phone, error: error.message });
        return;
      }
      if (error instanceof ApiError && error.code === 'sudah_terverifikasi') {
        await resume(id);
        return;
      }
      throw error;
    }
  }

  async function verify(id: string, code: string) {
    if (view.step === 'code' && view.error) {
      setView({ ...view, error: undefined });
    }
    try {
      show(id, await api.request('verifyRegistration', { params: { registrationId: id }, body: { code } }));
    } catch (error) {
      if (error instanceof ApiError && error.code === 'foto_belum_ada') {
        if (sent.current?.id === id) {
          sent.current.photoUploaded = false;
          sent.current.otpRequested = false;
        }
        setView({
          step: 'photo',
          id,
          phone: view.step === 'code' ? view.phone : undefined,
          error: error.message,
        });
        return;
      }
      if (!(error instanceof ApiError && error.code === 'pendaftaran_aktif')) throw error;
      restart();
      setView({ step: 'taken', message: error.message });
    }
  }

  async function resend(id: string) {
    if (view.step === 'code' && view.error) {
      setView({ ...view, error: undefined });
    }
    try {
      const sentOtp = await api.request('resendRegistrationOtp', { params: { registrationId: id } });
      if (sent.current?.id === id) {
        sent.current.resendAt = Date.now() + sentOtp.resendAfterSeconds * 1000;
        sent.current.otpRequested = true;
      }
      return sentOtp;
    } catch (error) {
      if (error instanceof ApiError && error.code === 'foto_belum_ada') {
        if (sent.current?.id === id) {
          sent.current.photoUploaded = false;
          sent.current.otpRequested = false;
        }
        setView({
          step: 'photo',
          id,
          phone: view.step === 'code' ? view.phone : undefined,
          error: error.message,
        });
        return { resendAfterSeconds: 0, expiresInSeconds: 0 };
      }
      if (error instanceof ApiError && error.code === 'sudah_terverifikasi') await resume(id);
      throw error;
    }
  }

  async function checkStatus(id: string) {
    setChecking(true);
    setCheckError(undefined);
    try {
      show(id, await api.request('getRegistration', { params: { registrationId: id } }));
    } catch (error) {
      setCheckError(errorMessage(error));
    } finally {
      setChecking(false);
    }
  }

  let content: ReactNode;
  if (view.step === 'form') content = <RegistrationForm values={values} onChange={setValues} onSubmit={register} />;
  else if (view.step === 'photo') {
    content = (
      <StallPhotoStep
        key={view.id}
        registrationId={view.id}
        initialError={view.error}
        onUploaded={() => requestOtpAfterPhoto(view.id, view.phone)}
        onBack={() => {
          stored.clear();
          setView({ step: 'form' });
        }}
      />
    );
  } else if (view.step === 'code') {
    content = (
      <div className="flex flex-col gap-4">
        <FormError message={view.error} />
        <OtpStep
          key={view.id}
          phone={view.phone}
          resendAfterSeconds={view.wait}
          submitLabel="Verifikasi"
          backLabel="Ubah data"
          onVerify={(code) => verify(view.id, code)}
          onResend={() => resend(view.id)}
          onBack={() => {
            stored.clear();
            setView({ step: 'form' });
          }}
        />
      </div>
    );
  } else if (view.step === 'failed') content = <ErrorBlock error={view.error} onRetry={() => resume(view.id)} />;
  else if (view.step === 'taken') {
    content = (
      <Result as={heading} icon={<Info aria-hidden className="size-10 text-primary-strong" />} title="Pendaftaran Anda sedang diperiksa">
        <p>{view.message}</p>
        <Button variant="outline" onClick={restart}>Daftar dengan nomor lain</Button>
      </Result>
    );
  } else {
    const { status, storeName, rejectionReason } = view.registration;
    if (status === 'disetujui') {
      content = (
        <Result as={heading} icon={<CircleCheck aria-hidden className="size-10 text-success" />} title="Lapak Anda sudah disetujui">
          <p><strong>{storeName}</strong> siap dipakai. Masuk dengan nomor WhatsApp yang Anda daftarkan.</p>
          <Button asChild size="lg"><Link href="/masuk">Masuk</Link></Button>
        </Result>
      );
    } else if (status === 'ditolak') {
      content = (
        <Result as={heading} icon={<Info aria-hidden className="size-10 text-destructive" />} title="Pendaftaran belum disetujui">
          <p><strong>{storeName}</strong> belum bisa kami setujui.</p>
          {rejectionReason && <p className="break-words">Alasan: {rejectionReason}</p>}
          <Button size="lg" onClick={restart}>Daftar lagi</Button>
        </Result>
      );
    } else {
      content = (
        <Result as={heading} icon={<Clock aria-hidden className="size-10 text-primary-strong" />} title="Menunggu verifikasi">
          <p>
            Terima kasih. Admin memeriksa pendaftaran <strong>{storeName}</strong> paling lama 1&nbsp;×&nbsp;24&nbsp;jam. Kabarnya kami kirim
            lewat WhatsApp.
          </p>
          <p role="alert" className="font-semibold text-destructive empty:hidden">{checkError}</p>
          <Button variant="outline" loading={checking} onClick={() => checkStatus(view.id)}>Cek status</Button>
          <Button variant="ghost" onClick={restart}>Daftarkan lapak lain</Button>
        </Result>
      );
    }
  }

  const step = view.step === 'form' || view.step === 'photo' || view.step === 'code' || view.step === 'status' ? STEPS[view.step] : undefined;
  return (
    <>
      {step && <p className="mb-3 font-bold text-muted-foreground">Langkah {step[0]} dari 4: {step[1]}</p>}
      {content}
    </>
  );
}
