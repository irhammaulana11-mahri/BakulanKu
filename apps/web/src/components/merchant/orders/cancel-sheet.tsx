'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Sheet } from '@/components/ui/sheet';
import { TextAreaField } from '@/components/ui/text-area-field';

export function CancelSheet({ open, buyerName, sending, onCancel, onClose }: {
  open: boolean;
  buyerName: string;
  sending: boolean;
  onCancel: (reason: string) => void;
  onClose: () => void;
}) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');

  function submit() {
    const trimmed = reason.trim();
    if (trimmed.length < 3) setError('Tulis alasannya, minimal 3 huruf');
    else onCancel(trimmed);
  }

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (next) return;
        setReason('');
        setError('');
        onClose();
      }}
      title="Batalkan pesanan"
      description={`${buyerName} diberi tahu lewat WhatsApp. Pembatalan tercatat dan tidak bisa diurungkan.`}
      footer={<Button variant="destructive" loading={sending} onClick={submit}>Ya, batalkan pesanan</Button>}
    >
      <TextAreaField
        label="Alasan"
        value={reason}
        maxLength={300}
        error={error}
        onChange={(event) => {
          setReason(event.target.value);
          setError('');
        }}
      />
    </Sheet>
  );
}
