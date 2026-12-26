'use client';

import { apiSchema } from '@bakulanku/shared';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { FormError } from '@/components/form-error';
import { PreviewDrawer } from '@/components/ui/preview-drawer';
import { TextField } from '@/components/ui/text-field';
import { ApiError, api, errorMessage } from '@/lib/api';
import { slugError, suggestSlug } from '@/lib/slug-suggest';
import { isAccessLost } from './access';
import type { Registration } from './registration-queue';
import { RegistrationWarnings } from '@/components/admin/registration-warnings';
import { RegistrationSheetFooter } from './registration-sheet-footer';
import { RegistrationHero } from './registration-hero';
import { RegistrationDetails } from './registration-details';
import { RegistrationPhotoCard } from './registration-photo-card';
import { RegistrationPhotoDialog } from './registration-photo-dialog';
import { RegistrationReasonForm } from './registration-reason-form';

/** The registration is no longer waiting: the list on screen is out of date. */
const STALE = ['sudah_diproses', 'sudah_diverifikasi', 'pendaftaran_tidak_ditemukan'];
const CANCEL_PRESETS = ['Tidak pernah mengisi kode', 'Salah nomor atau daftar ganda'];
/** The server removes a registration without a code after this many days (migration 0009). */
const CODE_WAIT_DAYS = 7;
const REJECT_PRESETS = ['Data belum lengkap', 'Duplikat lapak', 'Di luar jangkauan wilayah'];

interface Props {
  registration: Registration;
  onClose: () => void;
  /** Without an id the list is loaded again. */
  onDecided: (message: string, id?: string) => void;
  onAccessLost: (error: unknown) => void;
}

/** How long until the server removes a registration that never entered its code, in words. */
function codeWaitNote(createdAt: string): string {
  const age = Math.floor((Date.now() - new Date(createdAt).getTime()) / 86_400_000);
  const left = CODE_WAIT_DAYS - age;
  const since = age < 1 ? 'Mendaftar hari ini.' : `Mendaftar ${age} hari lalu.`;
  return left > 0 ? `${since} Otomatis dihapus dalam ${left} hari bila tetap tidak diisi.` : `${since} Akan segera dihapus otomatis.`;
}

