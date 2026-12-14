'use client';

import { Ban } from 'lucide-react';
import { useState } from 'react';
import { ConfirmDialog } from '@/components/admin/confirm-dialog';
import { FormError } from '@/components/form-error';
import { Button } from '@/components/ui/button';
import { api, errorMessage } from '@/lib/api';

/** For an order that looks made up: the number can no longer order here. The store lifts the block in Lainnya. */
export function BlockNumberButton({ storeId, phone }: { storeId: string; phone: string }) {
  const [state, setState] = useState<'idle' | 'busy' | 'done'>('idle');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [error, setError] = useState('');

  async function block() {
    setState('busy');
    setError('');
    try {
      await api.request('blockNumber', { params: { storeId }, body: { phone, reason: 'Diblokir dari pesanan' } });
      setState('done');
      setConfirmOpen(false);
    } catch (failure) {
      const message = errorMessage(failure);
      if (/sudah diblokir/i.test(message)) {
        setState('done');
      } else {
        setError(message);
        setState('idle');
      }
      setConfirmOpen(false);
    }
  }

  return (
    <div className="space-y-2">
      <Button
        type="button"
        variant="outline"
        loading={state === 'busy'}
        disabled={state === 'done'}
        className="w-full gap-2"
        onClick={() => setConfirmOpen(true)}
      >
        <Ban aria-hidden className="size-4" />
        {state === 'done' ? 'Nomor sudah diblokir' : 'Blokir nomor ini'}
      </Button>
      <FormError message={error || undefined} />
      <ConfirmDialog
        open={confirmOpen}
        title="Blokir nomor ini?"
        description="Pembeli tidak bisa memesan lagi di toko Anda. Anda bisa membukanya lagi di Lainnya."
        confirmLabel="Ya, blokir nomor"
        cancelLabel="Batal"
        tone="destructive"
        loading={state === 'busy'}
        onConfirm={() => void block()}
        onCancel={() => setConfirmOpen(false)}
      />
    </div>
  );
}
