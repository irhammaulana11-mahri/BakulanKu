'use client';

import { checkStaticQris, QRIS_REFUSALS } from '@bakulanku/shared';
import { useRef, useState, type FormEvent } from 'react';
import { ErrorBlock } from '@/components/error-block';
import { FormError } from '@/components/form-error';
import { QrCode } from '@/components/qr-code';
import { Button } from '@/components/ui/button';
import { FieldShell, inputClass } from '@/components/ui/form-controls';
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

function Editor({ onSaved, onCancel }: { onSaved: (next: Qris) => void; onCancel: () => void }) {
  const { store } = useMerchantStore();
  const [code, setCode] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const checked = code.trim() ? checkStaticQris(code) : null;
  const picker = useRef<HTMLInputElement>(null);

  async function pick(file: File | undefined) {
    if (!file) return;
    setError('');
    const found = await readPicture(file);
    if (found) { setCode(found); setNote(''); return; }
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
    let next: Qris | undefined;
    try {
      // A code may be asked for first: the api client asks and sends this same request again.
      next = await api.request('saveQris', { params: { storeId: store.storeId }, body: { payload: code.trim() } });
    } catch (failure) {
      setError(errorMessage(failure));
    }
    setSending(false);
    if (next) onSaved(next);
  }

  return (
    <form onSubmit={save} noValidate className="flex flex-col gap-3 rounded-lg border bg-card p-3">
      <input ref={picker} type="file" accept="image/*" className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ''; void pick(file); }} />
      <Button type="button" variant="outline" size="lg" onClick={() => picker.current?.click()}>Pilih gambar QRIS</Button>
      {note && <p role="status" className="text-sm font-semibold">{note}</p>}
      <FieldShell label="Atau tempel kode QRIS" hint="Pakai QRIS toko Anda yang tanpa nominal (QRIS statis), dari bank atau e-wallet yang Anda daftarkan sendiri.">
        {({ id, describedBy }) => (
          <textarea id={id} aria-describedby={describedBy} rows={4} autoComplete="off" spellCheck={false} value={code}
            onChange={(event) => { setCode(event.target.value); setError(''); setNote(''); }} className={`${inputClass} h-auto py-2 font-mono text-sm`} />
        )}
      </FieldShell>
      {checked && (checked.ok
        ? <p role="status" className="rounded-lg bg-success-soft p-3 font-semibold text-success-strong">Nama di QRIS ini: {checked.merchantName}. Pastikan ini nama toko Anda.</p>
        : <p role="alert" className="text-sm font-semibold text-destructive">{QRIS_REFUSALS[checked.reason]}</p>)}
      <p className="text-sm text-muted-foreground">Mengganti QRIS mengubah ke mana pembeli mengirim uang, jadi Anda diminta kode WhatsApp dulu.</p>
      <FormError message={error} />
      <div className="flex gap-3">
        <Button type="button" variant="outline" size="lg" className="flex-1" onClick={onCancel}>Batal</Button>
        <Button type="submit" size="lg" className="flex-1" loading={sending}>Simpan QRIS</Button>
      </div>
    </form>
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
    }
    setRemoving(false);
  }

  if (editing) {
    return <Editor onCancel={() => setEditing(false)} onSaved={(next) => { setData(next); setSaved('QRIS disimpan.'); setEditing(false); }} />;
  }
  return (
    <div className="flex flex-col gap-3">
      {data.configured && data.payload ? (
        <div className="flex flex-col items-center gap-2 rounded-lg border bg-card p-3">
          <QrCode value={data.payload} label={`QRIS ${data.merchantName ?? ''}`} />
          <p className="font-semibold">{data.merchantName}</p>
        </div>
      ) : (
        <p className="rounded-lg border bg-card p-3">QRIS belum diisi.</p>
      )}
      {saved && <p role="status" className="rounded-lg bg-success-soft p-3 font-semibold text-success-strong">{saved}</p>}
      <p className="text-sm text-muted-foreground">
        Ini QRIS yang Anda daftarkan sendiri. Pembeli bisa membayar ke sini saat mengambil pesanan, uang masuk langsung ke rekening Anda, dan BakulanKu tidak memegang dana.
        Anda sendiri yang memastikan uangnya masuk dan menandai lunas. Belum ada konfirmasi otomatis.
      </p>
      <FormError message={error} />
      {!canChange ? null : confirmRemove ? (
        <div className="flex flex-col gap-2 rounded-lg border-2 border-destructive p-3">
          <p className="font-semibold">Hapus QRIS dari toko ini?</p>
          <div className="flex gap-3">
            <Button type="button" variant="outline" size="lg" className="flex-1" onClick={() => setConfirmRemove(false)}>Batal</Button>
            <Button type="button" size="lg" className="flex-1" loading={removing} onClick={remove}>Ya, hapus</Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          <Button type="button" variant="outline" size="lg" onClick={() => { setSaved(''); setEditing(true); }}>{data.configured ? 'Ganti QRIS' : 'Isi QRIS'}</Button>
          {data.configured && <Button type="button" variant="outline" size="lg" onClick={() => { setSaved(''); setConfirmRemove(true); }}>Hapus QRIS</Button>}
        </div>
      )}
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
