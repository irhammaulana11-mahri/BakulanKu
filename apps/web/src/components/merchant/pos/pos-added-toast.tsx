'use client';

import { CheckCircle2 } from 'lucide-react';

export function PosAddedToast({ added, billName }: { added: { name: string; at: number }; billName: string | undefined }) {
  return (
    <div
            role="status"
      className="mb-4 flex items-center gap-2 rounded-xl border border-success/30 bg-success-soft px-4 py-2.5 text-sm font-bold text-success-strong"
    >
      <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
      <span>{added.name} ditambahkan ke {billName ? `bill ${billName}` : 'keranjang'}</span>
    </div>
  );
}
