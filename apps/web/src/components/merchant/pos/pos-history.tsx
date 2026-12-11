'use client';

import { formatRupiah } from '@bakulanku/shared';
import { Printer } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { ErrorBlock } from '@/components/error-block';
import { ReasonSheet } from '@/components/merchant/cash/reason-sheet';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { NoticeBadge } from '@/components/ui/notice-badge';
import { StatusBlock } from '@/components/ui/status-block';
import { TextField } from '@/components/ui/text-field';
import { api } from '@/lib/api';
import { useLoad } from '@/lib/use-load';
import { useMerchantStore } from '../merchant-store';
import { PageHeader } from '../page-header';

const clock = new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit' });

/** The sales made at the stall on one day, newest first. The owner can take one back from here, for a mistake found later. */
export function PosHistory() {
  const { store } = useMerchantStore();
  const [date, setDate] = useState('');
  const [taking, setTaking] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const canVoid = store.permissions.includes('pesanan.batalkan');
  const list = useLoad(
    (signal) => api.request('listPosSales', { params: { storeId: store.storeId }, query: date ? { date } : {}, signal }),
    `${store.storeId}:${date}`,
  );
  const sales = list.data?.items ?? [];
  const taken = sales.find((sale) => sale.id === taking);

  let body;
  if (list.error) body = <ErrorBlock error={list.error} onRetry={list.reload} retrying={list.loading} />;
  else if (!list.data) body = <StatusBlock kind="loading" title="Memuat penjualan…" />;
  else if (sales.length === 0) body = <StatusBlock kind="empty" title="Belum ada penjualan" description="Penjualan dari Kasir pada hari ini akan muncul di sini." />;
  else {
    body = (
      <ul className="flex flex-col gap-3">
        {sales.map((sale) => (
          <li key={sale.id} className="flex flex-col gap-2 rounded-xl border bg-card p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="font-extrabold">#{sale.number} · {clock.format(new Date(sale.createdAt))}</p>
                <p className="text-sm text-muted-foreground break-words">
                  {sale.items.filter((i) => i.status === 'tersedia').map((i) => i.productName).join(', ')}
                </p>
              </div>
              <div className="shrink-0 text-right">
                <p className="font-extrabold tabular-nums">{formatRupiah(sale.finalTotal ?? sale.estimatedTotal)}</p>
                {sale.status === 'dibatalkan' && <Badge tone="warning">Dibatalkan</Badge>}
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button asChild variant="outline"><Link href={`/pedagang/kasir/struk/${sale.id}`}><Printer aria-hidden />Struk</Link></Button>
              {canVoid && sale.status === 'selesai' && (
                <Button variant="outline" onClick={() => setTaking(sale.id)}>Batalkan</Button>
              )}
            </div>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <main className="mx-auto max-w-2xl px-4 pb-24">
      <PageHeader title="Penjualan kasir" subtitle={list.data ? `Total ${formatRupiah(list.data.total)}` : undefined} backHref="/pedagang/kasir" />
      <NoticeBadge message={notice} onDismiss={() => setNotice('')} />
      <div className="mb-4">
        <TextField label="Tanggal" type="date" value={date || list.data?.date || ''} onChange={(event) => setDate(event.target.value)} />
      </div>
      {body}
      <ReasonSheet
        open={taking !== null}
        onOpenChange={(open) => !open && setTaking(null)}
        title={taken ? `Batalkan penjualan #${taken.number}?` : 'Batalkan penjualan?'}
        description="Barangnya kembali ke stok. Uangnya dibalik di buku kas, atau bonnya dikurangi bila ini bon. Tercatat di riwayat aktivitas."
        label="Alasan pembatalan"
        placeholder="Contoh: Pembeli batal, barang dikembalikan"
        submitLabel="Ya, batalkan"
        onSubmitReason={async (reason) => {
          if (!taken) return;
          await api.request('voidPosSale', { params: { storeId: store.storeId, orderId: taken.id }, body: { reason } });
          setNotice(`Penjualan #${taken.number} dibatalkan.`);
          list.reload();
        }}
      />
    </main>
  );
}