export function RegistrationSheet({ registration, onClose, onDecided, onAccessLost }: Props) {
  const { id, storeName, status } = registration;
  const formId = useId();
  const [rejecting, setRejecting] = useState(false);
  const [slug, setSlug] = useState(() => suggestSlug(storeName));
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [suggestionsVersion, setSuggestionsVersion] = useState(0);
  const slugTouchedRef = useRef(false);
  const [reason, setReason] = useState('');
  const [fieldError, setFieldError] = useState<string>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [photoOpen, setPhotoOpen] = useState(false);

  useEffect(() => {
    if (status !== 'menunggu_verifikasi') return;
    const controller = new AbortController();
    api.request('adminSlugSuggestions', { params: { registrationId: id }, signal: controller.signal })
      .then((data) => {
        setSuggestions(data.items);
        if (suggestionsVersion === 0 && !slugTouchedRef.current && data.items[0]) {
          setSlug(data.items[0]);
        }
      })
      .catch(() => {
        // Keep local suggestSlug on failure without disturbing the admin.
      });
    return () => controller.abort();
  }, [id, status, suggestionsVersion]);

  async function send(work: () => Promise<unknown>, done: string) {
    setBusy(true);
    setError(undefined);
    try {
      await work();
      onDecided(done, id);
    } catch (failure) {
      if (isAccessLost(failure)) onAccessLost(failure);
      else if (failure instanceof ApiError && STALE.includes(failure.code)) onDecided(failure.message);
      else {
        if (failure instanceof ApiError && failure.code === 'slug_dipakai') {
          setSuggestionsVersion((v) => v + 1);
        }
        setError(errorMessage(failure));
      }
    } finally {
      setBusy(false);
    }
  }

  function approve(event: FormEvent) {
    event.preventDefault();
    const invalid = slugError(slug);
    setFieldError(invalid);
    if (invalid) return;
    void send(() => api.request('approveRegistration', { params: { registrationId: id }, body: { slug } }),
      `${storeName} disetujui.`);
  }

  function reject(event: FormEvent) {
    event.preventDefault();
    const parsed = apiSchema.reasonBody.safeParse({ reason });
    setFieldError(parsed.success ? undefined : 'Tulis alasannya, minimal 3 huruf.');
    if (!parsed.success) return;
    void send(() => api.request('rejectRegistration', { params: { registrationId: id }, body: parsed.data }),
      `${storeName} ditolak.`);
  }

  function cancel(event: FormEvent) {
    event.preventDefault();
    const parsed = apiSchema.reasonBody.safeParse({ reason });
    setFieldError(parsed.success ? undefined : 'Tulis alasannya, minimal 3 huruf.');
    if (!parsed.success) return;
    void send(() => api.request('cancelRegistration', { params: { registrationId: id }, body: parsed.data }),
      `Pendaftaran ${storeName} dibatalkan.`);
  }

  function switchTo(next: boolean) {
    setRejecting(next);
    setFieldError(undefined);
    setError(undefined);
  }

  const photoUrl = `/api/v1/admin/merchant-registrations/${id}/photo`;

  function pickReason(value: string) {
    setReason(value);
    setFieldError(undefined);
  }

  return (
    <PreviewDrawer
      open
      onOpenChange={(open) => !open && !busy && onClose()}
      title={storeName}
      subtitle={`Pendaftar: ${registration.name} (${registration.phone})`}
      footer={
        <RegistrationSheetFooter
          status={status}
          rejecting={rejecting}
          busy={busy}
          formId={formId}
          onClose={onClose}
          onSwitch={switchTo}
        />
      }
    >
      <div className="space-y-5">
        {/* Hero Summary */}
        <RegistrationHero registration={registration} />

        {status === 'menunggu_otp' && !rejecting && (
          <div role="note" className="space-y-1 rounded-2xl border border-border bg-surface p-4 text-sm">
            <p className="font-bold text-foreground">Menunggu pendaftar memasukkan kode WhatsApp</p>
            <p className="text-muted-foreground">
              Anda belum bisa menyetujui atau menolak, karena nomor ini belum terbukti milik pendaftar. {codeWaitNote(registration.createdAt)}
              {' '}Ingatkan lewat Chat WA, atau batalkan bila sudah tidak perlu.
            </p>
          </div>
        )}

        <RegistrationWarnings warnings={registration.warnings} />

        <RegistrationDetails registration={registration} />

        <RegistrationPhotoCard hasPhoto={registration.hasPhoto} photoUrl={photoUrl} onOpen={() => setPhotoOpen(true)} />

        {status === 'menunggu_verifikasi' && !rejecting && (() => {
          const otherSuggestions = suggestions.filter((item) => item !== slug);
          return (
            <form id={formId} onSubmit={approve} noValidate className="flex flex-col gap-3 rounded-2xl border bg-surface/50 p-4">
              <TextField
                subtle
                label="Link toko"
                hint={`Alamat toko nantinya: …/${slug || 'nama-toko'}`}
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                maxLength={60}
                value={slug}
                onChange={(event) => {
                  slugTouchedRef.current = true;
                  setSlug(event.target.value);
                }}
                error={fieldError}
              />
              {otherSuggestions.length > 0 && (
                <div className="flex flex-wrap gap-1.5" aria-label="Saran link toko">
                  {otherSuggestions.map((item) => (
                    <button
                      key={item}
                      type="button"
                      onClick={() => {
                        slugTouchedRef.current = true;
                        setSlug(item);
                        setFieldError(undefined);
                        setError(undefined);
                      }}
                      className="min-h-12 max-w-full cursor-pointer break-all rounded-full border border-border bg-card px-3.5 py-2 text-left text-xs font-semibold text-foreground hover:bg-surface focus-visible:outline-2 focus-visible:outline-ring"
                    >
                      Pakai: {item}
                    </button>
                  ))}
                </div>
              )}
              <FormError message={error} />
            </form>
          );
        })()}

        {status === 'menunggu_otp' && rejecting && (
          <RegistrationReasonForm
            formId={formId}
            onSubmit={cancel}
            presets={CANCEL_PRESETS}
            label="Alasan pembatalan"
            hint="Hanya dicatat di catatan audit. Pendaftar tidak dikirimi pesan."
            reason={reason}
            onReason={pickReason}
            fieldError={fieldError}
            error={error}
          />
        )}

        {status === 'menunggu_verifikasi' && rejecting && (
          <RegistrationReasonForm
            formId={formId}
            onSubmit={reject}
            presets={REJECT_PRESETS}
            label="Alasan penolakan"
            hint="Dikirim ke pendaftar lewat WhatsApp."
            reason={reason}
            onReason={pickReason}
            fieldError={fieldError}
            error={error}
          />
        )}
      </div>

      {registration.hasPhoto && (
        <RegistrationPhotoDialog open={photoOpen} onOpenChange={setPhotoOpen} storeName={storeName} photoUrl={photoUrl} />
      )}
    </PreviewDrawer>
  );
}
