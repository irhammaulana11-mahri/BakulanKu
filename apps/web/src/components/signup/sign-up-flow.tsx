'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { OtpStep } from '@/components/auth/otp-step';
import { ErrorBlock } from '@/components/error-block';
import { FormError } from '@/components/form-error';
import { ApiError, api, errorMessage } from '@/lib/api';
import { EMPTY_FORM, type RegistrationBody } from '@/lib/registration-form';
import { RegistrationForm } from './registration-form';
import { StatusResult, TakenResult, type Heading } from './sign-up-results';
import { STEPS, stored, waitFromRateLimit, type Status, type View } from './sign-up-session';
import { StallPhotoStep } from './stall-photo-step';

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
  else if (view.step === 'taken') content = <TakenResult heading={heading} message={view.message} onRestart={restart} />;
  else {
    content = (
      <StatusResult
        heading={heading}
        registration={view.registration}
        checking={checking}
        checkError={checkError}
        onCheck={() => checkStatus(view.id)}
        onRestart={restart}
      />
    );
  }

  const step = view.step === 'form' || view.step === 'photo' || view.step === 'code' || view.step === 'status' ? STEPS[view.step] : undefined;
  return (
    <>
      {step && <p className="mb-3 font-bold text-muted-foreground">Langkah {step[0]} dari 4: {step[1]}</p>}
      {content}
    </>
  );
}
