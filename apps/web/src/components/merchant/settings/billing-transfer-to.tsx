'use client';

import { Copy } from 'lucide-react';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { NoticeBadge } from '@/components/ui/notice-badge';
import { type Billing } from './billing-shared';

export function TransferTo({ account }: { account: NonNullable<Billing['payTo']> }) {
  const [notice, setNotice] = useState('');
  const [copyError, setCopyError] = useState('');

  async function copy() {
    setCopyError('');
    try {
      await navigator.clipboard.writeText(account.accountNumber);
      setNotice('Nomor rekening tujuan disalin.');
    } catch {
      setCopyError('Nomor belum bisa disalin otomatis. Tekan lama pada nomornya.');
    }
  }

  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-primary/35 bg-surface/70 p-5 shadow-card">
      <NoticeBadge message={notice} onDismiss={() => setNotice('')} />

      <div className="flex items-center justify-between gap-2 border-b pb-3">
        <h3 className="text-base font-extrabold">Instruksi Transfer</h3>
        <Badge tone="warning">Menunggu bayar</Badge>
      </div>

      <dl className="divide-y">
        <div className="flex items-center justify-between gap-4 py-2 first:pt-0">
          <dt className="text-sm text-muted-foreground">Bank</dt>
          <dd className="text-sm font-bold">{account.bankName}</dd>
        </div>
        <div className="flex items-center justify-between gap-4 py-2">
          <dt className="text-sm text-muted-foreground">Nomor rekening</dt>
          <dd className="text-sm font-extrabold tabular-nums">{account.accountNumber}</dd>
        </div>
        <div className="flex items-center justify-between gap-4 py-2 last:pb-0">
          <dt className="text-sm text-muted-foreground">Atas nama</dt>
          <dd className="text-right text-sm font-bold">{account.accountHolder}</dd>
        </div>
      </dl>

      <Button type="button" variant="outline" onClick={copy} className="w-full gap-2">
        <Copy aria-hidden className="size-4" />
        Salin nomor rekening
      </Button>

      {copyError && <p role="status" className="text-xs text-muted-foreground">{copyError}</p>}
    </div>
  );
}
