import { useState } from 'react';
import { FormError } from '@/components/form-error';
import { Button } from '@/components/ui/button';
import { TextAreaField } from '@/components/ui/text-area-field';
import { errorMessage } from '@/lib/api/errors';

/** Asks for a mandatory reason before the store's status changes, since the owner sees it and it goes to the audit log. */
export function StatusDialog({ nextStatus, onConfirm, onCancel }: {
  nextStatus: 'aktif' | 'nonaktif'; onConfirm: (reason: string) => Promise<void>; onCancel: () => void;
}) {
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string>();
  const valid = reason.trim().length >= 3;

  const submit = async () => {
    if (!valid || saving) return;
    setSaving(true);
    setFormError(undefined);
    try {
      await onConfirm(reason.trim());
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div aria-hidden onClick={() => !saving && onCancel()} className="fixed inset-0 bg-foreground/50 backdrop-blur-xs" />
      <div role="alertdialog" aria-modal="true" className="relative z-10 w-full max-w-md rounded-2xl border bg-card p-6 shadow-xl">
        <h2 className="text-lg font-extrabold leading-snug">
          {nextStatus === 'nonaktif' ? 'Nonaktifkan toko ini?' : 'Aktifkan kembali toko ini?'}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {nextStatus === 'nonaktif'
            ? 'Toko hilang dari pencarian dan peta pembeli. Pemilik tetap bisa masuk ke dashboard, dan diberi tahu lewat WhatsApp.'
            : 'Toko tampil lagi di pencarian dan peta pembeli. Pemiliknya diberi tahu lewat WhatsApp.'}
        </p>
        <div className="mt-4">
          <TextAreaField
            label="Alasan (wajib, akan dikirim ke pemilik dan tercatat di audit)"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            maxLength={300}
            hint="Minimal 3 huruf."
          />
        </div>
        <FormError message={formError} />
        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" disabled={saving} onClick={onCancel}>Batal</Button>
          <Button type="button" variant={nextStatus === 'nonaktif' ? 'destructive' : 'default'} loading={saving} disabled={!valid} onClick={submit}>
            Ya, {nextStatus === 'nonaktif' ? 'nonaktifkan' : 'aktifkan'}
          </Button>
        </div>
      </div>
    </div>
  );
}
