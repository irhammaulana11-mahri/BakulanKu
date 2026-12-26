'use client';

import { formatQuantity, formatRupiah } from '@bakulanku/shared';
import { Minus, Plus, ReceiptText, Search, X } from 'lucide-react';
import { useMemo, useRef, useState, type FormEvent } from 'react';
import { FormError } from '@/components/form-error';
import { Button } from '@/components/ui/button';
import { PreviewDrawer } from '@/components/ui/preview-drawer';
import { TextField } from '@/components/ui/text-field';
import { api, ApiError, newIdempotencyKey } from '@/lib/api';
import { formatUnitContent } from '@/lib/buyer/catalog';
import { BILL_FULL_MESSAGE, billDisplayTotal, billErrorMessage, validateBillBuyerName, type PosBill } from '@/lib/pos/bill';
import { addToSale, isWeighed, priceSale, sellableUnits, unitPrice, unsellableReason, type PricedLine, type SaleLine } from '@/lib/pos/sale';
import type { Product } from '@/lib/products/list';
import { stepQuantity } from '@/lib/quantity-step';
import { cn } from '@/lib/utils';
import { useSay } from '@/components/merchant/merchant-store';

/** Modal to save the current Kasir cart into a new bill or append to an existing open bill. */
export function PosSaveToBillSheet({
  open,
  onOpenChange,
  storeId,
  lines,
  total,
  openBills,
  maxBills,
  onDone,
  onReloadBills,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  storeId: string;
  lines: readonly PricedLine[];
  total: number;
  openBills: readonly PosBill[];
  maxBills: number;
  onDone: (message: string) => void;
  onReloadBills: () => void;
}) {
  const say = useSay();
  const isFull = openBills.length >= maxBills;
  const [target, setTarget] = useState<'new' | string>(isFull && openBills[0] ? openBills[0].id : 'new');
  const [buyerName, setBuyerName] = useState('');
  const [nameError, setNameError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [submitError, setSubmitError] = useState<unknown>(null);
  const idempKey = useRef<{ for: string; value: string } | null>(null);

  const effectiveTarget = target === 'new' && isFull && openBills[0] ? openBills[0].id : target;

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (lines.length === 0 || saving) return;
    setSubmitError(null);
    const items = lines.map((l) => ({
      productId: l.line.productId,
      unitId: l.line.unitId,
      quantity: l.line.quantity,
    }));

    if (effectiveTarget === 'new') {
      const err = validateBillBuyerName(buyerName);
      if (err) {
        setNameError(err);
        return;
      }
      setNameError(null);
      const trimmed = buyerName.trim();
      const signature = JSON.stringify(['open', trimmed, items]);
      if (idempKey.current?.for !== signature) {
        idempKey.current = { for: signature, value: newIdempotencyKey() };
      }
      setSaving(true);
      try {
        const created = await api.request('openPosBill', {
          params: { storeId },
          body: { buyerName: trimmed, items },
          idempotencyKey: idempKey.current.value,
        });
        idempKey.current = null;
        setBuyerName('');
        onDone(`Bill ${created.buyerName} (#${created.number}) dibuka.`);
      } catch (failure) {
        setSubmitError(failure);
      } finally {
        setSaving(false);
      }
      return;
    }

    const signature = JSON.stringify(['add', effectiveTarget, items]);
    if (idempKey.current?.for !== signature) {
      idempKey.current = { for: signature, value: newIdempotencyKey() };
    }
    setSaving(true);
    try {
      const updated = await api.request('addPosBillItems', {
        params: { storeId, orderId: effectiveTarget },
        body: { items },
        idempotencyKey: idempKey.current.value,
      });
      idempKey.current = null;
      onDone(say(`Barang ditambahkan ke bill ${updated.buyerName} (#${updated.number}).`));
    } catch (failure) {
      setSubmitError(failure);
    } finally {
      setSaving(false);
    }
  }

  return (
    <PreviewDrawer
      open={open}
      onOpenChange={(next) => {
        if (!saving) onOpenChange(next);
      }}
      title="Simpan keranjang ke bill"
      subtitle={say(`${lines.length} jenis barang · ${formatRupiah(total)}`)}
      footer={(
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button
            type="button"
            variant="outline"
            disabled={saving}
            onClick={() => onOpenChange(false)}
            className="w-full border border-border bg-card text-foreground hover:bg-surface sm:w-auto"
          >
            Batal
          </Button>
          <Button
            type="submit"
            form="save-to-bill-form"
            loading={saving}
            disabled={saving || (effectiveTarget === 'new' && isFull)}
            className="w-full sm:w-auto"
          >
            {effectiveTarget === 'new' ? 'Simpan bill baru' : 'Tambahkan ke bill'}
          </Button>
        </div>
      )}
    >
      <form id="save-to-bill-form" onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        <div className="space-y-2">
          <p className="text-xs font-semibold text-muted-foreground">
            Tujuan penyimpanan
          </p>

          <label
            className={cn(
              'flex min-h-12 items-center justify-between gap-3 rounded-xl border p-3.5 transition-colors',
              isFull ? 'cursor-not-allowed bg-muted/60 opacity-60' : 'cursor-pointer',
              effectiveTarget === 'new' ? 'border-primary bg-primary-soft/50' : 'border-border bg-card hover:bg-surface/60',
            )}
          >
            <div>
              <p className="text-sm font-bold text-foreground">Buat bill baru</p>
              <p className="text-xs text-muted-foreground">
                {isFull ? (maxBills === 5 ? BILL_FULL_MESSAGE : `Maksimal ${maxBills} bill terbuka.`) : 'Catat untuk meja atau pelanggan baru.'}
              </p>
            </div>
            <input
              type="radio"
              name="bill-target"
              value="new"
              disabled={isFull}
              checked={effectiveTarget === 'new'}
              onChange={() => {
                setTarget('new');
                setSubmitError(null);
              }}
              className="size-4 accent-primary"
            />
          </label>

          {effectiveTarget === 'new' && !isFull && (
            <div className="rounded-xl border border-border bg-surface/50 p-3.5">
              <TextField
                label="Nama pemesan / meja"
                value={buyerName}
                maxLength={40}
                onChange={(e) => {
                  setBuyerName(e.target.value);
                  if (nameError) setNameError(validateBillBuyerName(e.target.value));
                }}
                placeholder="Contoh: Meja 2 atau Pak Budi"
                hint="2–40 huruf"
                error={nameError ?? undefined}
                required
              />
            </div>
          )}

          {openBills.length > 0 && (
            <div className="space-y-2 pt-1">
              <p className="text-xs font-semibold text-muted-foreground">Atau gabung ke bill terbuka:</p>
              <ul className="space-y-2">
                {openBills.map((bill) => {
                  const selected = effectiveTarget === bill.id;
                  return (
                    <li key={bill.id}>
                      <label
                        className={cn(
                          'flex min-h-12 cursor-pointer items-center justify-between gap-3 rounded-xl border p-3 transition-colors',
                          selected ? 'border-primary bg-primary-soft/50' : 'border-border bg-card hover:bg-surface/60',
                        )}
                      >
                        <div className="min-w-0">
                          <p className="flex items-center gap-1.5 text-sm font-bold text-foreground">
                            <ReceiptText aria-hidden className="size-3.5 shrink-0 text-primary-strong" />
                            <span className="truncate">{bill.buyerName}</span>
                            <span className="text-xs text-muted-foreground">#{bill.number}</span>
                          </p>
                          <p className="text-xs text-muted-foreground tabular-nums">
                            Total sementara {formatRupiah(billDisplayTotal(bill))}
                          </p>
                        </div>
                        <input
                          type="radio"
                          name="bill-target"
                          value={bill.id}
                          checked={selected}
                          onChange={() => {
                            setTarget(bill.id);
                            setSubmitError(null);
                          }}
                          className="size-4 accent-primary"
                        />
                      </label>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>

        {submitError !== null && (
          <div className="space-y-2">
            <FormError message={billErrorMessage(submitError)} />
            {submitError instanceof ApiError &&
              (submitError.code === 'kunci_dipakai' || submitError.code === 'bill_sudah_ditutup') && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    idempKey.current = null;
                    onReloadBills();
                    setSubmitError(null);
                  }}
                >
                  Muat ulang daftar bill
                </Button>
              )}
          </div>
        )}
      </form>
    </PreviewDrawer>
  );
}

/** Drawer to open a new bill or add items to an existing bill right inside the Bill Terbuka tab. */
export function PosBillCatalogSheet({
  mode,
  onClose,
  storeId,
  products,
  onSaved,
  onReloadBills,
}: {
  mode: null | { kind: 'new-bill' } | { kind: 'add-to-bill'; bill: PosBill };
  onClose: () => void;
  storeId: string;
  products: readonly Product[];
  onSaved: (message: string, reopenBillId?: string) => void;
  onReloadBills: () => void;
}) {
  const say = useSay();
  const [search, setSearch] = useState('');
  const [lines, setLines] = useState<SaleLine[]>([]);
  const [selectedUnits, setSelectedUnits] = useState<Record<string, string>>({});
  const [buyerName, setBuyerName] = useState('');
  const [pieceCountText, setPieceCountText] = useState('');
  const [nameError, setNameError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [submitError, setSubmitError] = useState<unknown>(null);
  const idempKey = useRef<{ for: string; value: string } | null>(null);

  const priced = useMemo(() => priceSale(lines, products), [lines, products]);

  const filteredProducts = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return products.filter((p) => {
      if (unsellableReason(p) !== null) return false;
      if (!needle) return true;
      return p.name.toLowerCase().includes(needle);
    });
  }, [products, search]);

  function activeUnitFor(product: Product) {
    const units = sellableUnits(product);
    const chosen = selectedUnits[product.id];
    return units.find((u) => u.id === chosen) ?? units.find((u) => u.isBase) ?? units[0];
  }

  function stepLine(target: PricedLine, direction: 'up' | 'down') {
    const step = isWeighed(target.product, target.unit) ? '0.1' : '1';
    const next = stepQuantity(target.line.quantity, direction, { step, min: '0', max: '999999' });
    setLines(
      priced.lines
        .map((entry) => (entry === target ? { ...entry.line, quantity: next } : entry.line))
        .filter((entry) => Number(entry.quantity) > 0),
    );
  }

  function resetAndClose() {
    if (saving) return;
    setLines([]);
    setBuyerName('');
    setPieceCountText('');
    setNameError(null);
    setSubmitError(null);
    setSearch('');
    idempKey.current = null;
    onClose();
  }

  async function submit() {
    if (!mode || priced.lines.length === 0 || saving) return;
    setSubmitError(null);
    const items = priced.lines.map((l) => ({
      productId: l.line.productId,
      unitId: l.line.unitId,
      quantity: l.line.quantity,
    }));

    if (mode.kind === 'new-bill') {
      const err = validateBillBuyerName(buyerName);
      if (err) {
        setNameError(err);
        return;
      }
      setNameError(null);
      const trimmed = buyerName.trim();
      const rawPieces = pieceCountText.trim();
      const parsedPieces = /^\d+$/.test(rawPieces) ? Number(rawPieces) : NaN;
      const itemPieceCount = Number.isSafeInteger(parsedPieces) && parsedPieces >= 1 && parsedPieces <= 9999
        ? parsedPieces
        : undefined;
      const signature = JSON.stringify(['open', trimmed, itemPieceCount ?? null, items]);
      if (idempKey.current?.for !== signature) {
        idempKey.current = { for: signature, value: newIdempotencyKey() };
      }
      setSaving(true);
      try {
        const created = await api.request('openPosBill', {
          params: { storeId },
          body: { buyerName: trimmed, items, ...(itemPieceCount !== undefined ? { itemPieceCount } : {}) },
          idempotencyKey: idempKey.current.value,
        });
        setLines([]);
        setBuyerName('');
        setPieceCountText('');
        setSearch('');
        idempKey.current = null;
        onSaved(`Bill ${created.buyerName} (#${created.number}) dibuka.`);
      } catch (failure) {
        setSubmitError(failure);
      } finally {
        setSaving(false);
      }
      return;
    }

    const signature = JSON.stringify(['add', mode.bill.id, items]);
    if (idempKey.current?.for !== signature) {
      idempKey.current = { for: signature, value: newIdempotencyKey() };
    }
    setSaving(true);
    try {
      const updated = await api.request('addPosBillItems', {
        params: { storeId, orderId: mode.bill.id },
        body: { items },
        idempotencyKey: idempKey.current.value,
      });
      setLines([]);
      setSearch('');
      idempKey.current = null;
      onSaved(say(`Barang ditambahkan ke bill ${updated.buyerName}.`), updated.id);
    } catch (failure) {
      setSubmitError(failure);
    } finally {
      setSaving(false);
    }
  }

  return (
    <PreviewDrawer
      open={mode !== null}
      onOpenChange={(open) => {
        if (!open) resetAndClose();
      }}
      title={mode?.kind === 'new-bill' ? 'Buka bill baru' : mode ? say(`Tambah barang · ${mode.bill.buyerName} (#${mode.bill.number})`) : 'Bill'}
      subtitle={say("Pilih barang dan jumlahnya tanpa meninggalkan tab Bill Terbuka.")}
      footer={(
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center justify-between text-sm sm:gap-3">
            <span className="text-muted-foreground">{say(`${priced.lines.length} jenis barang`)}</span>
            <span className="text-base font-extrabold tabular-nums text-foreground">{formatRupiah(priced.total)}</span>
          </div>
          <div className="flex flex-col-reverse gap-2 sm:flex-row">
            <Button
              type="button"
              variant="outline"
              disabled={saving}
              onClick={resetAndClose}
              className="w-full border border-border bg-card text-foreground hover:bg-surface sm:w-auto"
            >
              Batal
            </Button>
            <Button
              type="button"
              loading={saving}
              disabled={saving || priced.lines.length === 0}
              onClick={() => void submit()}
              className="w-full sm:w-auto"
            >
              {mode?.kind === 'new-bill' ? 'Simpan bill' : 'Tambahkan ke bill'}
            </Button>
          </div>
        </div>
      )}
    >
      <div className="space-y-4">
        {mode?.kind === 'new-bill' && (
          <div className="space-y-3">
            <TextField
              label="Nama pemesan / meja"
              value={buyerName}
              maxLength={40}
              onChange={(e) => {
                setBuyerName(e.target.value);
                if (nameError) setNameError(validateBillBuyerName(e.target.value));
              }}
              placeholder="Contoh: Meja 2 atau Pak Budi"
              hint="2–40 huruf"
              error={nameError ?? undefined}
            />
            <div className="space-y-1.5">
              <label htmlFor="bill-piece-count" className="block text-xs font-semibold text-foreground">
                Jumlah potong (opsional)
              </label>
              <input
                id="bill-piece-count"
                type="number"
                inputMode="numeric"
                min={1}
                max={9999}
                step={1}
                value={pieceCountText}
                onChange={(e) => setPieceCountText(e.target.value)}
                placeholder="Contoh: 14 (untuk laundry)"
                className="min-h-12 w-full rounded-xl border border-border bg-card px-3 text-sm tabular-nums text-foreground placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring"
              />
            </div>
          </div>
        )}

        <div className="relative">
          <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="search"
            aria-label={say("Cari nama barang")}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={say("Cari nama barang…")}
            className="h-12 w-full rounded-xl border border-border bg-surface/70 pr-12 pl-10 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              aria-label="Hapus pencarian"
              className="absolute top-1/2 right-0 flex size-12 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg text-muted-foreground hover:bg-surface"
            >
              <X aria-hidden className="size-4" />
            </button>
          )}
        </div>

        {submitError !== null && (
          <div className="space-y-2">
            <FormError message={billErrorMessage(submitError)} />
            {submitError instanceof ApiError &&
              (submitError.code === 'kunci_dipakai' || submitError.code === 'bill_sudah_ditutup') && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    idempKey.current = null;
                    onReloadBills();
                    setSubmitError(null);
                  }}
                >
                  Muat ulang daftar bill
                </Button>
              )}
          </div>
        )}

        <ul className="divide-y rounded-2xl border bg-card">
          {filteredProducts.length === 0 ? (
            <li className="p-6 text-center text-sm text-muted-foreground">{say('Barang tidak ditemukan.')}</li>
          ) : (
            filteredProducts.map((product) => {
              const units = sellableUnits(product);
              const activeUnit = activeUnitFor(product);
              if (!activeUnit) return null;
              const baseUnitName = product.units.find((u) => u.isBase)?.name ?? activeUnit.name;
              const price = unitPrice(product, activeUnit);
              const inLine = priced.lines.find((l) => l.line.productId === product.id && l.line.unitId === activeUnit.id);

              return (
                <li key={product.id} className="flex flex-col gap-2.5 p-3.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-foreground">{product.name}</p>
                      <p className="text-xs font-bold tabular-nums text-primary-strong">
                        {price !== null ? `${formatRupiah(price)} / ${activeUnit.name}` : '-'}
                      </p>
                    </div>

                    {inLine ? (
                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          aria-label={`Kurangi ${product.name}`}
                          onClick={() => stepLine(inLine, 'down')}
                          className="inline-flex size-12 cursor-pointer items-center justify-center rounded-xl border border-border bg-surface hover:bg-card"
                        >
                          <Minus aria-hidden className="size-4" />
                        </button>
                        <span className="min-w-14 text-center text-xs font-extrabold tabular-nums">
                          {formatQuantity(inLine.line.quantity, activeUnit.name)}
                        </span>
                        <button
                          type="button"
                          aria-label={`Tambah ${product.name}`}
                          onClick={() => stepLine(inLine, 'up')}
                          className="inline-flex size-12 cursor-pointer items-center justify-center rounded-xl border border-primary/30 bg-primary-soft text-primary-strong hover:bg-primary hover:text-primary-foreground"
                        >
                          <Plus aria-hidden className="size-4" />
                        </button>
                      </div>
                    ) : (
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => setLines((current) => addToSale(current, product, activeUnit, '1'))}
                        className="min-h-12 shrink-0 gap-1.5 rounded-xl border border-primary/30 bg-primary-soft/60 px-3.5 text-xs font-bold text-primary-strong hover:bg-primary hover:text-primary-foreground"
                      >
                        <Plus aria-hidden className="size-3.5" />
                        Tambah
                      </Button>
                    )}
                  </div>

                  {units.length > 1 && (
                    <div role="group" aria-label={`Pilih satuan ${product.name}`} className="flex flex-wrap gap-1.5">
                      {units.map((u) => {
                        const selected = activeUnit.id === u.id;
                        const content = formatUnitContent(u.content, baseUnitName);
                        return (
                          <button
                            key={u.id}
                            type="button"
                            aria-pressed={selected}
                            onClick={() => setSelectedUnits((prev) => ({ ...prev, [product.id]: u.id }))}
                            className={cn(
                              'inline-flex min-h-12 cursor-pointer items-center gap-1 rounded-xl border px-3 text-xs font-bold transition-colors',
                              selected
                                ? 'border-primary bg-primary-soft text-primary-strong'
                                : 'border-border bg-surface/60 text-muted-foreground hover:text-foreground',
                            )}
                          >
                            <span>{u.name}</span>
                            {content && <span className="text-[11px] font-normal">({content})</span>}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </li>
              );
            })
          )}
        </ul>
      </div>
    </PreviewDrawer>
  );
}
