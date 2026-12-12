'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Sheet } from '@/components/ui/sheet';
import { TextAreaField } from '@/components/ui/text-area-field';

export function CancelSheet({ open, buyerName, sending, canNoShow, onCancel, onClose }: {
  open: boolean;
  buyerName: string;
  sending: boolean;
  /** The order was accepted, so the buyer may simply not have come for it. */
  canNoShow: boolean;
  onCancel: (reason: string, noShow: boolean) => void;
  onClose: () => void;
}) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [noShow, setNoShow] = useState(false);

  function submit() {
    const trimmed = reason.trim();
    if (trimmed.length < 3) setError('Tulis alasannya, minimal 3 huruf');
    else onCancel(trimmed, canNoShow && noShow);
  }

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (next) return;
        setReason('');
        setError('');
        setNoShow(false);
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
      {canNoShow && (
        <label className="relative mt-3 flex min-h-14 cursor-pointer items-start gap-3 rounded-xl border p-3 has-[:checked]:border-primary has-[:checked]:bg-primary-soft">
          <input type="checkbox" checked={noShow} onChange={(e) => setNoShow(e.target.checked)} className="absolute inset-0 size-full cursor-pointer opacity-0" />
          <span className="text-sm"><strong className="block">Pembeli tidak datang mengambil</strong>
            <span className="text-muted-foreground">Dua kali tidak diambil, nomor ini wajib bayar di muka di toko Anda.</span></span>
        </label>
      )}
    </Sheet>
  );
}
