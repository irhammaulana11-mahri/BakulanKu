'use client';

import { Plus, Trash2 } from 'lucide-react';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { FormError } from '@/components/form-error';
import { Button } from '@/components/ui/button';
import { PreviewDrawer } from '@/components/ui/preview-drawer';
import { SelectField } from '@/components/ui/select-field';
import { TextAreaField } from '@/components/ui/text-area-field';
import { TextField } from '@/components/ui/text-field';
import { api, errorMessage, newIdempotencyKey, type ResponseOf } from '@/lib/api';
import {
  emptyLine, lineError, normalizeAmount, receivers, suggestMatch,
  type StallStock, type TransferLine,
} from '@/lib/merchant/stock-transfer';

type Category = ResponseOf<'listCategories'>['items'][number];

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The current stall of the screen; the API call is made in its name. */
  storeId: string;
  stalls: StallStock[];
  /** Reloads the stock the sheet works from, after a good was copied into a stall. */
  onStockChanged: () => void;
  onDone: () => void;
}

const goodLabel = (good: StallStock['items'][number]) => `${good.name} (${good.onHand} ${good.unit})`;

/** One transfer: from a stall to another, up to 50 goods. A good that does not exist in the destination can be copied there on the spot. */
export function TransferSheet({ open, onOpenChange, storeId, stalls, onStockChanged, onDone }: Props) {
  const formId = useId();
  const [fromId, setFromId] = useState('');
  const [toId, setToId] = useState('');
  const [lines, setLines] = useState<TransferLine[]>([emptyLine()]);
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<Record<number, string>>({});
  const [submitError, setSubmitError] = useState<unknown>(null);
  const [submitting, setSubmitting] = useState(false);
  const [copying, setCopying] = useState<number | null>(null);
  const [categories, setCategories] = useState<Category[] | null>(null);
  const [categoryId, setCategoryId] = useState('');
  const keyRef = useRef<string | null>(null);

  const from = stalls.find((stall) => stall.storeId === fromId);
  const to = stalls.find((stall) => stall.storeId === toId);

  useEffect(() => {
    if (!open) return;
    keyRef.current = null;
    setFromId('');
    setToId('');
    setLines([emptyLine()]);
    setNote('');
    setErrors({});
    setSubmitError(null);
    setCopying(null);
    // Only when the sheet opens: the stock list refreshing behind it must not wipe what was typed.
  }, [open]);

  // The stock arrives after the sheet opens; choose the stalls once, then leave the owner's choice alone.
  useEffect(() => {
    if (open && !fromId && stalls.length >= 2) {
      setFromId(stalls[0]!.storeId);
      setToId(stalls[1]!.storeId);
    }
  }, [open, fromId, stalls]);

  function touch() {
    keyRef.current = null;
    setSubmitError(null);
  }

  function changeStall(which: 'from' | 'to', value: string) {
    touch();
    if (which === 'from') setFromId(value); else setToId(value);
    setLines([emptyLine()]);
    setErrors({});
    setCopying(null);
  }

  function setLine(index: number, patch: Partial<TransferLine>) {
    touch();
    setLines((previous) => previous.map((line, at) => (at === index ? { ...line, ...patch } : line)));
    setErrors((previous) => { const next = { ...previous }; delete next[index]; return next; });
  }

  function pickSource(index: number, productId: string) {
    const source = from?.items.find((good) => good.productId === productId);
    const match = source && to ? suggestMatch(source, to.items) : null;
    setCopying(null);
    setLine(index, { fromProductId: productId, toProductId: match?.productId ?? '' });
  }

  async function startCopy(index: number) {
    setCopying(index);
    setCategoryId('');
    if (!to) return;
    try {
      setCategories((await api.request('listCategories', { params: { storeId: to.storeId } })).items);
    } catch (error) {
      setSubmitError(error);
    }
  }

  async function confirmCopy(index: number) {
    const line = lines[index];
    if (!line || !from || !to || !categoryId) return;
    try {
      const copied = await api.request('copyProductToStall', {
        params: { storeId },
        body: { fromStoreId: from.storeId, productId: line.fromProductId, toStoreId: to.storeId, categoryId },
      });
      onStockChanged();
      setLine(index, { toProductId: copied.productId });
      setCopying(null);
    } catch (error) {
      setSubmitError(error);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!from || !to) return;
    const found: Record<number, string> = {};
    lines.forEach((line, index) => {
      const problem = lineError(line, from.items.find((good) => good.productId === line.fromProductId));
      if (problem) found[index] = problem;
    });
    const picked = lines.map((line) => line.fromProductId).filter(Boolean);
    if (new Set(picked).size !== picked.length) found[0] = found[0] ?? 'Satu barang hanya boleh muncul sekali.';
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    setSubmitting(true);
    setSubmitError(null);
    const idempotencyKey = (keyRef.current ??= newIdempotencyKey());
    try {
      await api.request('createStockTransfer', {
        params: { storeId },
        body: {
          fromStoreId: from.storeId, toStoreId: to.storeId, note: note.trim() || undefined,
          items: lines.map((line) => ({ fromProductId: line.fromProductId, toProductId: line.toProductId, quantity: normalizeAmount(line.quantity) })),
        },
        idempotencyKey,
      });
      keyRef.current = null;
      onDone();
      onOpenChange(false);
    } catch (error) {
      setSubmitError(error);
    } finally {
      setSubmitting(false);
    }
  }

  const taken = new Set(lines.map((line) => line.fromProductId));
  return (
    <PreviewDrawer
      open={open}
      onOpenChange={(next) => !submitting && onOpenChange(next)}
      title="Pindahkan stok"
      subtitle="Stok berkurang di lapak asal dan bertambah di lapak tujuan. Buku kas tidak berubah."
      footer={(
        <div className="grid grid-cols-2 gap-2.5">
          <Button type="button" variant="ghost" disabled={submitting} onClick={() => onOpenChange(false)} className="border border-border bg-card text-foreground hover:bg-surface">Batal</Button>
          <Button type="submit" form={formId} loading={submitting} disabled={!from || !to}>Pindahkan</Button>
        </div>
      )}
    >
      <form id={formId} noValidate onSubmit={submit} className="flex flex-col gap-4">
        <SelectField label="Dari lapak" value={fromId} onChange={(event) => changeStall('from', event.target.value)}>
          {stalls.filter((stall) => stall.storeId !== toId).map((stall) => <option key={stall.storeId} value={stall.storeId}>{stall.name}</option>)}
        </SelectField>
        <SelectField label="Ke lapak" value={toId} onChange={(event) => changeStall('to', event.target.value)}>
          {stalls.filter((stall) => stall.storeId !== fromId).map((stall) => <option key={stall.storeId} value={stall.storeId}>{stall.name}</option>)}
        </SelectField>

        <ul className="flex flex-col gap-3">
          {lines.map((line, index) => {
            const source = from?.items.find((good) => good.productId === line.fromProductId);
            const options = source && to ? receivers(source, to.items) : [];
            return (
              <li key={index} className="flex flex-col gap-3 rounded-2xl border bg-surface/60 p-3">
                <SelectField label={`Barang ${index + 1}`} value={line.fromProductId} onChange={(event) => pickSource(index, event.target.value)}>
                  <option value="">Pilih barang…</option>
                  {from?.items.filter((good) => good.productId === line.fromProductId || !taken.has(good.productId)).map((good) => (
                    <option key={good.productId} value={good.productId}>{goodLabel(good)}</option>
                  ))}
                </SelectField>
                {source && (
                  <>
                    <SelectField label="Barang yang sama di lapak tujuan" value={line.toProductId} onChange={(event) => setLine(index, { toProductId: event.target.value })}>
                      <option value="">{options.length === 0 ? 'Belum ada di lapak tujuan' : 'Pilih barang…'}</option>
                      {options.map((good) => <option key={good.productId} value={good.productId}>{goodLabel(good)}</option>)}
                    </SelectField>
                    {!line.toProductId && copying !== index && (
                      <Button type="button" variant="ghost" onClick={() => startCopy(index)} className="border border-border bg-card text-foreground hover:bg-surface">
                        Salin ke lapak tujuan
                      </Button>
                    )}
                    {copying === index && (
                      <div className="flex flex-col gap-2 rounded-xl border bg-card p-3">
                        <p className="text-sm text-muted-foreground">Barangnya dibuat di {to?.name} dengan stok nol. Harga diatur di sana.</p>
                        <SelectField label="Kategori di lapak tujuan" value={categoryId} onChange={(event) => setCategoryId(event.target.value)}>
                          <option value="">Pilih kategori…</option>
                          {(categories ?? []).map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
                        </SelectField>
                        <div className="grid grid-cols-2 gap-2.5">
                          <Button type="button" variant="ghost" onClick={() => setCopying(null)} className="border border-border bg-card text-foreground hover:bg-surface">Batal</Button>
                          <Button type="button" disabled={!categoryId} onClick={() => confirmCopy(index)}>Salin</Button>
                        </div>
                      </div>
                    )}
                  </>
                )}
                <TextField
                  label={source ? `Jumlah (${source.unit})` : 'Jumlah'} inputMode="decimal" value={line.quantity}
                  onChange={(event) => setLine(index, { quantity: event.target.value })} error={errors[index]}
                />
                {lines.length > 1 && (
                  <Button type="button" variant="ghost" onClick={() => { touch(); setLines((previous) => previous.filter((_, at) => at !== index)); setErrors({}); }} className="border border-border bg-card text-foreground hover:bg-surface">
                    <Trash2 aria-hidden className="size-4" /> Hapus baris
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
        {lines.length < 50 && (
          <Button type="button" variant="ghost" onClick={() => { touch(); setLines((previous) => [...previous, emptyLine()]); }} className="border border-border bg-card text-foreground hover:bg-surface">
            <Plus aria-hidden className="size-4" /> Tambah barang
          </Button>
        )}
        <TextAreaField label="Catatan (boleh dikosongkan)" value={note} maxLength={300} onChange={(event) => { touch(); setNote(event.target.value); }} />
        {submitError ? <FormError message={errorMessage(submitError)} /> : null}
      </form>
    </PreviewDrawer>
  );
}
