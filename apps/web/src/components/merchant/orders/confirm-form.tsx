'use client';

import { formatQuantity, formatRupiah } from '@bakulanku/shared';
import { CreditCard, Send } from 'lucide-react';
import { useId, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { AmountField, ChoiceChips } from '@/components/ui/form-controls';
import { Sheet } from '@/components/ui/sheet';
import type { Order, OrderLine } from '@/lib/orders/board';
import {
  askedLines, confirmBody, initialChoices, linePreview, totalPreview, type Choice, type ConfirmBody,
} from '@/lib/orders/confirm';
import { formatStockAmount, type Product } from '@/lib/products/list';
import { formatAmountInput } from '@/lib/quantity-input';
import { SubstituteSheet } from './substitute-sheet';
import { useSay } from '@/components/merchant/merchant-store';

function ConfirmLine({ line, choice, products, onChange, onReplace }: {
  line: OrderLine;
  choice: Choice;
  products: Product[];
  onChange: (choice: Choice) => void;
  onReplace: () => void;
}) {
  const say = useSay();
  const headingId = useId();
  const preview = linePreview(line, choice, products);
  const substitute = choice.status === 'diganti' ? products.find((p) => p.id === choice.productId) : null;
  /** Stock is counted in the product's base unit. */
  const baseUnit = products.find((p) => p.id === line.productId)?.unit ?? line.unit;
  const asked = formatQuantity(line.requestedQuantity, line.unit);
  const options: { value: Choice['status']; label: string }[] = [
    { value: 'tersedia', label: 'Ada' },
    { value: 'habis', label: 'Habis' },
  ];
  if (line.allowSubstitute) options.push({ value: 'diganti', label: 'Ganti' });

  return (
    <article aria-labelledby={headingId} className="flex flex-col gap-3 rounded-lg border bg-card p-3">
      <div>
        <div className="flex items-baseline justify-between gap-2">
          <h2 id={headingId} className="min-w-0 text-base font-bold break-words">{line.productName}</h2>
          <span className="shrink-0 font-extrabold">{preview.total === null ? '–' : formatRupiah(preview.total)}</span>
        </div>
        <p className="text-sm text-muted-foreground">
          Diminta {asked}{choice.status !== 'habis' && <> · {formatRupiah(preview.price)} / {preview.unit}</>}
        </p>
        {substitute && <p className="text-sm font-semibold text-primary-strong">Diganti: {substitute.name} ({preview.unit})</p>}
        {line.acceptBlocker === 'stok_kurang' && (
          <p className="text-sm font-semibold text-primary-strong">
            Stok tidak cukup{line.availableStock !== null && `, sisa ${formatStockAmount(line.availableStock, baseUnit)}`}
          </p>
        )}
      </div>
      {substitute && <Button variant="outline" onClick={onReplace}>Ubah pengganti</Button>}
      <ChoiceChips
        legend={say("Barang")}
        name={`status-${line.id}`}
        options={options}
        value={choice.status}
        onChange={(status) => {
          if (status === 'diganti') onReplace();
          else if (status === 'habis') onChange({ status });
          else onChange({ status, quantity: formatAmountInput(line.requestedQuantity) });
        }}
      />
      {choice.status !== 'habis' && (
        <AmountField
          label={preview.weighed ? 'Hasil timbang' : 'Jumlah'}
          unit={preview.unit}
          fractions={preview.weighed}
          step={preview.weighed ? '0.05' : '1'}
          value={choice.quantity}
          error={preview.error}
          onChange={(quantity) => onChange({ ...choice, quantity })}
        />
      )}
    </article>
  );
}

export function ConfirmForm({ order, products, sending, onSend, onCancel }: {
  order: Order;
  products: Product[];
  sending: boolean;
  onSend: (body: ConfirmBody) => void;
  onCancel?: () => void;
}) {
  const say = useSay();
  const lines = askedLines(order);
  const [choices, setChoices] = useState(() => initialChoices(order));
  const [replacing, setReplacing] = useState<OrderLine | null>(null);
  const [warning, setWarning] = useState(false);
  const [pieceCountText, setPieceCountText] = useState(() => (order.itemPieceCount ? String(order.itemPieceCount) : ''));
  const total = totalPreview(lines, choices, products);
  const body = confirmBody(lines, choices, products);
  const parsedPieceCount = (() => {
    const raw = pieceCountText.trim();
    if (!raw) return null;
    const n = /^\d+$/.test(raw) ? Number(raw) : NaN;
    return Number.isSafeInteger(n) && n >= 1 && n <= 9999 ? n : null;
  })();
  const submitBody: ConfirmBody | null = body
    ? { ...body, ...(parsedPieceCount !== null ? { itemPieceCount: parsedPieceCount } : {}) }
    : null;
  const nothingLeft = lines.every((line) => choices[line.id]!.status === 'habis');
  const offers = lines.some((line) => choices[line.id]!.status === 'diganti');
  const availableCount = lines.filter((line) => choices[line.id]!.status === 'tersedia').length;
  const replacedCount = lines.filter((line) => choices[line.id]!.status === 'diganti').length;
  const outCount = lines.filter((line) => choices[line.id]!.status === 'habis').length;
  const statusSummary = [
    availableCount > 0 ? `${availableCount} ada` : null,
    replacedCount > 0 ? `${replacedCount} diganti` : null,
    outCount > 0 ? `${outCount} habis` : null,
  ].filter(Boolean).join(' · ');
  const set = (lineId: string, choice: Choice) => setChoices((now) => ({ ...now, [lineId]: choice }));

  let label = `Kirim total ke ${order.buyerName}`;
  if (offers) label = `Kirim tawaran ke ${order.buyerName}`;
  if (nothingLeft) label = 'Semua habis';

  return (
    <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
      <div className="flex flex-col gap-3 lg:col-span-7">
        {lines.map((line) => (
          <ConfirmLine key={line.id} line={line} choice={choices[line.id]!} products={products}
            onChange={(choice) => set(line.id, choice)} onReplace={() => setReplacing(line)} />
        ))}
      </div>

      <aside className="sticky bottom-16 -mx-4 flex flex-col gap-3 border-t bg-card px-4 py-3 shadow-card lg:static lg:sticky lg:top-6 lg:col-span-5 lg:mx-0 lg:gap-4 lg:rounded-2xl lg:border lg:p-5">
        <div className="hidden items-center justify-between gap-2 border-b pb-3 lg:flex">
          <div className="flex items-center gap-2">
            <CreditCard aria-hidden className="size-4 text-primary-strong" />
            <h2 className="text-base font-extrabold text-foreground">Ringkasan Konfirmasi</h2>
          </div>
          <Badge tone="warning">Perlu konfirmasi</Badge>
        </div>

        <dl className="hidden divide-y text-sm lg:block">
          <div className="flex items-center justify-between gap-3 py-2 first:pt-0">
            <dt className="text-muted-foreground">{say('Status barang')}</dt>
            <dd className="font-semibold text-foreground">{statusSummary || say(`${lines.length} barang`)}</dd>
          </div>
          <div className="flex items-center justify-between gap-3 py-2">
            <dt className="text-muted-foreground">Cara bayar</dt>
            <dd className="font-semibold text-foreground">
              {order.paymentMethod === 'qris' ? 'Bayar di muka (QRIS / Transfer)' : 'Bayar saat ambil'}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-3 py-2 last:pb-0">
            <dt className="text-muted-foreground">Perkiraan awal</dt>
            <dd className="font-semibold tabular-nums text-muted-foreground">{formatRupiah(order.estimatedTotal)}</dd>
          </div>
        </dl>

        {order.note && (
          <div className="hidden rounded-xl bg-surface/80 p-3 text-xs leading-relaxed text-foreground lg:block">
            <span className="font-bold text-muted-foreground">Catatan pembeli: </span>
            “{order.note}”
          </div>
        )}

        <div className="hidden space-y-1.5 lg:block">
          <label htmlFor="confirm-piece-count" className="block text-xs font-semibold text-muted-foreground">
            Jumlah potong (opsional)
          </label>
          <input
            id="confirm-piece-count"
            type="number"
            inputMode="numeric"
            min={1}
            max={9999}
            step={1}
            value={pieceCountText}
            onChange={(e) => setPieceCountText(e.target.value)}
            placeholder="Contoh: 14 (untuk laundry)"
            className="min-h-12 w-full rounded-xl border border-border bg-surface/50 px-3 text-sm tabular-nums text-foreground placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring"
          />
        </div>

        <div className="flex items-baseline justify-between gap-2 lg:border-t lg:pt-3">
          <span className="text-sm font-bold text-foreground">
            Total final <span className="text-xs font-normal text-muted-foreground lg:hidden">(perkiraan {formatRupiah(order.estimatedTotal)})</span>
          </span>
          <span data-testid="total-final" className="text-2xl font-extrabold tabular-nums text-primary-strong">
            {total === null ? '–' : formatRupiah(total)}
          </span>
        </div>

        <div className={onCancel ? 'grid grid-cols-1 gap-2 sm:grid-cols-[auto_1fr]' : 'flex flex-col'}>
          {onCancel && (
            <Button
              type="button"
              variant="outline"
              size="lg"
              disabled={sending}
              onClick={onCancel}
              className="border border-border bg-card text-destructive hover:bg-surface"
            >
              Batalkan pesanan
            </Button>
          )}
          <Button size="lg" loading={sending} disabled={!submitBody}
            onClick={() => submitBody && (nothingLeft ? setWarning(true) : onSend(submitBody))}>
            {!nothingLeft && !sending && <Send aria-hidden />}
            {label}
          </Button>
        </div>
      </aside>

      <SubstituteSheet
        line={replacing}
        products={products}
        onClose={() => setReplacing(null)}
        onPick={(option) => {
          set(replacing!.id, { status: 'diganti', productId: option.productId, unitId: option.unitId, quantity: '1' });
          setReplacing(null);
        }}
      />
      <Sheet
        open={warning}
        onOpenChange={setWarning}
        title={say("Semua barang habis?")}
        description={`Pesanan akan dibatalkan dan ${order.buyerName} diberi tahu lewat WhatsApp.`}
        footer={(
          <Button variant="destructive" onClick={() => {
            setWarning(false);
            if (body) onSend(body);
          }}>Ya, batalkan pesanan</Button>
        )}
      >
        <p className="text-sm text-muted-foreground">{say('Kalau masih ada barang yang bisa dijual, tutup lalu tandai Ada.')}</p>
      </Sheet>
    </div>
  );
}
