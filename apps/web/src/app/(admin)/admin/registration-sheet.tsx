'use client';

import { apiSchema } from '@bakulanku/shared';
import { useState, type FormEvent } from 'react';
import { FormError } from '@/components/form-error';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { PreviewDrawer } from '@/components/ui/preview-drawer';
import { TextAreaField } from '@/components/ui/text-area-field';
import { TextField } from '@/components/ui/text-field';
import { ApiError, api, errorMessage } from '@/lib/api';
import { isAccessLost } from './access';
import { GOODS_LABELS } from '@/lib/goods';
import { slugError, suggestSlug } from '@/lib/slug-suggest';
import { STATUS_LABELS, formatTime } from './labels';
import type { Registration } from './registration-queue';

/** The registration is no longer waiting: the list on screen is out of date. */
const STALE = ['sudah_diproses', 'pendaftaran_tidak_ditemukan'];

interface Props {
  registration: Registration;
  onClose: () => void;
  /** Without an id the list is loaded again. */
  onDecided: (message: string, id?: string) => void;
  onAccessLost: (error: unknown) => void;
}

export function RegistrationSheet({ registration, onClose, onDecided, onAccessLost }: Props) {
  const { id, storeName, status } = registration;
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
    ['Status', STATUS_LABELS[status]],
    ['Nama', registration.name],
    ['Nomor WhatsApp', registration.phone],
    ['Pasar', registration.isNewMarket ? `${registration.marketName}, ${registration.customMarketCity} (belum terdaftar)` : registration.marketName],
    ['Jenis dagangan', GOODS_LABELS[registration.goodsCategory]],
    ['Kode referral', registration.referralCode ?? 'Tidak ada'],
    ['Daftar', formatTime(registration.createdAt)],
  ];

  return (
    <PreviewDrawer
      open
      onOpenChange={(open) => !open && !busy && onClose()}
      title={storeName}
      subtitle={`Pendaftar: ${registration.name} (${registration.phone})`}
    >
      <div className="space-y-5">
        <div className="flex items-center justify-between gap-2 rounded-xl bg-surface/60 px-4 py-3">
          <span className="text-xs font-semibold text-muted-foreground">Status pendaftaran</span>
          <Badge tone={status === 'menunggu_verifikasi' ? 'warning' : status === 'disetujui' ? 'success' : 'neutral'}>
            {STATUS_LABELS[status]}
          </Badge>
        </div>

        <dl className="divide-y rounded-2xl border bg-card px-4">
          {details.slice(1).map(([label, value]) => (
            <div key={label} className="flex items-start justify-between gap-4 py-3">
              <dt className="text-sm text-muted-foreground">{label}</dt>
              <dd className="text-right text-sm font-semibold break-words">{value}</dd>
            </div>
          ))}
        </dl>

        {status === 'menunggu_verifikasi' && !rejecting && (
          <form onSubmit={approve} noValidate className="flex flex-col gap-4 rounded-2xl border bg-surface/40 p-4">
            <TextField
              subtle
              label="Link toko"
              hint={`Alamat toko: …/${slug}`}
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              maxLength={60}
              value={slug}
              onChange={(event) => setSlug(event.target.value)}
              error={fieldError}
            />
            <FormError message={error} />
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <Button
                type="button"
                variant="ghost"
                disabled={busy}
                onClick={() => switchTo(true)}
                className="border border-border bg-card text-destructive hover:bg-surface"
              >
                Tolak pendaftaran
              </Button>
              <Button type="submit" variant="success" loading={busy}>Setujui</Button>
            </div>
          </form>
        )}

        {status === 'menunggu_verifikasi' && rejecting && (
          <form onSubmit={reject} noValidate className="flex flex-col gap-4 rounded-2xl border bg-surface/40 p-4">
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
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <Button
                type="button"
                variant="ghost"
                disabled={busy}
                onClick={() => switchTo(false)}
                className="border border-border bg-card text-foreground hover:bg-surface"
              >
                Batal
              </Button>
              <Button type="submit" variant="destructive" loading={busy}>Kirim penolakan</Button>
            </div>
          </form>
        )}
      </div>
    </PreviewDrawer>
  );
}
