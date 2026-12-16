'use client';

import { apiSchema } from '@bakulanku/shared';
import { ExternalLink, MessageCircle, X } from 'lucide-react';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { FormError } from '@/components/form-error';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { PreviewDrawer } from '@/components/ui/preview-drawer';
import { TextAreaField } from '@/components/ui/text-area-field';
import { TextField } from '@/components/ui/text-field';
import { ApiError, api, errorMessage } from '@/lib/api';
import { GOODS_LABELS } from '@/lib/goods';
import { slugError, suggestSlug } from '@/lib/slug-suggest';
import { isAccessLost } from './access';
import { STATUS_LABELS, formatTime } from './labels';
import type { Registration } from './registration-queue';
import { RegistrationWarnings } from '@/components/admin/registration-warnings';

/** The registration is no longer waiting: the list on screen is out of date. */
const STALE = ['sudah_diproses', 'sudah_diverifikasi', 'pendaftaran_tidak_ditemukan'];
const CANCEL_PRESETS = ['Tidak pernah mengisi kode', 'Salah nomor atau daftar ganda'];
/** The server removes a registration without a code after this many days (migration 0009). */
const CODE_WAIT_DAYS = 7;
const REJECT_PRESETS = ['Data belum lengkap', 'Duplikat lapak', 'Di luar jangkauan wilayah'];

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('') || 'TK';
}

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
  const photoDialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = photoDialogRef.current;
    if (!dialog) return;
    if (photoOpen && !dialog.open) dialog.showModal();
    else if (!photoOpen && dialog.open) dialog.close();
  }, [photoOpen]);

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

  const details: [string, string][] = [
    ['Nama pendaftar', registration.name],
    ['Nomor WhatsApp', registration.phone],
    ['Lokasi', registration.isNewMarket ? `${registration.marketName}, ${registration.customMarketCity} (belum terdaftar)` : registration.marketName],
    ['Patokan / nomor lapak', registration.stall ?? 'Tidak diisi'],
    ['Jenis dagangan', GOODS_LABELS[registration.goodsCategory]],
    ['Kode referral', registration.referralCode ?? 'Tidak ada'],
    ['Waktu daftar', formatTime(registration.createdAt)],
  ];

  const location = registration.location;
  const osmUrl = location
    ? `https://www.openstreetmap.org/?mlat=${location.latitude}&mlon=${location.longitude}#map=18/${location.latitude}/${location.longitude}`
    : null;
  const photoUrl = `/api/v1/admin/merchant-registrations/${id}/photo`;

  const waDigits = registration.phone.replace(/\D/g, '');
  const waNumber = waDigits.startsWith('0') ? `62${waDigits.slice(1)}` : waDigits;

  return (
    <PreviewDrawer
      open
      onOpenChange={(open) => !open && !busy && onClose()}
      title={storeName}
      subtitle={`Pendaftar: ${registration.name} (${registration.phone})`}
      footer={
        status === 'menunggu_verifikasi' ? (
          rejecting ? (
            <div className="grid w-full grid-cols-2 gap-2.5">
              <Button type="button" variant="outline" disabled={busy} onClick={() => switchTo(false)}>
                Batal
              </Button>
              <Button type="submit" form={formId} variant="destructive" loading={busy}>
                Kirim penolakan
              </Button>
            </div>
          ) : (
            <div className="grid w-full grid-cols-2 gap-2.5">
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => switchTo(true)}
                className="border-border text-destructive hover:bg-primary-soft/40"
              >
                Tolak
              </Button>
              <Button type="submit" form={formId} variant="success" loading={busy}>
                Setujui lapak
              </Button>
            </div>
          )
        ) : status === 'menunggu_otp' ? (
          rejecting ? (
            <div className="grid w-full grid-cols-2 gap-2.5">
              <Button type="button" variant="outline" disabled={busy} onClick={() => switchTo(false)}>
                Kembali
              </Button>
              <Button type="submit" form={formId} variant="destructive" loading={busy}>
                Batalkan pendaftaran
              </Button>
            </div>
          ) : (
            <div className="grid w-full grid-cols-2 gap-2.5">
              <Button type="button" variant="outline" onClick={onClose}>
                Tutup
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => switchTo(true)}
                className="border-border text-destructive hover:bg-primary-soft/40"
              >
                Batalkan
              </Button>
            </div>
          )
        ) : (
          <Button type="button" variant="outline" className="w-full sm:w-auto" onClick={onClose}>
            Tutup
          </Button>
        )
      }
    >
      <div className="space-y-5">
        {/* Hero Summary */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-surface p-4">
          <div className="flex min-w-0 items-center gap-3">
            <span
              aria-hidden
              className="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary-soft text-sm font-extrabold text-primary-strong"
            >
              {initials(storeName)}
            </span>
            <div className="min-w-0">
              <p className="truncate font-extrabold text-foreground">{storeName}</p>
              <Badge tone={status === 'menunggu_verifikasi' ? 'warning' : status === 'disetujui' ? 'success' : 'neutral'} className="mt-1">
                {STATUS_LABELS[status]}
              </Badge>
            </div>
          </div>

          <Button asChild variant="outline" className="gap-1.5 text-xs">
            <a href={`https://wa.me/${waNumber}`} target="_blank" rel="noreferrer">
              <MessageCircle aria-hidden className="size-4 text-success-strong" />
              Chat WA
            </a>
          </Button>
        </div>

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

        <dl className="divide-y rounded-2xl border bg-card px-4">
          {details.map(([label, value]) => (
            <div key={label} className="flex items-start justify-between gap-4 py-3">
              <dt className="text-sm text-muted-foreground">{label}</dt>
              <dd className="text-right text-sm font-semibold break-words">{value}</dd>
            </div>
          ))}
          <div className="flex items-center justify-between gap-4 py-2">
            <dt className="text-sm text-muted-foreground">Titik di peta</dt>
            <dd className="text-right text-sm font-semibold">
              {osmUrl ? (
                <a
                  href={osmUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-12 items-center gap-1.5 text-primary-strong underline underline-offset-4"
                >
                  Lihat di peta
                  <ExternalLink aria-hidden className="size-4" />
                </a>
              ) : (
                <span className="inline-flex min-h-12 items-center text-muted-foreground">Tanpa lokasi</span>
              )}
            </dd>
          </div>
        </dl>

        <div className="space-y-2 rounded-2xl border bg-card p-4">
          <p className="text-sm font-semibold text-foreground">Foto lapak</p>
          {registration.hasPhoto ? (
            <div className="space-y-1.5">
              <button
                type="button"
                onClick={() => setPhotoOpen(true)}
                aria-label="Perbesar foto lapak"
                className="block min-h-12 w-full max-w-xs cursor-zoom-in overflow-hidden rounded-xl border border-border bg-surface text-left focus-visible:outline-2 focus-visible:outline-ring"
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- a private photo from our own API; next/image cannot fetch it */}
                <img
                  src={photoUrl}
                  alt="Foto lapak"
                  className="max-h-56 w-full object-contain"
                />
              </button>
              <p className="text-xs text-muted-foreground">Ketuk foto untuk memperbesar.</p>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">Tidak ada foto</p>
          )}
        </div>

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
          <form id={formId} onSubmit={cancel} noValidate className="flex flex-col gap-3 rounded-2xl border bg-surface/50 p-4">
            <div className="space-y-1.5">
              <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Alasan cepat</span>
              <div className="flex flex-wrap gap-1.5">
                {CANCEL_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => {
                      setReason(preset);
                      setFieldError(undefined);
                    }}
                    className={
                      reason === preset
                        ? 'min-h-12 cursor-pointer rounded-full border border-primary bg-primary-soft px-3.5 py-2 text-xs font-bold text-primary-strong'
                        : 'min-h-12 cursor-pointer rounded-full border border-border bg-card px-3.5 py-2 text-xs font-semibold text-foreground hover:bg-surface'
                    }
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>
            <TextAreaField
              label="Alasan pembatalan"
              hint="Hanya dicatat di catatan audit. Pendaftar tidak dikirimi pesan."
              maxLength={300}
              autoFocus
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              error={fieldError}
            />
            <FormError message={error} />
          </form>
        )}

        {status === 'menunggu_verifikasi' && rejecting && (
          <form id={formId} onSubmit={reject} noValidate className="flex flex-col gap-3 rounded-2xl border bg-surface/50 p-4">
            <div className="space-y-1.5">
              <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Alasan cepat</span>
              <div className="flex flex-wrap gap-1.5">
                {REJECT_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => {
                      setReason(preset);
                      setFieldError(undefined);
                    }}
                    className={
                      reason === preset
                        ? 'min-h-12 cursor-pointer rounded-full border border-primary bg-primary-soft px-3.5 py-2 text-xs font-bold text-primary-strong'
                        : 'min-h-12 cursor-pointer rounded-full border border-border bg-card px-3.5 py-2 text-xs font-semibold text-foreground hover:bg-surface'
                    }
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>
            <TextAreaField
              label="Alasan penolakan"
              hint="Dikirim ke pendaftar lewat WhatsApp."
              maxLength={300}
              autoFocus
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              error={fieldError}
            />
            <FormError message={error} />
          </form>
        )}
      </div>

      {registration.hasPhoto && (
        <dialog
          ref={photoDialogRef}
          aria-label="Foto lapak diperbesar"
          onCancel={(event) => {
            event.preventDefault();
            event.stopPropagation();
            setPhotoOpen(false);
          }}
          // React lets a nested dialog's close event reach the sheet around it, which would close the sheet too.
          onClose={(event) => {
            event.stopPropagation();
            setPhotoOpen(false);
          }}
          onClick={(event) => event.target === event.currentTarget && setPhotoOpen(false)}
          className="m-auto max-h-[90dvh] max-w-2xl overflow-hidden rounded-2xl border border-border bg-card p-3 text-card-foreground shadow-2xl backdrop:bg-foreground/70"
        >
          <div className="flex items-center justify-between gap-2 pb-2">
            <p className="text-sm font-bold">Foto lapak — {storeName}</p>
            <button
              type="button"
              onClick={() => setPhotoOpen(false)}
              aria-label="Tutup foto lapak"
              className="inline-flex size-12 shrink-0 cursor-pointer items-center justify-center rounded-xl text-muted-foreground hover:bg-surface hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
            >
              <X aria-hidden className="size-5" />
            </button>
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element -- a private photo from our own API; next/image cannot fetch it */}
          <img
            src={photoUrl}
            alt="Foto lapak"
            className="max-h-[75dvh] w-full rounded-xl bg-surface object-contain"
          />
        </dialog>
      )}
    </PreviewDrawer>
  );
}
