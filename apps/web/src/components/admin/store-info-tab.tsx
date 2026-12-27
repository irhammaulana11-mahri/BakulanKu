import Link from 'next/link';
import { User as UserIcon } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { formatTime } from '@/app/(admin)/admin/labels';
import { planLine } from '@/lib/admin/subscription-form';
import type { ResponseOf } from '@/lib/api';

/** Identity, location, owner and plan of a store, read-only for the admin. */
export function StoreInfoTab({ data }: { data: ResponseOf<'getAdminStore'> }) {
  return (
  <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
    <section aria-labelledby="store-info-heading" className="rounded-2xl border bg-card p-5 shadow-card sm:p-6 lg:col-span-7">
      <h3 id="store-info-heading" className="border-b pb-3 text-base font-extrabold">Identitas &amp; Lokasi Lapak</h3>
      <dl className="mt-2 divide-y text-sm">
        <div className="flex items-center justify-between gap-3 py-3">
          <dt className="text-muted-foreground">Link toko</dt>
          <dd className="font-bold break-all">/{data.slug}</dd>
        </div>
        <div className="flex items-center justify-between gap-3 py-3">
          <dt className="text-muted-foreground">Lokasi &amp; Patokan</dt>
          <dd className="text-right font-semibold">{data.marketName ?? '-'}{data.stall ? ` (${data.stall})` : ''}</dd>
        </div>
        <div className="flex items-center justify-between gap-3 py-3">
          <dt className="text-muted-foreground">Pesanan online</dt>
          <dd>
            <Badge tone={data.acceptsOnlineOrders ? 'success' : 'neutral'}>
              {data.acceptsOnlineOrders ? 'Menerima pesanan' : 'Nonaktif'}
            </Badge>
          </dd>
        </div>
        <div className="flex items-center justify-between gap-3 py-3">
          <dt className="text-muted-foreground">Terdaftar</dt>
          <dd className="text-right font-semibold tabular-nums">{formatTime(data.createdAt)}</dd>
        </div>
      </dl>
    </section>

    <section aria-labelledby="store-owner-heading" className="space-y-4 rounded-2xl border bg-card p-5 shadow-card sm:p-6 lg:col-span-5">
      <div className="flex items-center gap-2 border-b pb-3">
        <UserIcon aria-hidden className="size-4 text-primary-strong" />
        <h3 id="store-owner-heading" className="text-base font-extrabold">Pemilik &amp; Paket Berlaku</h3>
      </div>
      <dl className="divide-y text-sm">
        <div className="flex items-center justify-between gap-3 py-2.5 first:pt-0">
          <dt className="text-muted-foreground">Pemilik</dt>
          <dd className="text-right font-semibold">
            {data.owner ? (
              <Link href={`/admin/pengguna/${data.owner.id}`} className="inline-flex min-h-12 items-center text-primary-strong underline-offset-4 hover:underline">
                {data.owner.name} ({data.owner.phone})
              </Link>
            ) : '-'}
          </dd>
        </div>
        <div className="flex items-center justify-between gap-3 py-2.5 last:pb-0">
          <dt className="text-muted-foreground">Paket berlaku</dt>
          <dd className="text-right font-semibold">{planLine(data, formatTime)}</dd>
        </div>
      </dl>
      <p className="rounded-xl bg-surface p-3.5 text-xs leading-relaxed text-muted-foreground">
        Data keuangan toko tidak ditampilkan di sini. Membuka halaman ini tercatat otomatis di catatan audit.
      </p>
    </section>
  </div>
  );
}
