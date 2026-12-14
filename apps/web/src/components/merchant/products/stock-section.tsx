'use client';

import Link from 'next/link';
import { ArrowLeft, PackagePlus } from 'lucide-react';
import { useRef, useState, type FormEvent } from 'react';
import { ErrorBlock } from '@/components/error-block';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { AmountField, ChoiceChips, FieldError } from '@/components/ui/form-controls';
import { NoticeBadge } from '@/components/ui/notice-badge';
import { TextField } from '@/components/ui/text-field';
import { api, errorMessage, newIdempotencyKey, type ResponseOf } from '@/lib/api';
import type { MerchantAccess } from '@/lib/merchant/access';
import { formatStockAmount, stockLevel, type Product } from '@/lib/products/list';
import {
  ADJUST_KINDS, REASON_CHIPS, formatMovement, previewStock, toAdjustmentBody, validateAdjustment,
  type AdjustKind, type AdjustmentDraft,
} from '@/lib/products/stock';
import { parseAmountInput } from '@/lib/quantity-input';
import { useLoad } from '@/lib/use-load';

type Movement = ResponseOf<'listStockMovements'>['items'][number];

const timeFormat = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

function History({ storeId, product, added }: { storeId: string; product: Product; added: Movement[] }) {
  const [pages, setPages] = useState<{ items: Movement[]; next: string | null }>({ items: [], next: null });
  const first = useLoad(async (signal) => {
    const result = await api.request('listStockMovements', { params: { storeId, productId: product.id }, query: { limit: 30 }, signal });
    setPages({ items: [], next: result.nextCursor });
    return result.items;
  }, `${storeId}:${product.id}`);
  const [more, setMore] = useState<{ loading: boolean; error: unknown }>({ loading: false, error: null });

  async function loadMore() {
    if (!pages.next) return;
    setMore({ loading: true, error: null });
    try {
      const result = await api.request('listStockMovements', {
        params: { storeId, productId: product.id }, query: { limit: 30, cursor: pages.next },
      });
      setPages((p) => ({ items: [...p.items, ...result.items], next: result.nextCursor }));
      setMore({ loading: false, error: null });
    } catch (error) {
      setMore({ loading: false, error });
    }
  }

  if (first.error) return <ErrorBlock error={first.error} onRetry={first.reload} retrying={first.loading} />;
  if (!first.data) return <p className="text-muted-foreground">Memuat riwayat…</p>;
  const shown = new Set(added.map((m) => m.id));
  const items = [...added, ...first.data.filter((m) => !shown.has(m.id)), ...pages.items];
  if (items.length === 0) return <p className="text-muted-foreground">Belum ada catatan keluar masuk stok.</p>;
  return (
    <>
      <ul className="flex flex-col divide-y rounded-lg border bg-card">
        {items.map((m) => {
          const { label, amount } = formatMovement(m, product.unit);
          return (
            <li key={m.id} className="flex items-start gap-3 p-3">
              <div className="min-w-0 flex-1">
                <p className="font-bold">{label}{m.orderNumber && <span className="font-normal"> · Pesanan #{m.orderNumber}</span>}</p>
                {m.reason && <p className="text-sm break-words">{m.reason}</p>}
                <p className="text-sm text-muted-foreground">
                  <time dateTime={m.createdAt}>{timeFormat.format(new Date(m.createdAt))}</time>
                  {m.recordedByName && <> · {m.recordedByName}</>}
                </p>
              </div>
              <p className={amount.startsWith('+') ? 'font-extrabold text-success-strong tabular-nums' : 'font-extrabold text-primary-strong tabular-nums'}>
                {amount}
              </p>
            </li>
          );
        })}
      </ul>
      {more.error !== null && <FieldError>{errorMessage(more.error)}</FieldError>}
      {pages.next && <Button variant="outline" onClick={loadMore} loading={more.loading}>Muat lagi</Button>}
    </>
  );
}

const emptyDraft = (kind: AdjustKind = 'masuk'): AdjustmentDraft => ({ kind, amount: '', reason: '' });

function AdjustStockForm({ storeId, product, purchasing, onCancel, onSaved }: {
  /** Goods arriving are recorded as a purchase, so their cost is known. */
  purchasing: boolean;
  storeId: string;
  product: Product;
  onCancel: () => void;
  onSaved: (result: ResponseOf<'adjustStock'>) => void;
}) {
  const fractions = product.kind === 'timbang';
  const [draft, setDraftState] = useState<AdjustmentDraft>(emptyDraft(purchasing ? 'rusak' : 'masuk'));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<unknown>(null);
  // One key per request: a retry of the same request reuses it, so a resend never counts twice.
  const key = useRef(newIdempotencyKey());
  const setDraft = (next: AdjustmentDraft) => {
    key.current = newIdempotencyKey();
    setSaveError(null);
    setDraftState(next);
  };

  const parsed = parseAmountInput(draft.amount, { fractions });
  const after = product.stock !== null && parsed.ok ? previewStock(product.stock, draft.kind, parsed.value) : null;
  const kind = ADJUST_KINDS.find((k) => k.value === draft.kind)!;

  async function submit(event: FormEvent) {
    event.preventDefault();
    const found = validateAdjustment(draft, { fractions });
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    setSaving(true);
    setSaveError(null);
    try {
      const result = await api.request('adjustStock', {
        params: { storeId }, idempotencyKey: key.current, body: toAdjustmentBody(product.id, draft, { fractions }),
      });
      key.current = newIdempotencyKey();
      setDraftState(emptyDraft(draft.kind));
      onSaved(result);
    } catch (error) {
      setSaveError(error);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="rounded-2xl border bg-card p-4 shadow-card">
      <div className="mb-4 flex items-start justify-between gap-3 border-b pb-3">
        <div>
          <h3 className="text-base font-extrabold">Ubah stok {product.name}</h3>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Stok sekarang {formatStockAmount(product.stock ?? '0', product.unit)}. Perubahan dicatat dan tidak bisa dihapus.
          </p>
        </div>
        <Button type="button" variant="ghost" onClick={onCancel} className="shrink-0 gap-1.5">
          <ArrowLeft aria-hidden className="size-4" />
          Batal
        </Button>
      </div>
      <form id="ubah-stok" noValidate onSubmit={(event) => void submit(event)} className="flex flex-col gap-4">
        <ChoiceChips
          legend="Jenis perubahan"
          name="jenis-stok"
          options={purchasing ? ADJUST_KINDS.filter((k) => k.value !== 'masuk') : ADJUST_KINDS}
          value={draft.kind}
          onChange={(value) => setDraft({ ...draft, kind: value })}
        />
        {purchasing && (
          <p className="text-sm text-muted-foreground">
            Barang datang? Catat lewat <Link href="/pedagang/kulakan" className="inline-flex min-h-12 min-w-12 items-center font-bold text-primary-strong underline">Kulakan</Link>, supaya modalnya ikut terhitung.
          </p>
        )}
        <AmountField
          label={kind.amountLabel}
          unit={product.unit}
          fractions={fractions}
          value={draft.amount}
          onChange={(amount) => setDraft({ ...draft, amount })}
          error={errors.amount}
          hint={after === null ? undefined : `Stok jadi ${formatStockAmount(after, product.unit)}`}
        />
        <div className="flex flex-col gap-2">
          <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Alasan cepat</span>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Alasan cepat">
            {REASON_CHIPS[draft.kind].map((reason) => {
              const active = draft.reason === reason;
              return (
                <button
                  key={reason}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setDraft({ ...draft, reason })}
                  className={
                    active
                      ? 'inline-flex min-h-12 min-w-12 items-center justify-center rounded-full border border-primary bg-primary-soft px-3.5 py-1.5 text-xs font-bold text-primary-strong transition-colors'
                      : 'inline-flex min-h-12 min-w-12 items-center justify-center rounded-full border border-border bg-surface px-3.5 py-1.5 text-xs font-semibold text-foreground transition-colors hover:bg-card'
                  }
                >
                  {reason}
                </button>
              );
            })}
          </div>
          <TextField subtle label="Alasan" value={draft.reason} onChange={(e) => setDraft({ ...draft, reason: e.target.value })} error={errors.reason} />
        </div>
        {saveError !== null && <FieldError>{errorMessage(saveError)}</FieldError>}
        <div className="grid grid-cols-2 gap-2.5 pt-1 sm:flex sm:justify-end">
          <Button type="button" variant="outline" onClick={onCancel} disabled={saving}>
            Batal
          </Button>
          <Button type="submit" loading={saving}>Simpan perubahan stok</Button>
        </div>
      </form>
    </div>
  );
}

/** Stock of one product: balance, correction sheet (owner) and history (stok.lihat). */
export function StockSection({ storeId, product, access, onStock }: {
  storeId: string;
  product: Product;
  access: MerchantAccess;
  onStock: (stock: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [added, setAdded] = useState<Movement[]>([]);
  const [notice, setNotice] = useState<string | null>(null);

  if (!product.tracksStock) {
    return (
      <section aria-labelledby="stok" className="flex flex-col gap-2">
        <h2 id="stok" className="text-lg font-extrabold">Stok</h2>
        <p className="text-muted-foreground">
          Stok barang ini tidak dicatat.{access.canEditProducts && ' Nyalakan “Catat stok barang ini” di Ubah barang bila perlu.'}
        </p>
      </section>
    );
  }
  if (!access.canSeeStock || product.stock === null) return null;

  const level = stockLevel(product, access);
  const negative = product.stock.startsWith('-');
  return (
    <section aria-labelledby="stok" className="flex flex-col gap-3">
      <NoticeBadge message={notice} onDismiss={() => setNotice(null)} />
      <h2 id="stok" className="text-lg font-extrabold">Stok</h2>
      {editing && access.canAdjustStock ? (
        <AdjustStockForm
          storeId={storeId}
          product={product}
          purchasing={access.purchasing}
          onCancel={() => setEditing(false)}
          onSaved={(result) => {
            setEditing(false);
            onStock(result.stock);
            if (result.movement) setAdded((list) => [result.movement!, ...list]);
            setNotice(result.movement
              ? `Tersimpan. Stok sekarang ${formatStockAmount(result.stock, product.unit)}.`
              : 'Jumlahnya sudah cocok, tidak ada perubahan.');
          }}
        />
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border bg-surface/70 p-4">
            <div className="space-y-1">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Stok sekarang</p>
              <p className="flex flex-wrap items-center gap-2">
                <span className="text-3xl font-extrabold tabular-nums">{formatStockAmount(product.stock, product.unit)}</span>
                {level === 'habis' && <Badge tone="warning">Stok habis</Badge>}
                {level === 'menipis' && <Badge tone="warning">Stok menipis</Badge>}
                {level === 'aman' && <Badge tone="success">Stok aman</Badge>}
              </p>
              {product.minStock !== null && access.lowStockAlert && (
                <p className="text-xs text-muted-foreground">Batas minimum: {formatStockAmount(product.minStock, product.unit)}</p>
              )}
              {negative && (
                <p className="text-xs text-primary-strong">Catatan stok minus: barang keluar lebih banyak dari yang tercatat. Hitung ulang agar cocok dengan rak.</p>
              )}
            </div>
            {access.canAdjustStock && (
              <Button onClick={() => { setNotice(null); setEditing(true); }} className="w-full gap-1.5 sm:w-auto">
                <PackagePlus aria-hidden className="size-4" />
                Ubah stok
              </Button>
            )}
          </div>
          <h3 className="font-bold">Riwayat stok</h3>
          <History storeId={storeId} product={product} added={added} />
        </>
      )}
    </section>
  );
}
