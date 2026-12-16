'use client';

import { checkStaticQris, QRIS_REFUSALS } from '@bakulanku/shared';
import { Pencil, Plus, Trash2, Upload } from 'lucide-react';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { ConfirmDialog } from '@/components/admin/confirm-dialog';
import { ErrorBlock } from '@/components/error-block';
import { FormError } from '@/components/form-error';
import { QrCode } from '@/components/qr-code';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { FieldShell } from '@/components/ui/form-controls';
import { NoticeBadge } from '@/components/ui/notice-badge';
import { PreviewDrawer } from '@/components/ui/preview-drawer';
import { StatusBlock } from '@/components/ui/status-block';
import { api, errorMessage, type ResponseOf } from '@/lib/api';
import { useLoad } from '@/lib/use-load';
import { useMerchantStore } from '../merchant-store';

type Qris = ResponseOf<'getQris'>;

interface Detector { detect: (image: ImageBitmap) => Promise<{ rawValue: string }[]> }
declare global {
  interface Window { BarcodeDetector?: new (options: { formats: string[] }) => Detector }
}

/** Reads a QR code from a picture with the phone's own detector, when it has one. */
async function readPicture(file: File): Promise<string | null> {
  if (!window.BarcodeDetector) return null;
  try {
    const bitmap = await createImageBitmap(file);
    try {
      const found = await new window.BarcodeDetector({ formats: ['qr_code'] }).detect(bitmap);
      return found[0]?.rawValue ?? null;
    } finally {
      bitmap.close();
    }
  } catch {
    return null;
  }
}

function QrisEditorDrawer({
  open,
  onOpenChange,
  hasQris,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  hasQris: boolean;
  onSaved: (next: Qris) => void;
}) {
  const { store } = useMerchantStore();
  const formId = useId();
  const [code, setCode] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const checked = code.trim() ? checkStaticQris(code) : null;
  const picker = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setCode('');
      setNote('');
      setError('');
    }
  }, [open]);

  async function pick(file: File | undefined) {
    if (!file) return;
    setError('');
    const found = await readPicture(file);
    if (found) {
      setCode(found);
      setNote('');
      return;
    }
    setNote(window.BarcodeDetector
      ? 'Kode di gambar itu tidak terbaca. Coba foto yang lebih jelas, atau tempel kodenya di bawah.'
      : 'HP ini belum bisa membaca kode dari gambar. Tempel kode QRIS Anda di bawah (bisa disalin dari aplikasi bank atau e-wallet).');
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!checked) return setError('Pilih gambar QRIS atau tempel kodenya dulu.');
    if (!checked.ok) return setError(QRIS_REFUSALS[checked.reason]);
    setSending(true);
    setError('');
    try {
      const next = await api.request('saveQris', { params: { storeId: store.storeId }, body: { payload: code.trim() } });
      onSaved(next);
      onOpenChange(false);
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setSending(false);
    }
  }

  return (
    <PreviewDrawer
      open={open}
      onOpenChange={(next) => !sending && onOpenChange(next)}
      title={hasQris ? 'Ganti QRIS toko' : 'Pasang QRIS toko'}
      subtitle="Gunakan QRIS statis (tanpa nominal) milik lapak Anda."
      footer={(
        <div className="grid grid-cols-2 gap-2.5">
          <Button
            type="button"
            variant="ghost"
            disabled={sending}
            onClick={() => onOpenChange(false)}
            className="border border-border bg-card text-foreground hover:bg-surface"
          >
            Batal
          </Button>
          <Button type="submit" form={formId} loading={sending}>
            Simpan QRIS
          </Button>
        </div>
      )}
    >
      <form id={formId} onSubmit={save} noValidate className="flex flex-col gap-4">
        <input
          ref={picker}
          type="file"
          accept="image/*"
          className="sr-only"
          tabIndex={-1}
          aria-hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            void pick(file);
          }}
        />

        <button
          type="button"
          onClick={() => picker.current?.click()}
          className="flex min-h-20 cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-border bg-surface/60 px-4 py-4 text-center transition-colors hover:bg-surface focus-visible:outline-2 focus-visible:outline-ring"
        >
          <Upload aria-hidden className="size-5 text-primary-strong" />
          <span className="text-sm font-bold text-foreground">Pilih gambar QRIS dari galeri</span>
          <span className="text-xs text-muted-foreground">Sistem membaca kode QR statis secara otomatis</span>
        </button>

        {note && <p role="status" className="text-xs font-semibold text-foreground">{note}</p>}

        <FieldShell
          label="Atau tempel kode QRIS"
          hint="Pakai QRIS toko Anda yang tanpa nominal (QRIS statis), dari bank atau e-wallet yang Anda daftarkan sendiri."
        >
          {({ id, describedBy }) => (
            <textarea
              id={id}
              aria-describedby={describedBy}
              rows={4}
              autoComplete="off"
              spellCheck={false}
              value={code}
              onChange={(event) => {
                setCode(event.target.value);
                setError('');
                setNote('');
              }}
              className="w-full rounded-xl border border-border bg-card px-3.5 py-2.5 font-mono text-xs text-foreground placeholder:text-muted-foreground focus-visible:border-ring focus-visible:outline-2 focus-visible:outline-ring"
            />
          )}
        </FieldShell>

        {checked && (checked.ok ? (
          <p role="status" className="rounded-xl bg-success-soft px-3.5 py-2.5 text-sm font-semibold text-success-strong">
            Nama merchant terbaca: {checked.merchantName}. Pastikan sesuai dengan toko Anda.
          </p>
        ) : (
          <p role="alert" className="text-xs font-semibold text-destructive">{QRIS_REFUSALS[checked.reason]}</p>
        ))}

        <p className="rounded-xl bg-surface p-3 text-xs leading-relaxed text-muted-foreground">
          Mengganti QRIS mengubah tujuan transfer pembeli, sehingga Anda diminta verifikasi kode WhatsApp terlebih dahulu.
        </p>

        <FormError message={error} />
      </form>
    </PreviewDrawer>
  );
}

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
