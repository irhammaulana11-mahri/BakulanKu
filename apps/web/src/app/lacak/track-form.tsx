'use client';

import { Search } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { FormError } from '@/components/form-error';
import { Button } from '@/components/ui/button';
import { PhoneField, TextField } from '@/components/ui/text-field';
import { api, errorMessage } from '@/lib/api';
import { trackBody, trackedHref, trackErrors, type TrackErrors } from '@/lib/buyer/track-order';

/** Follow an order with its code and the number that ordered. Nothing is shown about the order until both match. */
export function TrackForm() {
  const router = useRouter();
  const [form, setForm] = useState({ code: '', phone: '' });
  const [errors, setErrors] = useState<TrackErrors>({});
  const [failure, setFailure] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const found = trackErrors(form);
    setErrors(found);
    setFailure('');
    if (found.code || found.phone) return;
    setBusy(true);
    try {
      router.push(trackedHref(await api.request('lookupOrder', { body: trackBody(form) })));
    } catch (error) {
      setFailure(errorMessage(error));
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <TextField
        label="Kode pesanan" hint="Ada di pesan WhatsApp dan di struk. Contoh: BK-7K3M9Q" value={form.code} error={errors.code}
        autoComplete="off" autoCapitalize="characters" maxLength={14} disabled={busy}
        onChange={(event) => setForm((f) => ({ ...f, code: event.target.value }))}
      />
      <PhoneField
        label="Nomor WhatsApp saat memesan" value={form.phone} error={errors.phone} disabled={busy}
        onChange={(event) => setForm((f) => ({ ...f, phone: event.target.value }))}
      />
      <FormError message={failure} />
      <Button type="submit" size="lg" disabled={busy}><Search aria-hidden />{busy ? 'Mencari…' : 'Lacak pesanan'}</Button>
    </form>
  );
}
