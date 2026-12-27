'use client';

import { Pencil, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { ConfirmDialog } from '@/components/admin/confirm-dialog';
import { ErrorBlock } from '@/components/error-block';
import { FormError } from '@/components/form-error';
import { QrCode } from '@/components/qr-code';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { NoticeBadge } from '@/components/ui/notice-badge';
import { StatusBlock } from '@/components/ui/status-block';
import { api, errorMessage } from '@/lib/api';
import { useLoad } from '@/lib/use-load';
import { useMerchantStore } from '../merchant-store';
import { QrisEditorDrawer, type Qris } from './qris-editor-drawer';


function Summary({ initial }: { initial: Qris }) {
  const { store } = useMerchantStore();
  const canChange = store.permissions.includes('rekening.ubah');
  const [data, setData] = useState(initial);
  const [editing, setEditing] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [saved, setSaved] = useState('');
  const [error, setError] = useState('');
  const [removing, setRemoving] = useState(false);

  async function remove() {
    setRemoving(true);
    setError('');
    try {
      await api.request('removeQris', { params: { storeId: store.storeId } });
      setData({ configured: false, merchantName: null, payload: null, updatedAt: null });
      setSaved('QRIS dihapus. Pembeli tidak lagi melihatnya.');
      setConfirmRemove(false);
    } catch (failure) {
      setError(errorMessage(failure));
      setConfirmRemove(false);
    } finally {
      setRemoving(false);
    }
  }

  return (
    <div className="flex flex-col gap-4 rounded-2xl border bg-card p-5 shadow-card">
      <NoticeBadge message={saved} onDismiss={() => setSaved('')} />

      <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3.5">
        <div className="flex items-center gap-2.5">
          <h3 className="text-base font-extrabold">QRIS Toko</h3>
          <Badge tone={data.configured ? 'success' : 'neutral'}>
            {data.configured ? 'Aktif' : 'Belum diisi'}
          </Badge>
        </div>

        {canChange && (
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              variant="ghost"
              onClick={() => { setSaved(''); setEditing(true); }}
              className="gap-1.5 border border-border bg-card text-sm text-foreground hover:bg-surface"
            >
              {data.configured ? <Pencil aria-hidden className="size-4" /> : <Plus aria-hidden className="size-4" />}
              {data.configured ? 'Ganti' : 'Pasang QRIS'}
            </Button>
            {data.configured && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Hapus QRIS"
                title="Hapus QRIS"
                onClick={() => { setSaved(''); setConfirmRemove(true); }}
                className="text-destructive"
              >
                <Trash2 aria-hidden className="size-4" />
              </Button>
            )}
          </div>
        )}
      </div>

      {data.configured && data.payload ? (
        <div className="flex flex-col gap-5 sm:flex-row sm:items-start">
          <div className="shrink-0 self-center rounded-xl border border-border bg-white p-3 sm:self-start">
            <QrCode value={data.payload} label={`QRIS ${data.merchantName ?? ''}`} />
          </div>
          <div className="min-w-0 flex-1 space-y-2.5">
            <div>
              <p className="text-xs font-medium text-muted-foreground">Nama merchant di QRIS</p>
              <p className="mt-0.5 text-base font-extrabold text-foreground">{data.merchantName || '-'}</p>
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Pembeli dapat memindai QRIS ini saat mengambil pesanan. Uang masuk langsung ke rekening Anda dan pelunasan tetap dikonfirmasi manual oleh Anda.
            </p>
          </div>
        </div>
      ) : (
        <p className="py-2 text-sm text-muted-foreground">
          Belum ada QRIS statis yang terpasang. Pasang QRIS milik toko Anda agar pembeli bisa memindai saat mengambil pesanan.
        </p>
      )}

      <p className="border-t pt-3 text-xs leading-relaxed text-muted-foreground">
        BakulanKu tidak memegang dana pembayaran QRIS toko. Belum tersedia konfirmasi pembayaran otomatis.
      </p>

      <FormError message={error} />

      <QrisEditorDrawer
        open={editing}
        onOpenChange={setEditing}
        hasQris={data.configured}
        onSaved={(next) => {
          setData(next);
          setSaved('QRIS toko disimpan.');
        }}
      />

      <ConfirmDialog
        open={confirmRemove}
        title="Hapus QRIS dari toko ini?"
        description="Pembeli tidak lagi melihat kode QRIS ini. QRIS tidak bisa dihapus selama masih ada pesanan bayar di muka yang belum selesai, atau pengiriman masih menyala dan toko belum punya rekening."
        confirmLabel="Ya, hapus QRIS"
        cancelLabel="Batal"
        tone="destructive"
        loading={removing}
        onCancel={() => setConfirmRemove(false)}
        onConfirm={() => void remove()}
      />
    </div>
  );
}

export function QrisSection() {
  const { store } = useMerchantStore();
  const qris = useLoad((signal) => api.request('getQris', { params: { storeId: store.storeId }, signal }), store.storeId);
  if (qris.data) return <Summary key={store.storeId} initial={qris.data} />;
  if (qris.error) return <ErrorBlock error={qris.error} onRetry={qris.reload} retrying={qris.loading} />;
  return <StatusBlock kind="loading" title="Memuat QRIS…" />;
}
