'use client';

import { apiSchema } from '@bakulanku/shared';
import { MessageCircle } from 'lucide-react';
import { useId, useState, type FormEvent } from 'react';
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
const STALE = ['sudah_diproses', 'pendaftaran_tidak_ditemukan'];
const REJECT_PRESETS = ['Data belum lengkap', 'Duplikat lapak', 'Di luar jangkauan pasar'];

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

export function RegistrationSheet({ registration, onClose, onDecided, onAccessLost }: Props) {
  const { id, storeName, status } = registration;
  const formId = useId();
  const [rejecting, setRejecting] = useState(false);
  const [slug, setSlug] = useState(() => suggestSlug(storeName));
  const [reason, setReason] = useState('');
  const [fieldError, setFieldError] = useState<string>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  async function send(work: () => Promise<unknown>, done: string) {
    setBusy(true);
    setError(undefined);
    try {
      await work();
      onDecided(done, id);
    } catch (failure) {
      if (isAccessLost(failure)) onAccessLost(failure);
      else if (failure instanceof ApiError && STALE.includes(failure.code)) onDecided(failure.message);
      else setError(errorMessage(failure));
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

  function switchTo(next: boolean) {
    setRejecting(next);
    setFieldError(undefined);
    setError(undefined);
  }

  const details: [string, string][] = [
    ['Nama pendaftar', registration.name],
    ['Nomor WhatsApp', registration.phone],
    ['Pasar', registration.isNewMarket ? `${registration.marketName}, ${registration.customMarketCity} (belum terdaftar)` : registration.marketName],
    ['Jenis dagangan', GOODS_LABELS[registration.goodsCategory]],
    ['Kode referral', registration.referralCode ?? 'Tidak ada'],
    ['Waktu daftar', formatTime(registration.createdAt)],
  ];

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

        <RegistrationWarnings warnings={registration.warnings} />

        <dl className="divide-y rounded-2xl border bg-card px-4">
          {details.map(([label, value]) => (
            <div key={label} className="flex items-start justify-between gap-4 py-3">
              <dt className="text-sm text-muted-foreground">{label}</dt>
              <dd className="text-right text-sm font-semibold break-words">{value}</dd>
            </div>
          ))}
        </dl>

        {status === 'menunggu_verifikasi' && !rejecting && (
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
              onChange={(event) => setSlug(event.target.value)}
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
    </PreviewDrawer>
  );
}
