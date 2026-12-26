'use client';

import { Landmark, ShieldCheck } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { type ResponseOf } from '@/lib/api';

type Account = ResponseOf<'getPlatformBankAccount'>;

export function PlatformAccountAside({ account }: { account: Account }) {
  return (
  <aside aria-label="Rekening penerima aktif" className="space-y-3 lg:sticky lg:top-6 lg:col-span-5">
    <div className="overflow-hidden rounded-2xl border bg-card shadow-card">
      <div className="flex items-center justify-between gap-2 border-b bg-surface/80 px-5 py-3">
        <div className="flex items-center gap-2">
          <Landmark aria-hidden className="size-4 text-primary-strong" />
          <p className="text-xs font-semibold text-muted-foreground">Rekening Aktif</p>
        </div>
        <Badge tone={account.configured ? 'success' : 'neutral'}>
          {account.configured ? 'Terkonfigurasi' : 'Belum diisi'}
        </Badge>
      </div>
      <div className="p-5">
        {account.configured ? (
          <div className="space-y-3">
            <div className="rounded-xl border border-border/70 bg-surface/50 p-4">
              <p className="text-xs font-semibold text-muted-foreground">{account.bankName}</p>
              <p className="mt-1.5 font-mono text-lg font-bold tracking-wide tabular-nums text-foreground">
                {account.accountNumberMasked}
              </p>
              <p className="mt-1 text-sm text-muted-foreground">a.n. <strong className="text-foreground">{account.accountHolder}</strong></p>
            </div>
            <p className="text-xs text-muted-foreground">Ditampilkan ke pemilik toko saat membayar tagihan aktif.</p>
          </div>
        ) : (
          <p className="text-sm leading-relaxed text-muted-foreground">
            Rekening belum diisi. Pemilik toko belum bisa melihat tujuan transfer tagihan.
          </p>
        )}
      </div>
    </div>

    <div className="flex items-start gap-2.5 rounded-2xl border bg-surface/70 p-4 text-xs leading-relaxed text-muted-foreground">
      <ShieldCheck aria-hidden className="mt-0.5 size-4 shrink-0 text-primary-strong" />
      <span>
        Pemilik toko melihat rekening ini hanya saat tokonya punya tagihan yang belum dibayar. Pengingat lewat WhatsApp tidak memuat nomor rekening.
      </span>
    </div>
  </aside>
  );
}
