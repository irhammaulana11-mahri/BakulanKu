'use client';

import { apiSchema } from '@bakulanku/shared';
import { useState, type FormEvent } from 'react';
import { ConfirmDialog } from '@/components/admin/confirm-dialog';
import { FormError } from '@/components/form-error';
import { Button } from '@/components/ui/button';
import { Sheet } from '@/components/ui/sheet';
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
  const [confirmAction, setConfirmAction] = useState<'approve' | 'reject' | null>(null);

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
    setConfirmAction('approve');
  }

  function reject(event: FormEvent) {
    event.preventDefault();
    const parsed = apiSchema.reasonBody.safeParse({ reason });
    setFieldError(parsed.success ? undefined : 'Tulis alasannya, minimal 3 huruf.');
    if (!parsed.success) return;
    setConfirmAction('reject');
  }

  function executeConfirmed() {
    if (confirmAction === 'approve') {
      setConfirmAction(null);
      void send(() => api.request('approveRegistration', { params: { registrationId: id }, body: { slug } }),
        `${storeName} disetujui.`);
    } else if (confirmAction === 'reject') {
      const parsed = apiSchema.reasonBody.safeParse({ reason });
      setConfirmAction(null);
      if (!parsed.success) return;
      void send(() => api.request('rejectRegistration', { params: { registrationId: id }, body: parsed.data }),
        `${storeName} ditolak.`);
    }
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
    ['Pasar', registration.marketName],
    ['Jenis dagangan', GOODS_LABELS[registration.goodsCategory]],
    ['Kode referral', registration.referralCode ?? 'Tidak ada'],
    ['Daftar', formatTime(registration.createdAt)],
  ];

  return (
    <Sheet open onOpenChange={(open) => !open && !busy && onClose()} title={storeName}>
      <dl className="space-y-2">
        {details.map(([label, value]) => (
          <div key={label}>
            <dt className="text-sm text-muted-foreground">{label}</dt>
            <dd className="font-semibold break-words">{value}</dd>
          </div>
        ))}
      </dl>

      {status === 'menunggu_verifikasi' && !rejecting && (
        <form onSubmit={approve} noValidate className="mt-5 flex flex-col gap-3">
          <TextField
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
          <Button type="submit" variant="success" size="lg" loading={busy}>Setujui</Button>
          <Button type="button" variant="outline" disabled={busy} onClick={() => switchTo(true)}>Tolak pendaftaran</Button>
        </form>
      )}

      {status === 'menunggu_verifikasi' && rejecting && (
        <form onSubmit={reject} noValidate className="mt-5 flex flex-col gap-3">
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
          <Button type="submit" variant="destructive" size="lg" loading={busy}>Kirim penolakan</Button>
          <Button type="button" variant="ghost" disabled={busy} onClick={() => switchTo(false)}>Batal</Button>
        </form>
      )}
      <ConfirmDialog
        open={confirmAction !== null}
        title={confirmAction === 'approve' ? `Setujui ${storeName}?` : `Tolak pendaftaran ${storeName}?`}
        description={
          confirmAction === 'approve'
            ? `Toko akan diaktifkan dengan alamat /${slug} dan notifikasi dikirim ke WhatsApp pendaftar.`
            : 'Pendaftar akan menerima pesan penolakan beserta alasan yang Anda tulis lewat WhatsApp.'
        }
        confirmLabel={confirmAction === 'approve' ? 'Ya, setujui' : 'Ya, tolak'}
        cancelLabel="Periksa lagi"
        tone={confirmAction === 'reject' ? 'destructive' : 'default'}
        loading={busy}
        onCancel={() => setConfirmAction(null)}
        onConfirm={executeConfirmed}
      />
    </Sheet>
  );
}
